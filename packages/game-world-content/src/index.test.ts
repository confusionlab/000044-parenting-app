import { describe, expect, it } from "vitest";

import {
  getMainCharacterScriptForOccasion,
  getPrefabInteractionScriptForWorld,
} from "./index";

describe("game-world content lookups", () => {
  it("returns the main character script for the requested occasion", () => {
    expect(getMainCharacterScriptForOccasion("app_open")?.occasion).toBe(
      "app_open",
    );
    expect(getMainCharacterScriptForOccasion("character_tap")?.occasion).toBe(
      "character_tap",
    );
  });

  it("only returns prefab interaction scripts for prefabs present in the requested world", () => {
    expect(
      getPrefabInteractionScriptForWorld("feature_playground", "welcome_sign")
        ?.entryBeatId,
    ).toBe("sign_intro");
    expect(
      getPrefabInteractionScriptForWorld("home_base", "welcome_sign"),
    ).toBeNull();
    expect(
      getPrefabInteractionScriptForWorld("missing_world", "welcome_sign"),
    ).toBeNull();
  });
});
