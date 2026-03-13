// @vitest-environment jsdom

import type { ReactNode } from "react";
import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { CompiledWorldManifest } from "@repo/game-world-schema";
import type { WorldPersistentState } from "@repo/game-world-runtime";

vi.mock("react-native", async () => await import("react-native-web"));
vi.mock("react-native-gesture-handler", () => {
  function createGesture() {
    const gesture = {
      hitSlop: () => gesture,
      maxDistance: () => gesture,
      minDistance: () => gesture,
      onBegin: () => gesture,
      onEnd: () => gesture,
      onFinalize: () => gesture,
      onUpdate: () => gesture,
      runOnJS: () => gesture,
    };
    return gesture;
  }

  return {
    Gesture: {
      Pan: () => createGesture(),
      Race: (...gestures: unknown[]) => ({ gestures }),
      Tap: () => createGesture(),
    },
    GestureDetector: ({ children }: { children: ReactNode }) => <>{children}</>,
  };
});

import { GameWorldRenderer } from "./index";

const baseManifest: CompiledWorldManifest = {
  id: "cozy_room",
  mapId: "home",
  name: "Cozy Room",
  contentRevision: "cozy_room_rev_1",
  scopeType: "child",
  width: 640,
  height: 480,
  background: {
    skyColor: "#dff5ff",
    groundColor: "#fdeac7",
    accentColor: "#ffb85c",
  },
  objects: [],
  navigation: [],
  entryMessageTag: "daily_open",
};

function createPersistentState(
  manifest: CompiledWorldManifest,
  overrides: Partial<WorldPersistentState> = {},
): WorldPersistentState {
  return {
    version: 3,
    contentRevision: manifest.contentRevision,
    objects: Object.fromEntries(
      manifest.objects.map((object) => [
        object.id,
        {
          states: {},
          position: { x: object.x, y: object.y },
          visibility: "default",
          tapCount: 0,
        },
      ]),
    ),
    inventory: [],
    visitCount: 3,
    lastEnteredAt: "2026-03-13T00:00:00.000Z",
    ...overrides,
  };
}

describe("game-world renderer", () => {
  it("does not rehydrate when persistence props change identity inside the same world session", async () => {
    const onPersistentStateChange = vi.fn();
    const initialPersistentState = createPersistentState(baseManifest);

    const screen = render(
      <GameWorldRenderer
        manifest={baseManifest}
        unlockedIds={[]}
        parameterValues={{ greeting: "Hello" }}
        initialPersistentState={initialPersistentState}
        onPersistentStateChange={onPersistentStateChange}
      />,
    );

    await waitFor(() =>
      expect(onPersistentStateChange).toHaveBeenCalledTimes(1),
    );

    const seededSnapshot = onPersistentStateChange.mock
      .calls[0]?.[0] as WorldPersistentState;

    screen.rerender(
      <GameWorldRenderer
        manifest={{ ...baseManifest }}
        unlockedIds={[]}
        parameterValues={{ greeting: "Hello" }}
        initialPersistentState={{ ...seededSnapshot }}
        onPersistentStateChange={onPersistentStateChange}
      />,
    );

    expect(onPersistentStateChange).toHaveBeenCalledTimes(1);
  });

  it("rehydrates when the active world changes", async () => {
    const onPersistentStateChange = vi.fn();
    const secondManifest: CompiledWorldManifest = {
      ...baseManifest,
      id: "tree_house",
      name: "Tree House",
      contentRevision: "tree_house_rev_1",
    };

    const screen = render(
      <GameWorldRenderer
        manifest={baseManifest}
        unlockedIds={[]}
        initialPersistentState={createPersistentState(baseManifest)}
        onPersistentStateChange={onPersistentStateChange}
      />,
    );

    await waitFor(() =>
      expect(onPersistentStateChange).toHaveBeenCalledTimes(1),
    );

    screen.rerender(
      <GameWorldRenderer
        manifest={secondManifest}
        unlockedIds={[]}
        initialPersistentState={createPersistentState(secondManifest, {
          visitCount: 0,
          lastEnteredAt: null,
        })}
        onPersistentStateChange={onPersistentStateChange}
      />,
    );

    await waitFor(() =>
      expect(onPersistentStateChange).toHaveBeenCalledTimes(2),
    );
    expect(onPersistentStateChange.mock.calls[1]?.[0]).toMatchObject({
      contentRevision: secondManifest.contentRevision,
      visitCount: 1,
    });
  });
});
