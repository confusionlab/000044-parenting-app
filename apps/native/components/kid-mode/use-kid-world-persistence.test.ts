import { describe, expect, it } from "vitest";

import type { WorldPersistentState } from "@repo/game-world-runtime";

import { syncCachedWorldStates } from "./use-kid-world-persistence";

function createPersistentState(contentRevision: string): WorldPersistentState {
  return {
    version: 2,
    contentRevision,
    objectStates: {},
    flags: {},
    revealedObjectIds: [],
    hiddenObjectIds: [],
    positions: {},
    inventory: [],
    visitCount: 0,
    lastEnteredAt: null,
    objectTapCounts: {},
  };
}

describe("syncCachedWorldStates", () => {
  it("returns the existing cache object when there is nothing to apply", () => {
    const current: Record<string, WorldPersistentState> = {};
    const appliedServerVersions: Record<string, string> = {};
    const pendingTimers: Record<string, ReturnType<typeof setTimeout> | null> = {};

    const next = syncCachedWorldStates(
      current,
      [],
      appliedServerVersions,
      pendingTimers,
    );

    expect(next).toBe(current);
  });

  it("applies a newer server seed when no local save is pending", () => {
    const current: Record<string, WorldPersistentState> = {
      "child:kid:world": createPersistentState("rev-1"),
    };
    const appliedServerVersions: Record<string, string> = {
      "child:kid:world": "2026-03-12T00:00:00.000Z",
    };
    const pendingTimers: Record<string, ReturnType<typeof setTimeout> | null> = {};
    const nextState = createPersistentState("rev-2");

    const next = syncCachedWorldStates(
      current,
      [
        {
          key: "child:kid:world",
          state: nextState,
          updatedAt: "2026-03-13T00:00:00.000Z",
        },
      ],
      appliedServerVersions,
      pendingTimers,
    );

    expect(next).not.toBe(current);
    expect(next["child:kid:world"]).toBe(nextState);
    expect(appliedServerVersions["child:kid:world"]).toBe(
      "2026-03-13T00:00:00.000Z",
    );
  });
});
