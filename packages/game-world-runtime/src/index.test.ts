import { describe, expect, it } from "vitest";

import type { CompiledWorldManifest } from "@repo/game-world-schema";

import {
  applyConfigurableParameters,
  closeMiniGame,
  createInitialWorldState,
  getLatestAnimationEffect,
  getLatestAudioEffect,
  getLatestLineEffect,
  getLatestNavigationEffect,
  getVisibleObjects,
  runEnterWorldInteraction,
  runItemUseInteraction,
  runMiniGameCompletedInteraction,
  runTapInteraction,
  runUnlockGrantedInteraction,
  serializePersistentWorldState,
  restoreWorldRuntimeState,
} from "./index";

const manifest: CompiledWorldManifest = {
  id: "feature_playground",
  mapId: "storybook",
  name: "Feature Playground",
  contentRevision: "test_revision",
  scopeType: "child",
  width: 1200,
  height: 900,
  background: {
    skyColor: "#fff",
    groundColor: "#eee",
    accentColor: "#ddd",
  },
  objects: [
    {
      id: "welcome_sign",
      prefabId: "sign",
      x: 10,
      y: 20,
      width: 120,
      height: 60,
      components: [
        {
          id: "welcome_line",
          type: "behavior",
          trigger: { type: "tap" },
          conditions: [{ type: "always" }],
          actions: [{ type: "show_line", text: "Tap everything to test it." }],
        },
      ],
      parameterValues: {},
    },
    {
      id: "key_pedestal",
      prefabId: "pedestal",
      x: 160,
      y: 20,
      width: 80,
      height: 80,
      components: [
        {
          id: "grant_key",
          type: "behavior",
          trigger: { type: "tap" },
          conditions: [{ type: "always" }],
          actions: [
            { type: "grant_item", itemId: "brass_key", label: "Brass key" },
          ],
        },
      ],
      parameterValues: {},
    },
    {
      id: "locked_gate",
      prefabId: "gate",
      x: 280,
      y: 20,
      width: 90,
      height: 120,
      components: [
        {
          id: "gate_state",
          type: "state_value",
          stateKey: "gate",
          value: "closed",
        },
        {
          id: "unlock_gate",
          type: "behavior",
          trigger: {
            type: "item_used",
            itemId: "brass_key",
          },
          conditions: [{ type: "has_item", itemId: "brass_key" }],
          actions: [
            { type: "consume_item", itemId: "brass_key" },
            {
              type: "set_state",
              targetId: "locked_gate",
              stateKey: "gate",
              value: "open",
            },
            {
              type: "move_object",
              targetId: "cloud_cart",
              pointKey: "sky",
              x: null,
              y: null,
            },
            { type: "play_animation", animationKey: "gate-open" },
          ],
        },
        {
          id: "wrong_item_feedback",
          type: "behavior",
          trigger: {
            type: "item_used",
            itemId: null,
          },
          conditions: [{ type: "always" }],
          actions: [{ type: "show_line", text: "The key does not fit here." }],
        },
      ],
      parameterValues: {},
    },
    {
      id: "cloud_cart",
      prefabId: "cloud",
      x: 430,
      y: 100,
      width: 120,
      height: 70,
      components: [
        {
          id: "path",
          type: "movement_path",
          points: [
            { key: "dock", x: 430, y: 100, label: null },
            { key: "sky", x: 620, y: 260, label: null },
          ],
        },
      ],
      parameterValues: {},
    },
    {
      id: "sparkles",
      prefabId: "sparkles",
      x: 700,
      y: 80,
      width: 110,
      height: 90,
      components: [
        {
          id: "visibility",
          type: "visibility_rule",
          mode: "show_when",
          conditions: [
            {
              type: "state_equals",
              targetId: "locked_gate",
              stateKey: "gate",
              value: "open",
            },
          ],
        },
      ],
      parameterValues: {},
    },
    {
      id: "unlock_statue",
      prefabId: "statue",
      x: 840,
      y: 80,
      width: 110,
      height: 120,
      components: [
        {
          id: "visibility",
          type: "visibility_rule",
          mode: "show_when",
          conditions: [
            {
              type: "unlock_granted",
              unlockDefinitionId: "unlock_garden_banner",
            },
          ],
        },
      ],
      parameterValues: {},
    },
    {
      id: "quest_door",
      prefabId: "door",
      x: 840,
      y: 250,
      width: 120,
      height: 160,
      components: [
        {
          id: "locked_feedback",
          type: "behavior",
          trigger: { type: "tap" },
          conditions: [
            {
              type: "unlock_not_granted",
              unlockDefinitionId: "unlock_garden_banner",
            },
          ],
          actions: [
            {
              type: "show_line",
              text: "This path opens after the banner quest.",
            },
          ],
        },
        {
          id: "open_when_unlocked",
          type: "behavior",
          trigger: { type: "tap" },
          conditions: [
            {
              type: "unlock_granted",
              unlockDefinitionId: "unlock_garden_banner",
            },
          ],
          actions: [{ type: "open_world", targetWorldId: "home_base" }],
        },
      ],
      parameterValues: {},
    },
    {
      id: "music_box",
      prefabId: "music",
      x: 980,
      y: 60,
      width: 90,
      height: 90,
      components: [
        {
          id: "play_music",
          type: "behavior",
          trigger: { type: "tap" },
          conditions: [{ type: "always" }],
          actions: [{ type: "play_audio", cueKey: "tiny-bells" }],
        },
        {
          id: "launch_game",
          type: "behavior",
          trigger: { type: "tap" },
          conditions: [{ type: "always" }],
          actions: [
            {
              type: "launch_mini_game",
              miniGameId: "tap_stars",
              label: "Tap Stars",
              payload: { starCount: 3, palette: "gold" },
            },
          ],
        },
        {
          id: "reward_game_completion",
          type: "behavior",
          trigger: { type: "mini_game_completed", miniGameId: "tap_stars" },
          conditions: [{ type: "always" }],
          actions: [
            { type: "grant_item", itemId: "star_medal", label: "Star medal" },
            {
              type: "show_line",
              text: "The star medal lands softly in your bag.",
            },
          ],
        },
      ],
      parameterValues: {},
    },
    {
      id: "world_controller",
      prefabId: "controller",
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      components: [
        {
          id: "entered_state",
          type: "state_value",
          stateKey: "entered",
          value: "false",
        },
        {
          id: "world_intro",
          type: "behavior",
          trigger: { type: "enter_world" },
          conditions: [{ type: "scope_matches", scopeType: "child" }],
          actions: [
            {
              type: "set_state",
              targetId: "world_controller",
              stateKey: "entered",
              value: "true",
            },
            { type: "show_line", text: "Welcome to the playground." },
          ],
        },
        {
          id: "gate_opened_line",
          type: "behavior",
          trigger: {
            type: "state_changed",
            targetId: "locked_gate",
            stateKey: "gate",
            equals: "open",
          },
          conditions: [{ type: "always" }],
          actions: [{ type: "show_line", text: "The cloud cart floats up." }],
        },
        {
          id: "unlock_banner_line",
          type: "behavior",
          trigger: {
            type: "unlock_granted",
            unlockDefinitionId: "unlock_garden_banner",
          },
          conditions: [{ type: "always" }],
          actions: [{ type: "show_line", text: "A new unlock appears." }],
        },
      ],
      parameterValues: {},
    },
  ],
  navigation: [],
  entryMessageTag: "daily_open",
};

