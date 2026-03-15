import type {
  CompiledWorldManifest,
  MaterializedWorldManifest,
} from "@repo/game-world-schema";
import {
  getWorldObjectFootprintBoundsAtPosition,
  getWorldObjectInitialStates,
  materializeCompiledWorldObject,
} from "@repo/game-world-schema";

import type {
  ActiveMiniGame,
  WorldObjectPersistentState,
  WorldObjectVisibilityOverride,
  WorldPersistentState,
  WorldRuntimeEffect,
  WorldRuntimeEffectInput,
  WorldRuntimeState,
} from "./types";

const WORLD_STATE_VERSION = 3 as const;
type RuntimeManifest = CompiledWorldManifest | MaterializedWorldManifest;

function cloneObjectStateRecord(
  objectState: WorldObjectPersistentState,
): WorldObjectPersistentState {
  return {
    states: { ...objectState.states },
    position: { ...objectState.position },
    visibility: objectState.visibility,
    tapCount: objectState.tapCount,
  };
}

function cloneObjectPersistentStates(objects: WorldPersistentState["objects"]) {
  return Object.fromEntries(
    Object.entries(objects).map(([objectId, objectState]) => [
      objectId,
      cloneObjectStateRecord(objectState),
    ]),
  );
}

function cloneEffects(effects: WorldRuntimeState["effects"]) {
  return effects.map((effect) => ({ ...effect }));
}

function cloneInventory(items: WorldPersistentState["inventory"]) {
  return items.map((item) => ({ ...item }));
}

function clampPosition(
  manifest: RuntimeManifest,
  objectId: string,
  candidate: { x: number; y: number },
) {
  const sourceObject = manifest.objects.find(
    (worldObject) => worldObject.id === objectId,
  );
  const object = sourceObject
    ? materializeCompiledWorldObject(sourceObject)
    : null;
  if (!object) {
    return null;
  }
  const footprintAtOrigin = getWorldObjectFootprintBoundsAtPosition(object, {
    x: 0,
    y: 0,
  });
  const minX = -footprintAtOrigin.left;
  const maxX = manifest.width - footprintAtOrigin.right;
  const minY = -footprintAtOrigin.top;
  const maxY = manifest.height - footprintAtOrigin.bottom;

  return {
    x: minX > maxX ? minX : Math.max(minX, Math.min(maxX, candidate.x)),
    y: minY > maxY ? minY : Math.max(minY, Math.min(maxY, candidate.y)),
  };
}

function createObjectPersistentState(
  object: RuntimeManifest["objects"][number],
): WorldObjectPersistentState {
  return {
    states: getWorldObjectInitialStates(object),
    position: { x: object.x, y: object.y },
    visibility: "default",
    tapCount: 0,
  };
}

function createBasePersistentState(
  manifest: RuntimeManifest,
): WorldPersistentState {
  const objects = Object.fromEntries(
    manifest.objects.map((object) => [
      object.id,
      createObjectPersistentState(object),
    ]),
  );

  return {
    version: WORLD_STATE_VERSION,
    contentRevision: manifest.contentRevision,
    objects,
    inventory: [],
    visitCount: 0,
    lastEnteredAt: null,
  };
}

function canReusePersistedState(
  _manifest: RuntimeManifest,
  persistedState: Partial<WorldPersistentState> | null | undefined,
) {
  return persistedState?.version === WORLD_STATE_VERSION;
}

