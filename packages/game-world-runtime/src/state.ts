import type {
  CompiledWorldManifest,
  MaterializedWorldManifest,
} from "@repo/game-world-schema";
import { getWorldObjectInitialStates } from "@repo/game-world-schema";

import type {
  ActiveMiniGame,
  WorldPersistentState,
  WorldRuntimeState,
} from "./types";

const WORLD_STATE_VERSION = 2 as const;
type RuntimeManifest = CompiledWorldManifest | MaterializedWorldManifest;

function uniqueStrings(values: string[]) {
  return [...new Set(values)];
}

function clonePositions(positions: Record<string, { x: number; y: number }>) {
  return Object.fromEntries(
    Object.entries(positions).map(([key, value]) => [key, { ...value }]),
  );
}

function cloneObjectStates(
  objectStates: WorldPersistentState["objectStates"],
) {
  return Object.fromEntries(
    Object.entries(objectStates).map(([objectId, states]) => [
      objectId,
      { ...states },
    ]),
  );
}

function cloneInventory(items: WorldPersistentState["inventory"]) {
  return items.map((item) => ({ ...item }));
}

function clampPosition(
  manifest: RuntimeManifest,
  objectId: string,
  candidate: { x: number; y: number },
) {
  const object = manifest.objects.find((worldObject) => worldObject.id === objectId);
  if (!object) {
    return null;
  }

  return {
    x: Math.max(0, Math.min(manifest.width - object.width, candidate.x)),
    y: Math.max(0, Math.min(manifest.height - object.height, candidate.y)),
  };
}

function createBasePersistentState(manifest: RuntimeManifest): WorldPersistentState {
  const objectStates = Object.fromEntries(
    manifest.objects.map((object) => [object.id, getWorldObjectInitialStates(object)]),
  );
  const positions = Object.fromEntries(
    manifest.objects.map((object) => [object.id, { x: object.x, y: object.y }]),
  );

  return {
    version: WORLD_STATE_VERSION,
    contentRevision: manifest.contentRevision,
    objectStates,
    flags: {},
    revealedObjectIds: [],
    hiddenObjectIds: [],
    positions,
    inventory: [],
    visitCount: 0,
    lastEnteredAt: null,
    objectTapCounts: {},
  };
}

