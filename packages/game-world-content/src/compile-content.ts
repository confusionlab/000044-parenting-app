import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  applyParameterOverrides,
  assetRefSchema,
  assetManifestSchema,
  buildParameterDefaults,
  compiledWorldManifestSchema,
  isParameterBinding,
  mapDefinitionSchema,
  materializeCompiledWorldObject,
  parseJsoncDocument,
  prefabDefinitionSchema,
  scriptPackDefinitionSchema,
  type CompiledWorldManifest,
  type AssetManifestEntry,
  type AssetRef,
  type BehaviorComponent,
  type LogicRule,
  type MapDefinition,
  type PrefabDefinition,
  type ScriptPackDefinition,
  type BehaviorTrigger,
  type ParameterDefinition,
  type WorldDefinition,
  worldDefinitionSchema,
} from "@repo/game-world-schema";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(currentDir, "..");

const sourceDirs = {
  maps: path.join(packageRoot, "maps"),
  prefabs: path.join(packageRoot, "prefabs"),
  worlds: path.join(packageRoot, "game-worlds"),
  character: path.join(packageRoot, "character"),
  manifests: path.join(packageRoot, "manifests"),
  compiled: path.join(packageRoot, "compiled"),
  generated: path.join(packageRoot, "src", "generated.ts"),
};

export type CompiledContentBundle = {
  maps: MapDefinition[];
  prefabs: PrefabDefinition[];
  worlds: CompiledWorldManifest[];
  scriptPacks: ScriptPackDefinition[];
};

async function readJsoncFiles<T>(
  directory: string,
  schema: { parse: (input: unknown) => T },
): Promise<T[]> {
  const entries = await fs.readdir(directory);
  const files = entries.filter((entry) => entry.endsWith(".jsonc"));
  const contents = await Promise.all(
    files.map(async (filename) => {
      const source = await fs.readFile(path.join(directory, filename), "utf8");
      return parseJsoncDocument(source, schema as never);
    }),
  );
  return contents as T[];
}

async function readAssetManifest(): Promise<AssetManifestEntry[]> {
  const source = await fs.readFile(
    path.join(sourceDirs.manifests, "assets.manifest.json"),
    "utf8",
  );
  const parsed = JSON.parse(source) as unknown;
  return assetManifestSchema.parse(parsed);
}

function createAssetLookup(entries: AssetManifestEntry[]) {
  const lookup = new Map<string, AssetManifestEntry>();

  for (const entry of entries) {
    if (lookup.has(entry.assetKey)) {
      throw new Error(
        `Duplicate asset key "${entry.assetKey}" found in assets.manifest.json.`,
      );
    }
    lookup.set(entry.assetKey, entry);
  }

  return lookup;
}

function hydrateAssetRef(
  asset: AssetRef,
  assetLookup: Map<string, AssetManifestEntry>,
) {
  const manifestEntry = assetLookup.get(asset.assetKey) ?? null;
  if (manifestEntry && manifestEntry.kind !== asset.kind) {
    throw new Error(
      `Asset "${asset.assetKey}" is authored as "${asset.kind}" but assets.manifest.json marks it as "${manifestEntry.kind}".`,
    );
  }

  const hydrated = assetRefSchema.parse({
    ...asset,
    color: asset.color ?? manifestEntry?.color ?? null,
    publicUrl: asset.publicUrl ?? manifestEntry?.publicUrl ?? null,
  });

  if (hydrated.kind === "image" && !hydrated.publicUrl) {
    throw new Error(
      `Image asset "${hydrated.assetKey}" is missing a publicUrl. Upload it to R2 or add it to assets.manifest.json.`,
    );
  }

  return hydrated;
}

function hydratePrefab(
  prefab: PrefabDefinition,
  assetLookup: Map<string, AssetManifestEntry>,
): PrefabDefinition {
  validatePrefabParameters(prefab);

  return {
    ...prefab,
    components: prefab.components.map((component) =>
      component.type === "sprite"
        ? {
            ...component,
            asset: hydrateAssetRef(component.asset, assetLookup),
          }
        : component,
    ),
  };
}

