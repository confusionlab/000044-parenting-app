import type {
  AssetManifestEntry,
  CharacterDefinition,
  CompiledWorldManifest,
  MainCharacterScriptDefinition,
  MainCharacterScriptOccasion,
  MapDefinition,
  ParameterDefinition,
  PrefabDefinition,
  PrefabInteractionScriptDefinition,
} from "@repo/game-world-schema";
import type { UnlockDefinition } from "@repo/domain";

import { compiledAssets, compiledContent } from "./generated";

export function getCompiledMaps(): readonly MapDefinition[] {
  return compiledContent.maps as unknown as readonly MapDefinition[];
}

export function getPrimaryWorldMap(): MapDefinition | null {
  return getCompiledMaps()[0] ?? null;
}

export function getCompiledPrefabs(): readonly PrefabDefinition[] {
  return compiledContent.prefabs as unknown as readonly PrefabDefinition[];
}

export function getCompiledAssets(): readonly AssetManifestEntry[] {
  return compiledAssets as unknown as readonly AssetManifestEntry[];
}

export type ExposedWorldParameter = ParameterDefinition & {
  prefabIds: string[];
};

export function getExposedWorldParameters(): readonly ExposedWorldParameter[] {
  const catalog = new Map<string, ExposedWorldParameter>();

  for (const prefab of getCompiledPrefabs()) {
    for (const parameter of prefab.parameters) {
      if (!parameter.exposeToParents) {
        continue;
      }

      const existing = catalog.get(parameter.key);
      if (existing) {
        if (!existing.prefabIds.includes(prefab.id)) {
          existing.prefabIds.push(prefab.id);
        }
        continue;
      }

      catalog.set(parameter.key, {
        ...parameter,
        prefabIds: [prefab.id],
      });
    }
  }

  return [...catalog.values()].sort((left, right) =>
    left.label.localeCompare(right.label),
  );
}

export function getCompiledWorlds(): readonly CompiledWorldManifest[] {
  return compiledContent.worlds as unknown as readonly CompiledWorldManifest[];
}

export function getCharacterDefinitions(): readonly CharacterDefinition[] {
  return ((compiledContent as unknown as {
    characters?: readonly CharacterDefinition[];
  })
    .characters ?? []) as readonly CharacterDefinition[];
}

export function getCharacterDefinition(
  characterId: string,
): CharacterDefinition | null {
  return (getCharacterDefinitions().find(
    (character) => character.id === characterId,
  ) ?? null) as CharacterDefinition | null;
}

export function getPrimaryCharacterDefinition(): CharacterDefinition | null {
  return getCharacterDefinitions()[0] ?? null;
}

export function getCompiledWorld(worldId: string): CompiledWorldManifest | null {
  return (compiledContent.worlds.find((world) => world.id === worldId) ??
    null) as CompiledWorldManifest | null;
}

export function getPrimaryMapWorlds(): readonly CompiledWorldManifest[] {
  const worldMap = getPrimaryWorldMap();
  if (!worldMap) {
    return [];
  }

  const compiledWorldById = new Map(
    getCompiledWorlds().map((world) => [world.id, world]),
  );

  return worldMap.nodes
    .map((node) => compiledWorldById.get(node.worldId) ?? null)
    .filter((world): world is CompiledWorldManifest => world !== null);
}

export function getInitialWorldForScope(
  scopeType: "child" | "family_shared",
): CompiledWorldManifest | null {
  const worldMap = getPrimaryWorldMap();
  const defaultWorldId =
    worldMap?.initialWorldByScope[scopeType] ??
    (scopeType === "child" ? "home_base" : "shared_garden");

  return getCompiledWorld(defaultWorldId);
}

export function getScripts(): readonly MainCharacterScriptDefinition[] {
  return ((compiledContent as unknown as {
    scripts?: readonly MainCharacterScriptDefinition[];
  })
    .scripts ?? []) as readonly MainCharacterScriptDefinition[];
}

export function getUnlockDefinitions(): readonly UnlockDefinition[] {
  return ((compiledContent as unknown as {
    unlocks?: readonly UnlockDefinition[];
  }).unlocks ?? []) as readonly UnlockDefinition[];
}

export function getMainCharacterScriptForOccasion(
  occasion: MainCharacterScriptOccasion,
): MainCharacterScriptDefinition | null {
  return (getScripts().find((script) => script.occasion === occasion) ??
    null) as MainCharacterScriptDefinition | null;
}

export function getPrefabInteractionScriptForWorld(
  worldId: string,
  prefabId: string,
): PrefabInteractionScriptDefinition | null {
  const world = getCompiledWorld(worldId);
  if (!world) {
    return null;
  }
  if (!world.objects.some((object) => object.prefabId === prefabId)) {
    return null;
  }

  const prefab = getCompiledPrefabs().find((candidate) => candidate.id === prefabId);
  return (prefab?.interactionScript ?? null) as PrefabInteractionScriptDefinition | null;
}

export const unlockDefinitions = getUnlockDefinitions();

export { compiledAssets, compiledContent };
export {
  unlockCatalogSchema,
  type UnlockCatalog,
  type UnlockDefinition,
} from "@repo/domain";