function sanitizeStringRecord(record: unknown): Record<string, string> {
  if (!record || typeof record !== "object") {
    return {};
  }

  return Object.fromEntries(
    Object.entries(record).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}

function sanitizeObjectStates(
  manifest: RuntimeManifest,
  objectStates: unknown,
  fallback: WorldPersistentState["objectStates"],
) {
  if (!objectStates || typeof objectStates !== "object") {
    return cloneObjectStates(fallback);
  }

  const validObjectIds = new Set(manifest.objects.map((object) => object.id));
  const sanitized = cloneObjectStates(fallback);

  for (const [objectId, value] of Object.entries(objectStates)) {
    if (!validObjectIds.has(objectId) || !value || typeof value !== "object") {
      continue;
    }

    sanitized[objectId] = {
      ...(sanitized[objectId] ?? {}),
      ...sanitizeStringRecord(value),
    };
  }

  return sanitized;
}

function sanitizeBooleanRecord(record: unknown): Record<string, boolean> {
  if (!record || typeof record !== "object") {
    return {};
  }

  return Object.fromEntries(
    Object.entries(record).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"),
  );
}

function sanitizeTapCountRecord(
  manifest: RuntimeManifest,
  record: unknown,
): Record<string, number> {
  if (!record || typeof record !== "object") {
    return {};
  }

  const validObjectIds = new Set(manifest.objects.map((object) => object.id));
  return Object.fromEntries(
    Object.entries(record)
      .filter(
        (entry): entry is [string, number] =>
          validObjectIds.has(entry[0]) &&
          typeof entry[1] === "number" &&
          Number.isFinite(entry[1]) &&
          entry[1] > 0,
      )
      .map(([key, value]) => [key, Math.floor(value)]),
  );
}

function sanitizePositions(
  manifest: RuntimeManifest,
  positions: unknown,
  fallback: Record<string, { x: number; y: number }>,
) {
  if (!positions || typeof positions !== "object") {
    return fallback;
  }

  const sanitized = { ...fallback };
  for (const [objectId, value] of Object.entries(positions)) {
    if (!value || typeof value !== "object") {
      continue;
    }
    const x = "x" in value && typeof value.x === "number" ? value.x : null;
    const y = "y" in value && typeof value.y === "number" ? value.y : null;
    if (x === null || y === null) {
      continue;
    }
    const clamped = clampPosition(manifest, objectId, { x, y });
    if (clamped) {
      sanitized[objectId] = clamped;
    }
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
    const label = "label" in item && typeof item.label === "string" ? item.label : null;
    if (!id || !label) {
      continue;
    }
    deduped.set(id, { id, label });
  }

  return [...deduped.values()];
}

function sanitizeObjectIdList(
  manifest: RuntimeManifest,
  values: unknown,
) {
  if (!Array.isArray(values)) {
    return [];
  }

  const validObjectIds = new Set(manifest.objects.map((object) => object.id));
  return uniqueStrings(values.filter((value): value is string => typeof value === "string" && validObjectIds.has(value)));
}

export function cloneState(state: WorldRuntimeState): WorldRuntimeState {
  return {
    version: state.version,
    contentRevision: state.contentRevision,
    objectStates: cloneObjectStates(state.objectStates),
    flags: { ...state.flags },
    revealedObjectIds: [...state.revealedObjectIds],
    hiddenObjectIds: [...state.hiddenObjectIds],
    processedUnlockIds: [...state.processedUnlockIds],
    positions: clonePositions(state.positions),
    inventory: cloneInventory(state.inventory),
    visitCount: state.visitCount,
    lastEnteredAt: state.lastEnteredAt,
    objectTapCounts: { ...state.objectTapCounts },
    presentationSequence: state.presentationSequence,
    lastLine: state.lastLine,
    lastAnimation: state.lastAnimation ? { ...state.lastAnimation } : null,
    lastAudioCue: state.lastAudioCue ? { ...state.lastAudioCue } : null,
    navigationTargetWorldId: state.navigationTargetWorldId,
    activeMiniGame: state.activeMiniGame ? { ...state.activeMiniGame } : null,
  };
}

export function createInitialWorldState(
  manifest: RuntimeManifest,
  persistedState?: Partial<WorldPersistentState> | null,
): WorldRuntimeState {
  const base = createBasePersistentState(manifest);

  const persistent: WorldPersistentState = persistedState
    ? {
        ...base,
        objectStates: sanitizeObjectStates(
          manifest,
          persistedState.objectStates,
          base.objectStates,
        ),
        flags: sanitizeBooleanRecord(persistedState.flags),
        revealedObjectIds: sanitizeObjectIdList(manifest, persistedState.revealedObjectIds),
        hiddenObjectIds: sanitizeObjectIdList(manifest, persistedState.hiddenObjectIds),
        positions: sanitizePositions(manifest, persistedState.positions, base.positions),
        inventory: sanitizeInventory(persistedState.inventory),
        visitCount:
          typeof persistedState.visitCount === "number" && Number.isFinite(persistedState.visitCount) && persistedState.visitCount >= 0
            ? Math.floor(persistedState.visitCount)
            : 0,
        lastEnteredAt:
          typeof persistedState.lastEnteredAt === "string" ? persistedState.lastEnteredAt : null,
        objectTapCounts: sanitizeTapCountRecord(manifest, persistedState.objectTapCounts),
      }
    : base;

  return {
    ...persistent,
    contentRevision: manifest.contentRevision,
    processedUnlockIds: [],
    presentationSequence: 0,
    lastLine: null,
    lastAnimation: null,
    lastAudioCue: null,
    navigationTargetWorldId: null,
    activeMiniGame: null,
  };
}

export function restoreWorldRuntimeState(
  manifest: RuntimeManifest,
  persistedState?: Partial<WorldPersistentState> | null,
) {
  return createInitialWorldState(manifest, persistedState);
}

export function serializePersistentWorldState(state: WorldRuntimeState): WorldPersistentState {
  return {
    version: WORLD_STATE_VERSION,
    contentRevision: state.contentRevision,
    objectStates: cloneObjectStates(state.objectStates),
    flags: { ...state.flags },
    revealedObjectIds: [...state.revealedObjectIds],
    hiddenObjectIds: [...state.hiddenObjectIds],
    positions: clonePositions(state.positions),
    inventory: cloneInventory(state.inventory),
    visitCount: state.visitCount,
    lastEnteredAt: state.lastEnteredAt,
    objectTapCounts: { ...state.objectTapCounts },
  };
}

export function nextPresentationToken(state: WorldRuntimeState) {
  state.presentationSequence += 1;
  return state.presentationSequence;
}

export function closeMiniGame(state: WorldRuntimeState): WorldRuntimeState {
  return {
    ...state,
    activeMiniGame: null,
  };
}

export function resetTransientWorldState(state: WorldRuntimeState): WorldRuntimeState {
  return {
    ...state,
    lastLine: null,
    lastAnimation: null,
    lastAudioCue: null,
    navigationTargetWorldId: null,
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