function validatePrefabParameters(prefab: PrefabDefinition) {
  const parameterTypes = new Map(
    prefab.parameters.map((parameter) => [parameter.key, parameter.valueType]),
  );

  function visit(value: unknown) {
    if (!value || typeof value !== "object") {
      return;
    }

    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }

    if (isParameterBinding(value)) {
      const authoredType = parameterTypes.get(value.key);
      if (!authoredType) {
        throw new Error(
          `Prefab "${prefab.id}" references missing parameter "${value.key}".`,
        );
      }
      if (authoredType !== value.valueType) {
        throw new Error(
          `Prefab "${prefab.id}" binds "${value.key}" as "${value.valueType}" but the parameter is authored as "${authoredType}".`,
        );
      }
      return;
    }

    Object.values(value).forEach(visit);
  }

  prefab.components.forEach(visit);
}

function validateExposedParameterCatalog(prefabs: readonly PrefabDefinition[]) {
  const parameterByKey = new Map<string, ParameterDefinition>();

  for (const prefab of prefabs) {
    for (const parameter of prefab.parameters) {
      if (!parameter.exposeToParents) {
        continue;
      }

      const existing = parameterByKey.get(parameter.key);
      if (!existing) {
        parameterByKey.set(parameter.key, parameter);
        continue;
      }

      if (JSON.stringify(existing) !== JSON.stringify(parameter)) {
        throw new Error(
          `Exposed parameter "${parameter.key}" is authored differently across prefabs. Parent-facing parameter keys must stay unique or share the exact same definition.`,
        );
      }
    }
  }
}

function compileBehaviorTrigger(
  objectId: string,
  trigger: BehaviorTrigger,
): LogicRule["trigger"] {
  switch (trigger.type) {
    case "tap":
      return { type: "tap", targetId: objectId };
    case "enter_world":
      return { type: "enter_world" };
    case "unlock_granted":
      return {
        type: "unlock_granted",
        unlockDefinitionId: trigger.unlockDefinitionId,
      };
    case "item_used":
      return {
        type: "item_used",
        targetId: objectId,
        itemId: trigger.itemId,
      };
    case "state_changed":
      return {
        type: "state_changed",
        stateKey: trigger.stateKey,
        equals: trigger.equals,
      };
    case "mini_game_completed":
      return { type: "mini_game_completed", miniGameId: trigger.miniGameId };
  }
}

function extractObjectRules(
  worldId: string,
  objectId: string,
  components: Array<
    PrefabDefinition["components"][number] | BehaviorComponent
  >,
): LogicRule[] {
  const behaviors = components.filter(
    (component): component is BehaviorComponent => component.type === "behavior",
  );
  const seenBehaviorIds = new Set<string>();

  return behaviors.map((behavior) => {
    if (seenBehaviorIds.has(behavior.id)) {
      throw new Error(
        `World "${worldId}" object "${objectId}" has duplicate behavior id "${behavior.id}".`,
      );
    }
    seenBehaviorIds.add(behavior.id);

    return {
      id: `${objectId}:${behavior.id}`,
      trigger: compileBehaviorTrigger(objectId, behavior.trigger),
      conditions: behavior.conditions,
      actions: behavior.actions,
    };
  });
}

function validateMovementTargets(world: CompiledWorldManifest) {
  const objectLookup = new Map(
    world.objects.map((object) => [
      object.id,
      materializeCompiledWorldObject(object),
    ]),
  );

  for (const sourceObject of world.objects) {
    const object = materializeCompiledWorldObject(sourceObject);
    const draggable = object.components.find(
      (component) => component.type === "draggable",
    );
    if (!draggable || draggable.type !== "draggable" || !draggable.snapToPath) {
      continue;
    }

    const pathTargetId = draggable.pathObjectId ?? object.id;
    const pathTargetObject = objectLookup.get(pathTargetId);
    if (!pathTargetObject) {
      throw new Error(
        `World "${world.id}" draggable object "${object.id}" references missing path object "${pathTargetId}".`,
      );
    }

    const movementPath = pathTargetObject.components.find(
      (component) => component.type === "movement_path",
    );
    if (!movementPath || movementPath.points.length === 0) {
      throw new Error(
        `World "${world.id}" draggable object "${object.id}" requires a movement_path on "${pathTargetId}".`,
      );
    }
  }

  for (const rule of world.logicRules) {
    for (const action of rule.actions) {
      if (action.type !== "move_object" || action.pointKey === null) {
        continue;
      }

      const targetObject = objectLookup.get(action.targetId);
      if (!targetObject) {
        throw new Error(
          `World "${world.id}" move_object action references missing object "${action.targetId}".`,
        );
      }

      const movementPath = targetObject.components.find(
        (component) => component.type === "movement_path",
      );
      if (
        !movementPath ||
        !movementPath.points.some((point) => point.key === action.pointKey)
      ) {
        throw new Error(
          `World "${world.id}" move_object action references missing point "${action.pointKey}" on "${action.targetId}".`,
        );
      }
    }
  }
}

