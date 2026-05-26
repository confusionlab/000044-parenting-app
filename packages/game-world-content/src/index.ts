import type { UnlockDefinition } from "@repo/domain";

import { authoredManifest } from "./generated";

export type AuthoredCharacterDefinition = {
  id: string;
  name: string;
  description: string;
  kind: string;
  ui: {
    speechBubbleTone: string;
  };
  scriptVariables: Record<string, string>;
};

export type WorldParameterValueType =
  | "text"
  | "number"
  | "image"
  | "enum"
  | "toggle";

export type WorldParameterValue = string | number | boolean;

export type WorldParameterOption = {
  value: string;
  label: string;
};

export type ExposedWorldParameter = {
  key: string;
  label: string;
  valueType: WorldParameterValueType;
  defaultValue: WorldParameterValue;
  options: readonly WorldParameterOption[];
  exposeToParents: boolean;
  ownerScopeType: "child" | "family_shared";
  prefabIds: readonly string[];
};

export function getCharacterDefinitions(): readonly AuthoredCharacterDefinition[] {
  return authoredManifest.characters as readonly AuthoredCharacterDefinition[];
}

export function getCharacterDefinition(
  characterId: string,
): AuthoredCharacterDefinition | null {
  return (
    getCharacterDefinitions().find((character) => character.id === characterId) ??
    null
  );
}

export function getPrimaryCharacterDefinition(): AuthoredCharacterDefinition | null {
  return (
    getCharacterDefinitions().find((character) => character.kind === "primary") ??
    getCharacterDefinitions()[0] ??
    null
  );
}

export function getUnlockDefinitions(): readonly UnlockDefinition[] {
  return authoredManifest.unlocks as unknown as readonly UnlockDefinition[];
}

export function getExposedWorldParameters(): readonly ExposedWorldParameter[] {
  return authoredManifest.exposedWorldParameters as readonly ExposedWorldParameter[];
}

export const unlockDefinitions = getUnlockDefinitions();

export { authoredManifest };
