import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { CompiledWorldManifest } from "@repo/game-world-schema";
import type { WorldPersistentState } from "@repo/game-world-runtime";

type StoredWorldState = {
  ownerScopeType: "child" | "family_shared";
  ownerScopeId: string;
  worldId: string;
  state: Partial<WorldPersistentState>;
  updatedAt: string;
};

type SaveWorldStateInput = {
  familyId: string;
  ownerScopeType: "child" | "family_shared";
  ownerScopeId: string;
  worldId: string;
  contentRevision: string;
  stateJson: string;
};

type UseKidWorldPersistenceParams = {
  familyId: string;
  childId: string;
  worldStates: StoredWorldState[];
  saveWorldState: (input: SaveWorldStateInput) => Promise<unknown>;
  onSaveError?: (message: string) => void;
};

type WorldStateSeed = {
  key: string;
  state: Partial<WorldPersistentState>;
  updatedAt: string;
};

function worldStateCacheKey(
  ownerScopeType: "child" | "family_shared",
  ownerScopeId: string,
  worldId: string,
) {
  return `${ownerScopeType}:${ownerScopeId}:${worldId}`;
}

export function syncCachedWorldStates(
  current: Record<string, Partial<WorldPersistentState>>,
  seeds: WorldStateSeed[],
  appliedServerVersions: Record<string, string>,
  pendingTimers: Record<string, ReturnType<typeof setTimeout> | null>,
) {
  let changed = false;
  const next = { ...current };

  for (const seed of seeds) {
    const lastAppliedVersion = appliedServerVersions[seed.key];
    const hasPendingLocalSave = Boolean(pendingTimers[seed.key]);
    const shouldApplyServerState =
      !hasPendingLocalSave &&
      (!lastAppliedVersion ||
        seed.updatedAt > lastAppliedVersion ||
        !next[seed.key] ||
        next[seed.key]?.contentRevision !== seed.state.contentRevision);

    if (!shouldApplyServerState) {
      continue;
    }

    appliedServerVersions[seed.key] = seed.updatedAt;

    if (next[seed.key] !== seed.state) {
      next[seed.key] = seed.state;
      changed = true;
    }
  }

  return changed ? next : current;
}

export function useKidWorldPersistence({
  familyId,
  childId,
  worldStates,
  saveWorldState,
  onSaveError,
}: UseKidWorldPersistenceParams) {
  const [cachedStates, setCachedStates] = useState<Record<string, Partial<WorldPersistentState>>>(() =>
    Object.fromEntries(
      worldStates.map((worldState) => [
        worldStateCacheKey(worldState.ownerScopeType, worldState.ownerScopeId, worldState.worldId),
        worldState.state,
      ]),
    ) as Record<string, Partial<WorldPersistentState>>,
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
    setCachedStates((current) =>
      syncCachedWorldStates(
        current,
        worldStateSeeds,
        appliedServerVersionRef.current,
        pendingTimersRef.current,
      ),
    );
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

  const resolveOwner = useCallback(
    (world: CompiledWorldManifest) => {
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
    },
    [childId, familyId],
  );

  const getInitialPersistentState = useCallback(
    (world: CompiledWorldManifest | null) => {
      if (!world) {
        return null;
      }

      const owner = resolveOwner(world);
      return (
        cachedStates[
          worldStateCacheKey(owner.ownerScopeType, owner.ownerScopeId, world.id)
        ] ?? null
      );
    },
    [cachedStates, resolveOwner],
  );

  const persistWorldState = useCallback(
    (world: CompiledWorldManifest, state: WorldPersistentState) => {
      const owner = resolveOwner(world);
      const cacheKey = worldStateCacheKey(
        owner.ownerScopeType,
        owner.ownerScopeId,
        world.id,
      );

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
          contentRevision: world.contentRevision,
          stateJson: JSON.stringify(state),
        }).catch((error: unknown) => {
          const message =
            error instanceof Error
              ? error.message
              : "Could not save world progress.";
          onSaveError?.(message);
        });
      }, 450);
    },
    [familyId, onSaveError, resolveOwner, saveWorldState],
  );

  return {
    getInitialPersistentState,
    persistWorldState,
  };
}