function compileWorld(
  world: WorldDefinition,
  prefabs: Map<string, PrefabDefinition>,
): CompiledWorldManifest {
  const objects = world.placements.map((placement) => {
    const prefab = prefabs.get(placement.prefabId);
    if (!prefab) {
      throw new Error(
        `Missing prefab ${placement.prefabId} for placement ${placement.id}`,
      );
    }

    const baseComponents = prefab.components.map((component) => {
      if (
        component.type === "navigation_link" &&
        placement.overrides.targetWorldId
      ) {
        return {
          ...component,
          targetWorldId: placement.overrides.targetWorldId,
        };
      }
      if (component.type === "label" && placement.overrides.label) {
        return { ...component, text: placement.overrides.label };
      }
      return component;
    });
    const components = [...baseComponents, ...placement.components];

    const parameterValues = applyParameterOverrides(
      buildParameterDefaults(prefab.parameters),
      placement.parameterValues,
    );

    return {
      id: placement.id,
      prefabId: placement.prefabId,
      x: placement.x,
      y: placement.y,
      width: placement.width ?? prefab.defaultWidth,
      height: placement.height ?? prefab.defaultHeight,
      components,
      states: prefab.defaultStates,
      parameterValues,
      hiddenUntilUnlockId: placement.overrides.hiddenUntilUnlockId,
    };
  });
  const logicRules = objects.flatMap((object) =>
    extractObjectRules(world.id, object.id, object.components),
  );

  const compiledWorldSource = {
    id: world.id,
    mapId: world.mapId,
    name: world.name,
    scopeType: world.scopeType,
    width: world.width,
    height: world.height,
    background: world.background,
    objects,
    navigation: world.navigation,
    logicRules,
    entryMessageTag: world.entryMessageTag,
  };
  const contentRevision = createHash("sha1")
    .update(JSON.stringify(compiledWorldSource))
    .digest("hex")
    .slice(0, 12);

  const compiledWorld = compiledWorldManifestSchema.parse({
    ...compiledWorldSource,
    contentRevision,
  });

  validateMovementTargets(compiledWorld);
  return compiledWorld;
}

