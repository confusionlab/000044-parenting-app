import { describe, expect, it } from "vitest";

import type { CompiledWorldManifest } from "@repo/game-world-schema";

import { createInitialWorldState, getVisibleObjects, runTapInteraction } from "./index";

const manifest: CompiledWorldManifest = {
  id: "home",
  mapId: "storybook",
  name: "Home",
  scopeType: "child",
  width: 300,
  height: 200,
  background: {
    skyColor: "#fff",
    groundColor: "#eee",
    accentColor: "#ddd",
  },
  objects: [
    {
      id: "door",
      prefabId: "door",
      x: 10,
      y: 20,
      width: 50,
      height: 50,
      components: [],
      states: { door: "closed" },
      slotValues: {},
      hiddenUntilUnlockId: null,
      logicRuleIds: ["door_open"],
    },
    {
      id: "secret",
      prefabId: "secret",
      x: 60,
      y: 20,
      width: 50,
      height: 50,
      components: [],
      states: {},
      slotValues: {},
      hiddenUntilUnlockId: "unlock_secret",
      logicRuleIds: [],
    },
  ],
  navigation: [],
  logicRules: [
    {
      id: "door_open",
      trigger: { type: "tap", targetId: "door" },
      conditions: [{ type: "always" }],
      actions: [
        { type: "toggle_state", stateKey: "door", onValue: "open", offValue: "closed" },
        { type: "show_line", text: "The door swings!" },
      ],
    },
  ],
  entryMessageTag: "daily_open",
};

describe("game world runtime", () => {
  it("runs declarative interactions", () => {
    const state = createInitialWorldState(manifest);
    const result = runTapInteraction(manifest, state, "door", []);

    expect(result.state.states.door).toBe("open");
    expect(result.state.lastLine).toBe("The door swings!");
  });

  it("hides unlock-gated objects until unlocked", () => {
    const state = createInitialWorldState(manifest);

    expect(getVisibleObjects(manifest, state, []).map((object) => object.id)).toEqual(["door"]);
    expect(getVisibleObjects(manifest, state, ["unlock_secret"]).map((object) => object.id)).toEqual([
      "door",
      "secret",
    ]);
  });
});
