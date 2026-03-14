import { describe, expect, it } from "vitest";

import {
  getMainCharacterScript,
  getPrefabInteractionScriptForWorld,
} from "./index";

describe("game-world content lookups", () => {
  it("returns the main character script by its authored id", () => {
    expect(getMainCharacterScript()?.id).toBe("main_character");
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
