import type {
  CompiledWorldManifest,
  LogicPackDefinition,
  MapDefinition,
  PrefabDefinition,
  ScriptPackDefinition,
} from "@repo/game-world-schema";

import { compiledContent } from "./generated";
import { unlockDefinitions } from "./unlocks";

export function getCompiledMaps(): readonly MapDefinition[] {
  return compiledContent.maps as unknown as readonly MapDefinition[];
}

export function getCompiledPrefabs(): readonly PrefabDefinition[] {
  return compiledContent.prefabs as unknown as readonly PrefabDefinition[];
}

export function getCompiledLogicPacks(): readonly LogicPackDefinition[] {
  return compiledContent.logicPacks as unknown as readonly LogicPackDefinition[];
}

export function getCompiledWorlds(): readonly CompiledWorldManifest[] {
  return compiledContent.worlds as unknown as readonly CompiledWorldManifest[];
}

export function getCompiledWorld(worldId: string): CompiledWorldManifest | null {
  return (compiledContent.worlds.find((world) => world.id === worldId) ??
    null) as CompiledWorldManifest | null;
}

export function getScriptPacks(): readonly ScriptPackDefinition[] {
  return compiledContent.scriptPacks as unknown as readonly ScriptPackDefinition[];
}

export function getScriptPack(characterId: string): ScriptPackDefinition | null {
  return (compiledContent.scriptPacks.find((pack) => pack.characterId === characterId) ??
    null) as ScriptPackDefinition | null;
}

export { compiledContent, unlockDefinitions };