describe("game world runtime", () => {
  it("runs enter-world rules and child-scope conditions", () => {
    const initialState = createInitialWorldState(manifest);
    const result = runEnterWorldInteraction(manifest, initialState, []);

    expect(result.state.objects.world_controller?.states.entered).toBe("true");
    expect(getLatestLineEffect(result.state)?.text).toBe(
      "Welcome to the playground.",
    );
    expect(result.state.visitCount).toBe(1);
  });

  it("supports item use, state cascades, movement paths, and transient outputs", () => {
    const initialState = createInitialWorldState(manifest);
    const withItem = runTapInteraction(
      manifest,
      initialState,
      "key_pedestal",
      [],
    );
    const unlockedGate = runItemUseInteraction(
      manifest,
      withItem.state,
      "locked_gate",
      "brass_key",
      [],
    );

    expect(unlockedGate.state.inventory).toEqual([]);
    expect(unlockedGate.state.objects.locked_gate?.states.gate).toBe("open");
    expect(unlockedGate.state.objects.cloud_cart?.position).toEqual({
      x: 620,
      y: 260,
    });
    expect(getLatestAnimationEffect(unlockedGate.state)?.animationKey).toBe(
      "gate-open",
    );
    expect(getLatestLineEffect(unlockedGate.state)?.text).toBe(
      "The cloud cart floats up.",
    );
  });

  it("falls back to item-gate feedback for the wrong item", () => {
    const initialState = createInitialWorldState(manifest);
    const withItem = runTapInteraction(
      manifest,
      initialState,
      "key_pedestal",
      [],
    );
    const wrongItem = runItemUseInteraction(
      manifest,
      withItem.state,
      "locked_gate",
      "paper_key",
      [],
    );

    expect(getLatestLineEffect(wrongItem.state)?.text).toBe(
      "The key does not fit here.",
    );
  });

  it("emits navigation as a runtime effect instead of a special state slot", () => {
    const navigatingManifest: CompiledWorldManifest = {
      ...manifest,
      objects: [
        ...manifest.objects,
        {
          id: "travel_pad",
          prefabId: "travel",
          x: 1080,
          y: 40,
          width: 80,
          height: 80,
          components: [
            {
              id: "label",
              type: "label",
              text: "Travel home",
              tone: "soft",
            },
            {
              id: "navigation",
              type: "navigation_link",
              targetWorldId: "home_base",
              label: "Go",
            },
          ],
          parameterValues: {},
        },
      ],
    };

    const tapped = runTapInteraction(
      navigatingManifest,
      createInitialWorldState(navigatingManifest),
      "travel_pad",
      [],
    );

    expect(getLatestNavigationEffect(tapped.state)?.targetWorldId).toBe(
      "home_base",
    );
    expect(serializePersistentWorldState(tapped.state)).not.toHaveProperty(
      "effects",
    );
  });

  it("shows visibility-rule and unlock-bound objects only when their conditions pass", () => {
    const initialState = createInitialWorldState(manifest);
    expect(
      getVisibleObjects(manifest, initialState, []).map((object) => object.id),
    ).not.toContain("sparkles");
    expect(
      getVisibleObjects(manifest, initialState, []).map((object) => object.id),
    ).not.toContain("unlock_statue");

    const opened = runItemUseInteraction(
      manifest,
      runTapInteraction(manifest, initialState, "key_pedestal", []).state,
      "locked_gate",
      "brass_key",
      [],
    );
    expect(
      getVisibleObjects(manifest, opened.state, []).map((object) => object.id),
    ).toContain("sparkles");
    expect(
      getVisibleObjects(manifest, opened.state, ["unlock_garden_banner"]).map(
        (object) => object.id,
      ),
    ).toContain("unlock_statue");
  });

  it("supports unlock-based tap gating without mutating the object definition", () => {
    const initialState = createInitialWorldState(manifest);
    const lockedDoorTap = runTapInteraction(
      manifest,
      initialState,
      "quest_door",
      [],
    );
    expect(getLatestLineEffect(lockedDoorTap.state)?.text).toBe(
      "This path opens after the banner quest.",
    );

    const unlockedDoorTap = runTapInteraction(
      manifest,
      initialState,
      "quest_door",
      ["unlock_garden_banner"],
    );
    expect(
      getLatestNavigationEffect(unlockedDoorTap.state)?.targetWorldId,
    ).toBe("home_base");
  });

  it("runs unlock-granted rules once per session", () => {
    const initialState = createInitialWorldState(manifest);
    const unlocked = runUnlockGrantedInteraction(manifest, initialState, [
      "unlock_garden_banner",
    ]);
    expect(getLatestLineEffect(unlocked.state)?.text).toBe(
      "A new unlock appears.",
    );

    const repeated = runUnlockGrantedInteraction(manifest, unlocked.state, [
      "unlock_garden_banner",
    ]);
    expect(repeated.appliedActions).toEqual([]);

    const serialized = serializePersistentWorldState(unlocked.state);
    expect(serialized).not.toHaveProperty("processedUnlockIds");

    const restored = restoreWorldRuntimeState(manifest, serialized);
    const nextSession = runUnlockGrantedInteraction(manifest, restored, [
      "unlock_garden_banner",
    ]);
    expect(getLatestLineEffect(nextSession.state)?.text).toBe(
      "A new unlock appears.",
    );
  });

  it("launches and closes mini-games", () => {
    const tapped = runTapInteraction(
      manifest,
      createInitialWorldState(manifest),
      "music_box",
      [],
    );

    expect(getLatestAudioEffect(tapped.state)?.cueKey).toBe("tiny-bells");
    expect(tapped.state.activeMiniGame?.miniGameId).toBe("tap_stars");
    expect(tapped.state.activeMiniGame?.payload).toEqual({
      starCount: 3,
      palette: "gold",
    });
    expect(closeMiniGame(tapped.state).activeMiniGame).toBeNull();
  });

  it("applies live parameter overrides before runtime queries read object components", () => {
    const parameterizedManifest: CompiledWorldManifest = {
      id: "parameter_lab",
      mapId: "storybook",
      name: "Parameter Lab",
      contentRevision: "parameter_lab_rev",
      scopeType: "child",
      width: 640,
      height: 480,
      background: manifest.background,
      objects: [
        {
          id: "parameter_sticker",
          prefabId: "parameter_sticker",
          x: 20,
          y: 20,
          width: 144,
          height: 112,
          components: [
            {
              id: "label",
              type: "label",
              text: {
                kind: "parameter",
                key: "sticker_display_name",
                valueType: "text",
              },
              tone: "soft",
            },
            {
              id: "draggable",
              type: "draggable",
              axis: "both",
              snapToPath: {
                kind: "parameter",
                key: "sticker_snap_to_path",
                valueType: "toggle",
              },
              pathObjectId: null,
            },
          ],
          parameterValues: {
            sticker_display_name: "Moon sticker",
            sticker_snap_to_path: true,
          },
        },
      ],
      navigation: [],
      entryMessageTag: "daily_open",
    };

    const resolvedManifest = applyConfigurableParameters(
      parameterizedManifest,
      {
        sticker_display_name: "Comet sticker",
        sticker_snap_to_path: false,
      },
    );
    const [resolvedObject] = getVisibleObjects(
      resolvedManifest,
      createInitialWorldState(resolvedManifest),
      [],
    );
    const label = resolvedObject?.components.find(
      (component) => component.type === "label",
    );
    const draggable = resolvedObject?.components.find(
      (component) => component.type === "draggable",
    );

    expect(label?.type === "label" ? label.text : null).toBe("Comet sticker");
    expect(draggable?.type === "draggable" ? draggable.snapToPath : null).toBe(
      false,
    );
  });

  it("clamps scaled objects using their transformed size", () => {
    const scaledManifest: CompiledWorldManifest = {
      ...manifest,
      objects: [
        {
          id: "big_sign",
          prefabId: "sign",
          x: 10,
          y: 20,
          width: 120,
          height: 60,
          components: [
            {
              id: "transform",
              type: "render_transform",
              scaleX: 2,
              scaleY: 2,
              rotationDeg: 0,
            },
          ],
          parameterValues: {},
        },
      ],
    };

    const moved = restoreWorldRuntimeState(scaledManifest, {
      version: 3,
      contentRevision: scaledManifest.contentRevision,
      objects: {
        big_sign: {
          states: {},
          position: {
            x: 1180,
            y: 860,
          },
          visibility: "default",
          tapCount: 0,
        },
      },
      inventory: [],
      visitCount: 0,
      lastEnteredAt: null,
    });

    expect(moved.objects.big_sign?.position).toEqual({
      x: 1200 - 240,
      y: 900 - 120,
    });
  });

  it("runs mini-game completion rules and persists the durable state cleanly", () => {
    const launched = runTapInteraction(
      manifest,
      createInitialWorldState(manifest),
      "music_box",
      [],
    );
    const completed = runMiniGameCompletedInteraction(
      manifest,
      launched.state,
      [],
      {
        miniGameId: "tap_stars",
      },
    );

    expect(completed.state.activeMiniGame).toBeNull();
    expect(completed.state.inventory).toContainEqual({
      id: "star_medal",
      label: "Star medal",
    });
    expect(getLatestLineEffect(completed.state)?.text).toBe(
      "The star medal lands softly in your bag.",
    );

    const serialized = serializePersistentWorldState(completed.state);
    const restored = restoreWorldRuntimeState(manifest, serialized);
    expect(restored.inventory).toContainEqual({
      id: "star_medal",
      label: "Star medal",
    });
    expect(restored.effects).toEqual([]);
  });

  it("preserves compatible persisted state when the content revision changes", () => {
    const stalePersistedState = {
      version: 3 as const,
      contentRevision: "older_revision",
      objects: {
        welcome_sign: {
          states: {},
          position: { x: 999, y: 777 },
          visibility: "hidden" as const,
          tapCount: 4,
        },
      },
      inventory: [{ id: "old_key", label: "Old key" }],
      visitCount: 9,
      lastEnteredAt: "2026-03-12T00:00:00.000Z",
    };

    const restored = restoreWorldRuntimeState(manifest, stalePersistedState);

    expect(restored.contentRevision).toBe(manifest.contentRevision);
    expect(restored.inventory).toEqual([{ id: "old_key", label: "Old key" }]);
    expect(restored.visitCount).toBe(9);
    expect(restored.lastEnteredAt).toBe("2026-03-12T00:00:00.000Z");
    expect(restored.objects.welcome_sign).toMatchObject({
      position: { x: 999, y: 777 },
      visibility: "hidden",
      tapCount: 4,
    });
    expect(
      getVisibleObjects(manifest, restored, []).map((object) => object.id),
    ).not.toContain("welcome_sign");
  });
});
