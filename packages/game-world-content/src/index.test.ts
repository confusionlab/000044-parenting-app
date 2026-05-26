import { describe, expect, it } from "vitest";

import {
  getCharacterDefinition,
  getCharacterDefinitions,
  getExposedWorldParameters,
  getUnlockDefinitions,
} from "./index";

describe("@repo/game-world-content", () => {
  it("exposes available authored characters", () => {
    expect(getCharacterDefinitions().map((character) => character.id)).toEqual([
      "moss",
      "spark",
    ]);
    expect(getCharacterDefinition("spark")?.scriptVariables.characterName).toBe(
      "Spark",
    );
  });

  it("exposes unlock rewards for quest assignment", () => {
    expect(getUnlockDefinitions().map((unlock) => unlock.id)).toContain(
      "unlock_demo_statue",
    );
  });

  it("exposes parent-configurable world parameters", () => {
    expect(
      getExposedWorldParameters().find(
        (parameter) => parameter.key === "fountain_color",
      ),
    ).toMatchObject({
      ownerScopeType: "family_shared",
      valueType: "enum",
    });
  });
});
