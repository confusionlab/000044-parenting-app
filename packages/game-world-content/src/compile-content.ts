import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  applyParameterOverrides,
  assetManifestEntrySchema,
  assetRefSchema,
  assetManifestSchema,
  buildParameterDefaults,
  compiledWorldManifestSchema,
  characterDefinitionSchema,
  getWorldObjectBehaviorComponents,
  getWorldObjectDraggableComponent,
  getWorldObjectMovementPathComponent,
  getWorldObjectNavigationLinkComponent,
  isParameterBinding,
  mainCharacterScriptDefinitionSchema,
  mapDefinitionSchema,
  materializeCompiledWorldObject,
  mergePrefabComponents,
  prefabDefinitionSchema,
  resolveParameterBindings,
  type CompiledWorldManifest,
  type CharacterDefinition,
  type MainCharacterScriptDefinition,
  type AssetManifestEntry,
  type AssetRef,
  type LogicAction,
  type LogicCondition,
  type MapDefinition,
  type PrefabDefinition,
  type ParameterDefinition,
  type WorldDefinition,
  worldDefinitionSchema,
} from "@repo/game-world-schema";
import {
  type UnlockCatalog,
  type UnlockDefinition,
  unlockCatalogSchema,
} from "@repo/domain";
import { parseJsoncDocument } from "@repo/game-world-schema/jsonc";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(currentDir, "..");

const sourceDirs = {
  maps: path.join(packageRoot, "maps"),
  prefabs: path.join(packageRoot, "prefabs"),
  worlds: path.join(packageRoot, "game-worlds"),
  unlocks: path.join(packageRoot, "unlocks"),
  characters: path.join(packageRoot, "characters"),
  scripts: path.join(packageRoot, "scripts"),
  assets: path.join(packageRoot, "assets-source"),
  manifests: path.join(packageRoot, "manifests"),
  compiled: path.join(packageRoot, "compiled"),
  generated: path.join(packageRoot, "src", "generated.ts"),
};

export type CompiledContentBundle = {
  maps: MapDefinition[];
  prefabs: PrefabDefinition[];
  worlds: CompiledWorldManifest[];
  unlocks: UnlockDefinition[];
  characters: CharacterDefinition[];
  scripts: MainCharacterScriptDefinition[];
};

async function readJsoncFiles<T>(
  directory: string,
  schema: { parse: (input: unknown) => T },
): Promise<T[]> {
  const entries = await fs.readdir(directory);
  const files = entries
    .filter((entry) => entry.endsWith(".jsonc"))
    .sort((left, right) => left.localeCompare(right));
  const contents = await Promise.all(
    files.map(async (filename) => {
      const source = await fs.readFile(path.join(directory, filename), "utf8");
      return parseJsoncDocument(source, schema as never);
    }),
  );
  return contents as T[];
}