function sanitizeStringRecord(record: unknown): Record<string, string> {
  if (!record || typeof record !== "object") {
    return {};
  }

  return Object.fromEntries(
    Object.entries(record).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

function isVisibilityOverride(
  value: unknown,
): value is WorldObjectVisibilityOverride {
  return value === "default" || value === "visible" || value === "hidden";
}

function sanitizeObjectPersistentStates(
  manifest: RuntimeManifest,
  objects: unknown,
  fallback: WorldPersistentState["objects"],
) {
  if (!objects || typeof objects !== "object") {
    return cloneObjectPersistentStates(fallback);
  }

  const validObjectIds = new Set(manifest.objects.map((object) => object.id));
  const sanitized = cloneObjectPersistentStates(fallback);

  for (const [objectId, value] of Object.entries(objects)) {
    if (!validObjectIds.has(objectId) || !value || typeof value !== "object") {
      continue;
    }

    const baseObject = sanitized[objectId];
    const nextStates =
      "states" in value ? sanitizeStringRecord(value.states) : {};
    const rawVisibility = "visibility" in value ? value.visibility : undefined;
    const nextVisibility = isVisibilityOverride(rawVisibility)
      ? rawVisibility
      : baseObject.visibility;
    const rawPosition = "position" in value ? value.position : undefined;
    const rawX =
      rawPosition &&
      typeof rawPosition === "object" &&
      "x" in rawPosition &&
      typeof rawPosition.x === "number"
        ? rawPosition.x
        : null;
    const rawY =
      rawPosition &&
      typeof rawPosition === "object" &&
      "y" in rawPosition &&
      typeof rawPosition.y === "number"
        ? rawPosition.y
        : null;
    const nextPosition =
      rawX === null || rawY === null
        ? baseObject.position
        : (clampPosition(manifest, objectId, { x: rawX, y: rawY }) ??
          baseObject.position);
    const rawTapCount = "tapCount" in value ? value.tapCount : undefined;
    const nextTapCount =
      typeof rawTapCount === "number" &&
      Number.isFinite(rawTapCount) &&
      rawTapCount >= 0
        ? Math.floor(rawTapCount)
        : baseObject.tapCount;

    sanitized[objectId] = {
      states: {
        ...baseObject.states,
        ...nextStates,
      },
      position: nextPosition,
      visibility: nextVisibility,
      tapCount: nextTapCount,
    };
  }

  return sanitized;
}

function sanitizeInventory(items: unknown) {
  if (!Array.isArray(items)) {
    return [];
  }

  const deduped = new Map<string, { id: string; label: string }>();
  for (const item of items) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const id = "id" in item && typeof item.id === "string" ? item.id : null;
    const label =
      "label" in item && typeof item.label === "string" ? item.label : null;
    if (!id || !label) {
      continue;
    }
    deduped.set(id, { id, label });
  }

  return [...deduped.values()];
}

function ensureObjectPersistentState(
  state: WorldRuntimeState,
  objectId: string,
) {
  const objectState = state.objects[objectId];
  if (!objectState) {
    throw new Error(`Runtime state is missing object "${objectId}".`);
  }
  return objectState;
}

export function worldRuntimeStateMatchesManifest(
  manifest: RuntimeManifest,
  state: WorldRuntimeState,
) {
  if (state.contentRevision !== manifest.contentRevision) {
    return false;
  }

  return manifest.objects.every((object) => object.id in state.objects);
}

export function cloneState(state: WorldRuntimeState): WorldRuntimeState {
  return {
    version: state.version,
    contentRevision: state.contentRevision,
    objects: cloneObjectPersistentStates(state.objects),
    processedUnlockIds: [...state.processedUnlockIds],
    inventory: cloneInventory(state.inventory),
    visitCount: state.visitCount,
    lastEnteredAt: state.lastEnteredAt,
    effectSequence: state.effectSequence,
    effects: cloneEffects(state.effects),
    activeMiniGame: state.activeMiniGame ? { ...state.activeMiniGame } : null,
  };
}

export function createInitialWorldState(
  manifest: RuntimeManifest,
  persistedState?: Partial<WorldPersistentState> | null,
): WorldRuntimeState {
  const base = createBasePersistentState(manifest);
  const reusablePersistedState = canReusePersistedState(
    manifest,
    persistedState,
  )
    ? persistedState
    : null;

  const persistent: WorldPersistentState = reusablePersistedState
    ? {
        ...base,
        objects: sanitizeObjectPersistentStates(
          manifest,
          reusablePersistedState.objects,
          base.objects,
        ),
        inventory: sanitizeInventory(reusablePersistedState.inventory),
        visitCount:
          typeof reusablePersistedState.visitCount === "number" &&
          Number.isFinite(reusablePersistedState.visitCount) &&
          reusablePersistedState.visitCount >= 0
            ? Math.floor(reusablePersistedState.visitCount)
            : 0,
        lastEnteredAt:
          typeof reusablePersistedState.lastEnteredAt === "string"
            ? reusablePersistedState.lastEnteredAt
            : null,
      }
    : base;

  return {
    ...persistent,
    contentRevision: manifest.contentRevision,
    processedUnlockIds: [],
    effectSequence: 0,
    effects: [],
    activeMiniGame: null,
  };
}

export function restoreWorldRuntimeState(
  manifest: RuntimeManifest,
  persistedState?: Partial<WorldPersistentState> | null,
) {
  return createInitialWorldState(manifest, persistedState);
}

export function serializePersistentWorldState(
  state: WorldRuntimeState,
): WorldPersistentState {
  return {
    version: WORLD_STATE_VERSION,
    contentRevision: state.contentRevision,
    objects: cloneObjectPersistentStates(state.objects),
    inventory: cloneInventory(state.inventory),
    visitCount: state.visitCount,
    lastEnteredAt: state.lastEnteredAt,
  };
}

export function getObjectRuntimeState(
  state: WorldRuntimeState,
  objectId: string,
) {
  return ensureObjectPersistentState(state, objectId);
}

export function getObjectRuntimeStates(
  state: WorldRuntimeState,
  objectId: string,
) {
  return ensureObjectPersistentState(state, objectId).states;
}

export function getObjectRuntimePosition(
  state: WorldRuntimeState,
  objectId: string,
) {
  return ensureObjectPersistentState(state, objectId).position;
}

export function getObjectRuntimeVisibility(
  state: WorldRuntimeState,
  objectId: string,
) {
  return ensureObjectPersistentState(state, objectId).visibility;
}

export function setObjectRuntimeVisibility(
  state: WorldRuntimeState,
  objectId: string,
  visibility: WorldObjectVisibilityOverride,
) {
  ensureObjectPersistentState(state, objectId).visibility = visibility;
}

export function incrementObjectTapCount(
  state: WorldRuntimeState,
  objectId: string,
) {
  const objectState = ensureObjectPersistentState(state, objectId);
  objectState.tapCount += 1;
  return objectState.tapCount;
}

export function setObjectRuntimePosition(
  state: WorldRuntimeState,
  objectId: string,
  position: { x: number; y: number },
) {
  ensureObjectPersistentState(state, objectId).position = { ...position };
}

export function nextEffectToken(state: WorldRuntimeState) {
  state.effectSequence += 1;
  return state.effectSequence;
}

export function pushRuntimeEffect(
  state: WorldRuntimeState,
  effect: WorldRuntimeEffectInput,
) {
  const nextEffect = {
    ...effect,
    token: nextEffectToken(state),
  } as WorldRuntimeEffect;
  state.effects.push(nextEffect);
  return nextEffect;
}

export function closeMiniGame(state: WorldRuntimeState): WorldRuntimeState {
  return {
    ...state,
    activeMiniGame: null,
  };
}

export function resetTransientWorldState(
  state: WorldRuntimeState,
): WorldRuntimeState {
  return {
    ...state,
    effects: [],
  };
}

export function attachMiniGame(
  state: WorldRuntimeState,
  miniGame: ActiveMiniGame | null,
) {
  return {
    ...state,
    activeMiniGame: miniGame,
  };
}

export function getLatestRuntimeEffect<
  TType extends WorldRuntimeEffect["type"],
>(state: WorldRuntimeState, type: TType) {
  for (let index = state.effects.length - 1; index >= 0; index -= 1) {
    const effect = state.effects[index];
    if (effect?.type === type) {
      return effect as Extract<WorldRuntimeEffect, { type: TType }>;
    }
  }

  return null;
}

export function getLatestLineEffect(state: WorldRuntimeState) {
  return getLatestRuntimeEffect(state, "line");
}

export function getLatestAnimationEffect(state: WorldRuntimeState) {
  return getLatestRuntimeEffect(state, "animation");
}

export function getLatestAudioEffect(state: WorldRuntimeState) {
  return getLatestRuntimeEffect(state, "audio");
}

export function getLatestNavigationEffect(state: WorldRuntimeState) {
  return getLatestRuntimeEffect(state, "navigation");
}