export function validateNavigationTargets(bundle: CompiledContentBundle) {
  const worldIds = new Set(bundle.worlds.map((world) => world.id));
  const worldById = new Map(bundle.worlds.map((world) => [world.id, world]));
  const mapWorldIdsByMapId = new Map(
    bundle.maps.map((map) => [
      map.id,
      new Set(map.nodes.map((node) => node.worldId)),
    ]),
  );

  for (const map of bundle.maps) {
    const expectedWorldIds = new Set(
      bundle.worlds
        .filter((world) => world.mapId === map.id)
        .map((world) => world.id),
    );
    const seenNodeWorldIds = new Set<string>();

    for (const node of map.nodes) {
      const nodeWorld = worldById.get(node.worldId);
      if (!nodeWorld || !worldIds.has(node.worldId)) {
        throw new Error(
          `Map "${map.id}" references missing world "${node.worldId}".`,
        );
      }
      if (nodeWorld.mapId !== map.id) {
        throw new Error(
          `Map "${map.id}" cannot include world "${node.worldId}" from map "${nodeWorld.mapId}".`,
        );
      }
      if (seenNodeWorldIds.has(node.worldId)) {
        throw new Error(
          `Map "${map.id}" must include world "${node.worldId}" exactly once.`,
        );
      }
      seenNodeWorldIds.add(node.worldId);
    }
    for (const expectedWorldId of expectedWorldIds) {
      if (!seenNodeWorldIds.has(expectedWorldId)) {
        throw new Error(
          `Map "${map.id}" must include world "${expectedWorldId}" exactly once.`,
        );
      }
    }
    for (const initialWorldId of Object.values(map.initialWorldByScope)) {
      if (!worldIds.has(initialWorldId)) {
        throw new Error(
          `Map "${map.id}" initial world "${initialWorldId}" does not exist.`,
        );
      }
      if (!mapWorldIdsByMapId.get(map.id)?.has(initialWorldId)) {
        throw new Error(
          `Map "${map.id}" initial world "${initialWorldId}" must also appear as a map node.`,
        );
      }
    }
  }

  for (const world of bundle.worlds) {
    const mapWorldIds = mapWorldIdsByMapId.get(world.mapId);
    if (!mapWorldIds) {
      throw new Error(
        `World "${world.id}" references missing map "${world.mapId}".`,
      );
    }
    if (!mapWorldIds.has(world.id)) {
      throw new Error(
        `World "${world.id}" must appear as a node on map "${world.mapId}".`,
      );
    }

    for (const link of world.navigation) {
      if (!worldIds.has(link.targetWorldId)) {
        throw new Error(
          `World "${world.id}" navigation link references missing world "${link.targetWorldId}".`,
        );
      }
      if (!mapWorldIds.has(link.targetWorldId)) {
        throw new Error(
          `World "${world.id}" links to "${link.targetWorldId}", but that world is not present on map "${world.mapId}".`,
        );
      }
    }
    for (const object of world.objects) {
      const navigationLink = materializeCompiledWorldObject(object).components.find(
        (component) => component.type === "navigation_link",
      );
      if (navigationLink && !worldIds.has(navigationLink.targetWorldId)) {
        throw new Error(
          `World "${world.id}" object "${object.id}" links to missing world "${navigationLink.targetWorldId}".`,
        );
      }
      if (navigationLink && !mapWorldIds.has(navigationLink.targetWorldId)) {
        throw new Error(
          `World "${world.id}" object "${object.id}" links to "${navigationLink.targetWorldId}", but that world is not present on map "${world.mapId}".`,
        );
      }
    }
    for (const rule of world.logicRules) {
      for (const action of rule.actions) {
        if (
          action.type === "open_world" &&
          !worldIds.has(action.targetWorldId)
        ) {
          throw new Error(
            `World "${world.id}" logic rule "${rule.id}" opens missing world "${action.targetWorldId}".`,
          );
        }
        if (
          action.type === "open_world" &&
          !mapWorldIds.has(action.targetWorldId)
        ) {
          throw new Error(
            `World "${world.id}" logic rule "${rule.id}" opens "${action.targetWorldId}", but that world is not present on map "${world.mapId}".`,
          );
        }
      }
    }
  }
}

async function writeCompiledBundle(bundle: CompiledContentBundle) {
  await fs.mkdir(sourceDirs.compiled, { recursive: true });
  await fs.writeFile(
    path.join(sourceDirs.compiled, "index.json"),
    JSON.stringify(bundle, null, 2),
    "utf8",
  );

  const generated = `/* This file is generated by compile-content.ts. */
export const compiledContent = ${JSON.stringify(bundle, null, 2)} as const;
`;

  await fs.writeFile(sourceDirs.generated, generated, "utf8");
}

export async function compileAuthoringGraph() {
  const [maps, prefabs, worlds, scriptPacks, assets] =
    await Promise.all([
      readJsoncFiles<MapDefinition>(sourceDirs.maps, mapDefinitionSchema),
      readJsoncFiles<PrefabDefinition>(
        sourceDirs.prefabs,
        prefabDefinitionSchema,
      ),
      readJsoncFiles<WorldDefinition>(sourceDirs.worlds, worldDefinitionSchema),
      readJsoncFiles<ScriptPackDefinition>(
        sourceDirs.character,
        scriptPackDefinitionSchema,
      ),
      readAssetManifest(),
    ]);

  const assetLookup = createAssetLookup(assets);
  const hydratedPrefabs = prefabs.map((prefab) =>
    hydratePrefab(prefab, assetLookup),
  );
  validateExposedParameterCatalog(hydratedPrefabs);
  const prefabMap = new Map(
    hydratedPrefabs.map((prefab) => [prefab.id, prefab]),
  );
  const compiledWorlds = worlds.map((world) => compileWorld(world, prefabMap));

  const bundle: CompiledContentBundle = {
    maps,
    prefabs: hydratedPrefabs,
    worlds: compiledWorlds,
    scriptPacks,
  };

  validateNavigationTargets(bundle);
  await writeCompiledBundle(bundle);

  return bundle;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  compileAuthoringGraph().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