async function readAssetManifest(): Promise<AssetManifestEntry[]> {
  try {
    const source = await fs.readFile(
      path.join(sourceDirs.manifests, "assets.manifest.json"),
      "utf8",
    );
    const parsed = JSON.parse(source) as unknown;
    return assetManifestSchema.parse(parsed);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

async function readUnlockDefinitions(): Promise<UnlockDefinition[]> {
  const catalogs = await readJsoncFiles<UnlockCatalog>(
    sourceDirs.unlocks,
    unlockCatalogSchema,
  );
  return catalogs.flatMap((catalog) => catalog.unlocks);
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

function normalizeAssetPath(value: string) {
  return value.split(path.sep).join("/");
}

function toAssetKey(relativePath: string) {
  const normalizedPath = normalizeAssetPath(relativePath);
  const extension = path.posix.extname(normalizedPath);
  return extension
    ? normalizedPath.slice(0, -extension.length)
    : normalizedPath;
}

function inferAuthoredImageKind(filePath: string) {
  switch (path.extname(filePath).toLowerCase()) {
    case ".png":
    case ".jpg":
    case ".jpeg":
    case ".webp":
    case ".gif":
    case ".svg":
      return "image" as const;
    default:
      return null;
  }
}

async function collectLocalImageAssets(
  directory: string,
  relativeDirectory = "",
): Promise<AssetManifestEntry[]> {
  let entries: Array<{
    name: string;
    isDirectory: () => boolean;
    isFile: () => boolean;
  }>;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }

  const assets: AssetManifestEntry[] = [];
  for (const entry of entries.sort((left, right) =>
    left.name.localeCompare(right.name),
  )) {
    if (entry.name.startsWith(".")) {
      continue;
    }

    const nextRelativePath = relativeDirectory
      ? path.join(relativeDirectory, entry.name)
      : entry.name;
    const nextAbsolutePath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      assets.push(
        ...(await collectLocalImageAssets(nextAbsolutePath, nextRelativePath)),
      );
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    const assetKind = inferAuthoredImageKind(nextRelativePath);
    if (!assetKind) {
      throw new Error(
        `Unsupported authored asset file "${normalizeAssetPath(nextRelativePath)}". Only image files belong in assets-source.`,
      );
    }

    assets.push(
      assetManifestEntrySchema.parse({
        assetKey: toAssetKey(nextRelativePath),
        kind: assetKind,
        color: null,
      }),
    );
  }

  return assets;
}

async function readResolvedAssetManifest(): Promise<AssetManifestEntry[]> {
  const [authoredEntries, localImageEntries] = await Promise.all([
    readAssetManifest(),
    collectLocalImageAssets(sourceDirs.assets),
  ]);

  for (const entry of authoredEntries) {
    if (entry.kind === "image") {
      throw new Error(
        `Image asset "${entry.assetKey}" should live under assets-source, not assets.manifest.json.`,
      );
    }
  }

  return [...authoredEntries, ...localImageEntries];
}

function validateMainCharacterScripts(
  scripts: readonly MainCharacterScriptDefinition[],
) {
  const seenIds = new Set<string>();
  const seenOccasions = new Set<string>();

  for (const script of scripts) {
    if (seenIds.has(script.id)) {
      throw new Error(`Duplicate main-character script id "${script.id}".`);
    }
    seenIds.add(script.id);

    if (seenOccasions.has(script.occasion)) {
      throw new Error(
        `Duplicate main-character script occasion "${script.occasion}".`,
      );
    }
    seenOccasions.add(script.occasion);
  }
}

function assertKnownImageAsset(
  assetLookup: Map<string, AssetManifestEntry>,
  assetKey: string,
  label: string,
) {
  const manifestEntry = assetLookup.get(assetKey) ?? null;
  if (!manifestEntry || manifestEntry.kind !== "image") {
    throw new Error(
      `${label} references missing local image asset "${assetKey}". Add the file under assets-source.`,
    );
  }
}

function hydrateAssetRef(
  asset: AssetRef,
  assetLookup: Map<string, AssetManifestEntry>,
) {
  const manifestEntry =
    typeof asset.assetKey === "string"
      ? (assetLookup.get(asset.assetKey) ?? null)
      : null;
  if (manifestEntry && manifestEntry.kind !== asset.kind) {
    throw new Error(
      `Asset "${asset.assetKey}" is authored as "${asset.kind}" but assets.manifest.json marks it as "${manifestEntry.kind}".`,
    );
  }

  const hydrated = assetRefSchema.parse({
    ...asset,
    color:
      asset.kind === "image"
        ? null
        : (asset.color ?? manifestEntry?.color ?? null),
  });

  if (
    hydrated.kind === "image" &&
    typeof hydrated.assetKey === "string" &&
    !manifestEntry
  ) {
    throw new Error(
      `Image asset "${hydrated.assetKey}" is missing from assets-source.`,
    );
  }

  return hydrated;
}

function hydratePrefab(
  prefab: PrefabDefinition,
  assetLookup: Map<string, AssetManifestEntry>,
): PrefabDefinition {
  validatePrefabParameters(prefab);
  validateResolvedImageParameterValues(
    buildParameterDefaults(prefab.parameters),
    prefab.parameters,
    assetLookup,
    `Prefab "${prefab.id}"`,
  );

  const hydratedPrefab = {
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

  const resolvedComponents = resolveParameterBindings(
    hydratedPrefab.components,
    buildParameterDefaults(hydratedPrefab.parameters),
  );
  for (const component of resolvedComponents) {
    if (component.type !== "sprite" || component.asset.kind !== "image") {
      continue;
    }
    const assetKey = component.asset.assetKey;
    if (!assetKey) {
      throw new Error(
        `Prefab "${prefab.id}" resolved an image sprite without an asset key.`,
      );
    }
    assertKnownImageAsset(assetLookup, assetKey, `Prefab "${prefab.id}"`);
  }

  return hydratedPrefab;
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

function validateResolvedImageParameterValues(
  parameterValues: Record<string, string | number | boolean>,
  parameterDefinitions: readonly ParameterDefinition[],
  assetLookup: Map<string, AssetManifestEntry>,
  label: string,
) {
  const imageParameterKeys = new Set(
    parameterDefinitions
      .filter((parameter) => parameter.valueType === "image")
      .map((parameter) => parameter.key),
  );

  for (const [parameterKey, value] of Object.entries(parameterValues)) {
    if (!imageParameterKeys.has(parameterKey)) {
      continue;
    }
    if (typeof value !== "string" || value.trim().length === 0) {
      throw new Error(
        `${label} image parameter "${parameterKey}" must resolve to a non-empty asset key.`,
      );
    }

    assertKnownImageAsset(
      assetLookup,
      value,
      `${label} image parameter "${parameterKey}"`,
    );
  }
}

function validateCharacterDefinitions(
  characters: readonly CharacterDefinition[],
  assetLookup: Map<string, AssetManifestEntry>,
) {
  for (const character of characters) {
    const visualAssetEntries = [
      ["worldAssetKey", character.visuals.worldAssetKey],
      ["portraitAssetKey", character.visuals.portraitAssetKey],
      ["mapIconAssetKey", character.visuals.mapIconAssetKey],
    ] as const;

    for (const [fieldName, assetKey] of visualAssetEntries) {
      if (!assetKey) {
        continue;
      }

      assertKnownImageAsset(
        assetLookup,
        assetKey,
        `Character "${character.id}" ${fieldName}`,
      );
    }
  }
}

function bindStateConditionTargets(
  objectId: string,
  conditions: readonly LogicCondition[],
): LogicCondition[] {
  return conditions.map((condition) =>
    condition.type === "state_equals"
      ? {
          ...condition,
          targetId: condition.targetId ?? objectId,
        }
      : condition,
  );
}

function bindStateActionTargets(
  objectId: string,
  actions: readonly LogicAction[],
): LogicAction[] {
  return actions.map((action) => {
    switch (action.type) {
      case "set_state":
      case "toggle_state":
        return {
          ...action,
          targetId: action.targetId ?? objectId,
        };
      default:
        return action;
    }
  });
}

function bindObjectComponentTargets(
  objectId: string,
  components: readonly PrefabDefinition["components"][number][],
): PrefabDefinition["components"] {
  return components.map((component) => {
    if (component.type === "behavior") {
      return {
        ...component,
        trigger:
          component.trigger.type === "state_changed"
            ? {
                ...component.trigger,
                targetId: component.trigger.targetId ?? objectId,
              }
            : component.trigger,
        conditions: bindStateConditionTargets(objectId, component.conditions),
        actions: bindStateActionTargets(objectId, component.actions),
      };
    }

    if (component.type === "visibility_rule") {
      return {
        ...component,
        conditions: bindStateConditionTargets(objectId, component.conditions),
      };
    }

    return component;
  }) as PrefabDefinition["components"];
}

function validateObjectStateComponents(
  worldId: string,
  objectId: string,
  components: readonly PrefabDefinition["components"][number][],
) {
  const seenStateKeys = new Set<string>();

  for (const component of components) {
    if (component.type !== "state_value") {
      continue;
    }

    if (seenStateKeys.has(component.stateKey)) {
      throw new Error(
        `World "${worldId}" object "${objectId}" defines duplicate state key "${component.stateKey}".`,
      );
    }
    seenStateKeys.add(component.stateKey);
  }
}

function validateStateTargets(world: CompiledWorldManifest) {
  const objectIds = new Set(world.objects.map((object) => object.id));

  function assertTargetExists(
    targetId: string | null | undefined,
    label: string,
  ) {
    if (!targetId || objectIds.has(targetId)) {
      return;
    }
    throw new Error(
      `World "${world.id}" ${label} references missing object "${targetId}".`,
    );
  }

  for (const object of world.objects) {
    for (const component of object.components) {
      if (
        component.type === "behavior" &&
        component.trigger.type === "state_changed"
      ) {
        assertTargetExists(
          component.trigger.targetId,
          `object "${object.id}" state_changed trigger`,
        );
      }

      if (
        component.type === "behavior" ||
        component.type === "visibility_rule"
      ) {
        for (const condition of component.conditions) {
          if (condition.type === "state_equals") {
            assertTargetExists(
              condition.targetId,
              `object "${object.id}" state_equals condition`,
            );
          }
        }
      }

      if (component.type === "behavior") {
        for (const action of component.actions) {
          if (action.type === "set_state" || action.type === "toggle_state") {
            assertTargetExists(
              action.targetId,
              `object "${object.id}" ${action.type} action`,
            );
          }
        }
      }
    }
  }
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
    const draggable = getWorldObjectDraggableComponent(object);
    if (!draggable || !draggable.snapToPath) {
      continue;
    }

    const pathTargetId = draggable.pathObjectId ?? object.id;
    const pathTargetObject = objectLookup.get(pathTargetId);
    if (!pathTargetObject) {
      throw new Error(
        `World "${world.id}" draggable object "${object.id}" references missing path object "${pathTargetId}".`,
      );
    }

    const movementPath = getWorldObjectMovementPathComponent(pathTargetObject);
    if (!movementPath || movementPath.points.length === 0) {
      throw new Error(
        `World "${world.id}" draggable object "${object.id}" requires a movement_path on "${pathTargetId}".`,
      );
    }
  }

  for (const object of world.objects) {
    for (const behavior of getWorldObjectBehaviorComponents(object)) {
      for (const action of behavior.actions) {
        if (action.type !== "move_object" || action.pointKey === null) {
          continue;
        }

        const targetObject = objectLookup.get(action.targetId);
        if (!targetObject) {
          throw new Error(
            `World "${world.id}" object "${object.id}" move_object action references missing object "${action.targetId}".`,
          );
        }

        const movementPath = getWorldObjectMovementPathComponent(targetObject);
        if (
          !movementPath ||
          !movementPath.points.some((point) => point.key === action.pointKey)
        ) {
          throw new Error(
            `World "${world.id}" object "${object.id}" move_object action references missing point "${action.pointKey}" on "${action.targetId}".`,
          );
        }
      }
    }
  }
}

function compileWorld(
  world: WorldDefinition,
  prefabs: Map<string, PrefabDefinition>,
  assetLookup: Map<string, AssetManifestEntry>,
): CompiledWorldManifest {
  if (world.background.textureAssetKey) {
    assertKnownImageAsset(
      assetLookup,
      world.background.textureAssetKey,
      `World "${world.id}" background texture`,
    );
  }

  const objects = world.placements.map((placement) => {
    const prefab = prefabs.get(placement.prefabId);
    if (!prefab) {
      throw new Error(
        `Missing prefab ${placement.prefabId} for placement ${placement.id}`,
      );
    }

    const mergedComponents = mergePrefabComponents(
      prefab.components,
      placement.components,
    );
    validateObjectStateComponents(world.id, placement.id, mergedComponents);
    const components = bindObjectComponentTargets(
      placement.id,
      mergedComponents,
    );

    const parameterValues = applyParameterOverrides(
      buildParameterDefaults(prefab.parameters),
      placement.parameterValues,
    );
    validateResolvedImageParameterValues(
      parameterValues,
      prefab.parameters,
      assetLookup,
      `World "${world.id}" placement "${placement.id}"`,
    );

    return {
      id: placement.id,
      prefabId: placement.prefabId,
      x: placement.x,
      y: placement.y,
      width: placement.width ?? prefab.defaultWidth,
      height: placement.height ?? prefab.defaultHeight,
      components,
      parameterValues,
    };
  });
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
  validateStateTargets(compiledWorld);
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
      const navigationLink = getWorldObjectNavigationLinkComponent(object);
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
    for (const object of world.objects) {
      for (const behavior of getWorldObjectBehaviorComponents(object)) {
        for (const action of behavior.actions) {
          if (
            action.type === "open_world" &&
            !worldIds.has(action.targetWorldId)
          ) {
            throw new Error(
              `World "${world.id}" object "${object.id}" behavior "${behavior.id}" opens missing world "${action.targetWorldId}".`,
            );
          }
          if (
            action.type === "open_world" &&
            !mapWorldIds.has(action.targetWorldId)
          ) {
            throw new Error(
              `World "${world.id}" object "${object.id}" behavior "${behavior.id}" opens "${action.targetWorldId}", but that world is not present on map "${world.mapId}".`,
            );
          }
        }
      }
    }
  }
}

export function validateUnlockTargets(
  bundle: CompiledContentBundle,
  authoredUnlockDefinitions: readonly UnlockDefinition[],
) {
  const unlockIds = new Set<string>();
  const unlockById = new Map(
    authoredUnlockDefinitions.map((unlock) => [unlock.id, unlock] as const),
  );
  const worldById = new Map(bundle.worlds.map((world) => [world.id, world]));

  for (const unlock of authoredUnlockDefinitions) {
    if (unlockIds.has(unlock.id)) {
      throw new Error(`Unlock catalog defines duplicate id "${unlock.id}".`);
    }
    unlockIds.add(unlock.id);

    const world = worldById.get(unlock.worldId);
    if (!world) {
      throw new Error(
        `Unlock "${unlock.id}" references missing world "${unlock.worldId}".`,
      );
    }
    if (world.scopeType !== unlock.ownerScopeType) {
      throw new Error(
        `Unlock "${unlock.id}" targets "${unlock.worldId}" (${world.scopeType}) but is authored for "${unlock.ownerScopeType}".`,
      );
    }

    const objectIds = new Set(world.objects.map((object) => object.id));
    const referencedObjectIds = new Set<string>();
    for (const objectId of unlock.objectIds) {
      if (referencedObjectIds.has(objectId)) {
        throw new Error(
          `Unlock "${unlock.id}" references object "${objectId}" more than once.`,
        );
      }
      referencedObjectIds.add(objectId);
      if (!objectIds.has(objectId)) {
        throw new Error(
          `Unlock "${unlock.id}" references missing object "${objectId}" in world "${unlock.worldId}".`,
        );
      }
    }
  }

  for (const unlock of authoredUnlockDefinitions) {
    for (const requiredUnlockId of unlock.requiresUnlockIds) {
      const requiredUnlock = unlockById.get(requiredUnlockId) ?? null;
      if (!requiredUnlock || !unlockIds.has(requiredUnlockId)) {
        throw new Error(
          `Unlock "${unlock.id}" requires missing unlock "${requiredUnlockId}".`,
        );
      }
      if (requiredUnlock.ownerScopeType !== unlock.ownerScopeType) {
        throw new Error(
          `Unlock "${unlock.id}" requires "${requiredUnlockId}" across owner scopes. Prerequisites must stay within "${unlock.ownerScopeType}".`,
        );
      }
    }
  }

  function assertUnlockExists(unlockDefinitionId: string, label: string) {
    if (unlockIds.has(unlockDefinitionId)) {
      return;
    }
    throw new Error(
      `${label} references missing unlock "${unlockDefinitionId}".`,
    );
  }

  for (const world of bundle.worlds) {
    for (const object of world.objects) {
      for (const component of object.components) {
        if (
          component.type === "behavior" &&
          component.trigger.type === "unlock_granted"
        ) {
          assertUnlockExists(
            component.trigger.unlockDefinitionId,
            `World "${world.id}" object "${object.id}" unlock_granted trigger`,
          );
        }

        if (
          component.type === "behavior" ||
          component.type === "visibility_rule"
        ) {
          for (const condition of component.conditions) {
            if (
              condition.type === "unlock_granted" ||
              condition.type === "unlock_not_granted"
            ) {
              assertUnlockExists(
                condition.unlockDefinitionId,
                `World "${world.id}" object "${object.id}" ${condition.type} condition`,
              );
            }
          }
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
  const [maps, prefabs, worlds, unlocks, characters, scripts, assets] =
    await Promise.all([
      readJsoncFiles<MapDefinition>(sourceDirs.maps, mapDefinitionSchema),
      readJsoncFiles<PrefabDefinition>(
        sourceDirs.prefabs,
        prefabDefinitionSchema,
      ),
      readJsoncFiles<WorldDefinition>(sourceDirs.worlds, worldDefinitionSchema),
      readUnlockDefinitions(),
      readJsoncFiles<CharacterDefinition>(
        sourceDirs.characters,
        characterDefinitionSchema,
      ),
      readJsoncFiles<MainCharacterScriptDefinition>(
        sourceDirs.scripts,
        mainCharacterScriptDefinitionSchema,
      ),
      readResolvedAssetManifest(),
    ]);

  const assetLookup = createAssetLookup(assets);
  const hydratedPrefabs = prefabs.map((prefab) =>
    hydratePrefab(prefab, assetLookup),
  );
  validateCharacterDefinitions(characters, assetLookup);
  validateExposedParameterCatalog(hydratedPrefabs);
  validateMainCharacterScripts(scripts);
  const prefabMap = new Map(
    hydratedPrefabs.map((prefab) => [prefab.id, prefab]),
  );
  const compiledWorlds = worlds.map((world) =>
    compileWorld(world, prefabMap, assetLookup),
  );

  const bundle: CompiledContentBundle = {
    maps,
    prefabs: hydratedPrefabs,
    worlds: compiledWorlds,
    unlocks,
    characters,
    scripts,
  };

  validateNavigationTargets(bundle);
  validateUnlockTargets(bundle, unlocks);
  await writeCompiledBundle(bundle);

  return bundle;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  compileAuthoringGraph().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
