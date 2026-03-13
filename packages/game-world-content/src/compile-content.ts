import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  assetRefSchema,
  assetManifestSchema,
  compiledWorldManifestSchema,
  logicPackDefinitionSchema,
  mapDefinitionSchema,
  parseJsoncDocument,
  prefabDefinitionSchema,
  scriptPackDefinitionSchema,
  type CompiledWorldManifest,
  type AssetManifestEntry,
  type AssetRef,
  type LogicPackDefinition,
  type LogicRule,
  type MapDefinition,
  type PrefabDefinition,
  type ScriptPackDefinition,
  type WorldDefinition,
  worldDefinitionSchema,
} from "@repo/game-world-schema";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(currentDir, "..");

const sourceDirs = {
  maps: path.join(packageRoot, "maps"),
  prefabs: path.join(packageRoot, "prefabs"),
  logic: path.join(packageRoot, "logic"),
  worlds: path.join(packageRoot, "game-worlds"),
  character: path.join(packageRoot, "character"),
  manifests: path.join(packageRoot, "manifests"),
  compiled: path.join(packageRoot, "compiled"),
  generated: path.join(packageRoot, "src", "generated.ts"),
};

export type CompiledContentBundle = {
  maps: MapDefinition[];
  prefabs: PrefabDefinition[];
  logicPacks: LogicPackDefinition[];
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

function createRuleLookup(logicPacks: LogicPackDefinition[]) {
  const lookup = new Map<string, LogicRule>();

  for (const logicPack of logicPacks) {
    for (const rule of logicPack.rules) {
      if (lookup.has(rule.id)) {
        throw new Error(
          `Duplicate logic rule id "${rule.id}" found in logic packs.`,
        );
      }
      lookup.set(rule.id, rule);
    }
  }

  return lookup;
}

function resolveWorldRules(
  world: WorldDefinition,
  referencedRuleIds: string[],
  externalRules: Map<string, LogicRule>,
): LogicRule[] {
  const inlineRuleLookup = new Map(
    world.logicRules.map((rule) => [rule.id, rule]),
  );

  for (const ruleId of inlineRuleLookup.keys()) {
    if (externalRules.has(ruleId)) {
      throw new Error(
        `World "${world.id}" redefines logic rule "${ruleId}" from a logic pack.`,
      );
    }
  }

  const resolvedRules = referencedRuleIds.map((ruleId) => {
    const inlineRule = inlineRuleLookup.get(ruleId);
    if (inlineRule) {
      return inlineRule;
    }
    const externalRule = externalRules.get(ruleId);
    if (!externalRule) {
      throw new Error(
        `World "${world.id}" references missing logic rule "${ruleId}".`,
      );
    }
    return externalRule;
  });

  for (const inlineRule of world.logicRules) {
    if (!resolvedRules.some((rule) => rule.id === inlineRule.id)) {
      resolvedRules.push(inlineRule);
    }
  }

  return resolvedRules;
}

function validateMovementTargets(world: CompiledWorldManifest) {
  const objectLookup = new Map(
    world.objects.map((object) => [object.id, object]),
  );

  for (const object of world.objects) {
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
  externalRules: Map<string, LogicRule>,
): CompiledWorldManifest {
  const objects = world.placements.map((placement) => {
    const prefab = prefabs.get(placement.prefabId);
    if (!prefab) {
      throw new Error(
        `Missing prefab ${placement.prefabId} for placement ${placement.id}`,
      );
    }

    const components = prefab.components.map((component) => {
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

    const parameterValues = Object.fromEntries(
      prefab.parameters.map((parameter) => [
        parameter.key,
        placement.parameterValues[parameter.key] ?? parameter.defaultValue,
      ]),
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
      logicRuleIds: [
        ...new Set([...prefab.logicRuleIds, ...placement.logicRuleIds]),
      ],
    };
  });

  const referencedRuleIds = [
    ...new Set([
      ...world.logicRuleIds,
      ...objects.flatMap((object) => object.logicRuleIds),
      ...world.logicRules.map((rule) => rule.id),
    ]),
  ];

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
    logicRules: resolveWorldRules(world, referencedRuleIds, externalRules),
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
      const navigationLink = object.components.find(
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
  const [maps, prefabs, logicPacks, worlds, scriptPacks, assets] =
    await Promise.all([
      readJsoncFiles<MapDefinition>(sourceDirs.maps, mapDefinitionSchema),
      readJsoncFiles<PrefabDefinition>(
        sourceDirs.prefabs,
        prefabDefinitionSchema,
      ),
      readJsoncFiles<LogicPackDefinition>(
        sourceDirs.logic,
        logicPackDefinitionSchema,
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
  const prefabMap = new Map(
    hydratedPrefabs.map((prefab) => [prefab.id, prefab]),
  );
  const ruleLookup = createRuleLookup(logicPacks);
  const compiledWorlds = worlds.map((world) =>
    compileWorld(world, prefabMap, ruleLookup),
  );

  const bundle: CompiledContentBundle = {
    maps,
    prefabs: hydratedPrefabs,
    logicPacks,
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
