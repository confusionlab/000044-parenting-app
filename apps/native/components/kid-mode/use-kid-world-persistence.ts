import { useEffect, useMemo, useRef, useState } from "react";

import type { CompiledWorldManifest } from "@repo/game-world-schema";
import type { WorldPersistentState } from "@repo/game-world-runtime";

type StoredWorldState = {
  ownerScopeType: "child" | "family_shared";
  ownerScopeId: string;
  worldId: string;
  state: WorldPersistentState;
  updatedAt: string;
};

type SaveWorldStateInput = {
  familyId: string;
  ownerScopeType: "child" | "family_shared";
  ownerScopeId: string;
  worldId: string;
  stateJson: string;
};

type UseKidWorldPersistenceParams = {
  familyId: string;
  childId: string;
  worldStates: StoredWorldState[];
  saveWorldState: (input: SaveWorldStateInput) => Promise<unknown>;
  onSaveError?: (message: string) => void;
};

function worldStateCacheKey(
  ownerScopeType: "child" | "family_shared",
  ownerScopeId: string,
  worldId: string,
) {
  return `${ownerScopeType}:${ownerScopeId}:${worldId}`;
}

export function useKidWorldPersistence({
  familyId,
  childId,
  worldStates,
  saveWorldState,
  onSaveError,
}: UseKidWorldPersistenceParams) {
  const [cachedStates, setCachedStates] = useState<Record<string, WorldPersistentState>>(() =>
    Object.fromEntries(
      worldStates.map((worldState) => [
        worldStateCacheKey(worldState.ownerScopeType, worldState.ownerScopeId, worldState.worldId),
        worldState.state,
      ]),
    ) as Record<string, WorldPersistentState>,
  );
  const pendingTimersRef = useRef<Record<string, ReturnType<typeof setTimeout> | null>>({});
  const appliedServerVersionRef = useRef<Record<string, string>>(
    Object.fromEntries(
      worldStates.map((worldState) => [
        worldStateCacheKey(worldState.ownerScopeType, worldState.ownerScopeId, worldState.worldId),
        worldState.updatedAt,
      ]),
    ),
  );
  const worldStateSeeds = useMemo(
    () =>
      worldStates.map((worldState) => ({
        key: worldStateCacheKey(worldState.ownerScopeType, worldState.ownerScopeId, worldState.worldId),
        state: worldState.state,
        updatedAt: worldState.updatedAt,
      })),
    [worldStates],
  );

  useEffect(() => {
    setCachedStates((current) => {
      const next = { ...current };
      for (const seed of worldStateSeeds) {
        const lastAppliedVersion = appliedServerVersionRef.current[seed.key];
        const hasPendingLocalSave = Boolean(pendingTimersRef.current[seed.key]);
        const shouldApplyServerState =
          !hasPendingLocalSave &&
          (!lastAppliedVersion ||
            seed.updatedAt > lastAppliedVersion ||
            !next[seed.key] ||
            next[seed.key].contentRevision !== seed.state.contentRevision);

        if (shouldApplyServerState) {
          next[seed.key] = seed.state;
          appliedServerVersionRef.current[seed.key] = seed.updatedAt;
        }
      }
      return next;
    });
  }, [worldStateSeeds]);

  useEffect(() => {
    return () => {
      for (const timer of Object.values(pendingTimersRef.current)) {
        if (timer) {
          clearTimeout(timer);
        }
      }
    };
  }, []);

  function resolveOwner(world: CompiledWorldManifest) {
    if (world.scopeType === "family_shared") {
      return {
        ownerScopeType: "family_shared" as const,
        ownerScopeId: familyId,
      };
    }
    return {
      ownerScopeType: "child" as const,
      ownerScopeId: childId,
    };
  }

  function getInitialPersistentState(world: CompiledWorldManifest | null) {
    if (!world) {
      return null;
    }

    const owner = resolveOwner(world);
    return cachedStates[worldStateCacheKey(owner.ownerScopeType, owner.ownerScopeId, world.id)] ?? null;
  }

  function persistWorldState(world: CompiledWorldManifest, state: WorldPersistentState) {
    const owner = resolveOwner(world);
    const cacheKey = worldStateCacheKey(owner.ownerScopeType, owner.ownerScopeId, world.id);

    setCachedStates((current) => ({
      ...current,
      [cacheKey]: state,
    }));

    const pendingTimer = pendingTimersRef.current[cacheKey];
    if (pendingTimer) {
      clearTimeout(pendingTimer);
    }

    pendingTimersRef.current[cacheKey] = setTimeout(() => {
      pendingTimersRef.current[cacheKey] = null;
      void saveWorldState({
        familyId,
        ownerScopeType: owner.ownerScopeType,
        ownerScopeId: owner.ownerScopeId,
        worldId: world.id,
        stateJson: JSON.stringify(state),
      }).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Could not save world progress.";
        onSaveError?.(message);
      });
    }, 450);
  }

  return {
    getInitialPersistentState,
    persistWorldState,
  };
}
