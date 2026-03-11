import type { CompiledWorldManifest, LogicAction } from "@repo/game-world-schema";

export type WorldInventoryItem = {
  id: string;
  label: string;
};

export type WorldRuntimeState = {
  states: Record<string, string>;
  revealedObjectIds: string[];
  hiddenObjectIds: string[];
  positions: Record<string, { x: number; y: number }>;
  inventory: WorldInventoryItem[];
  lastLine: string | null;
  lastAnimation: string | null;
  navigationTargetWorldId: string | null;
};

export type LogicResult = {
  state: WorldRuntimeState;
  appliedActions: LogicAction[];
};

function cloneState(state: WorldRuntimeState): WorldRuntimeState {
  return {
    states: { ...state.states },
    revealedObjectIds: [...state.revealedObjectIds],
    hiddenObjectIds: [...state.hiddenObjectIds],
    positions: Object.fromEntries(
      Object.entries(state.positions).map(([key, value]) => [key, { ...value }]),
    ),
    inventory: state.inventory.map((item) => ({ ...item })),
    lastLine: state.lastLine,
    lastAnimation: state.lastAnimation,
    navigationTargetWorldId: state.navigationTargetWorldId,
  };
}

export function createInitialWorldState(manifest: CompiledWorldManifest): WorldRuntimeState {
  const states = Object.fromEntries(
    manifest.objects.flatMap((object) => Object.entries(object.states)),
  );
  const positions = Object.fromEntries(
    manifest.objects.map((object) => [object.id, { x: object.x, y: object.y }]),
  );
  return {
    states,
    revealedObjectIds: [],
    hiddenObjectIds: [],
    positions,
    inventory: [],
    lastLine: null,
    lastAnimation: null,
    navigationTargetWorldId: null,
  };
}

export function applyConfigurableSlots(
  manifest: CompiledWorldManifest,
  slotValues: Record<string, string | boolean>,
): CompiledWorldManifest {
  return {
    ...manifest,
    objects: manifest.objects.map((object) => ({
      ...object,
      slotValues: {
        ...object.slotValues,
        ...Object.fromEntries(
          Object.entries(slotValues).filter(([key]) => key in object.slotValues),
        ),
      },
    })),
  };
}

function hasUnlock(unlockedIds: string[], unlockDefinitionId: string): boolean {
  return unlockedIds.includes(unlockDefinitionId);
}

function hasItem(inventory: WorldInventoryItem[], itemId: string): boolean {
  return inventory.some((item) => item.id === itemId);
}

function conditionsPass(
  conditions: CompiledWorldManifest["logicRules"][number]["conditions"],
  state: WorldRuntimeState,
  unlockedIds: string[],
): boolean {
  return conditions.every((condition) => {
    switch (condition.type) {
      case "always":
        return true;
      case "state_equals":
        return state.states[condition.stateKey] === condition.value;
      case "unlock_granted":
        return hasUnlock(unlockedIds, condition.unlockDefinitionId);
      case "has_item":
        return hasItem(state.inventory, condition.itemId);
    }
  });
}

function applyAction(action: LogicAction, state: WorldRuntimeState): void {
  switch (action.type) {
    case "set_state":
      state.states[action.stateKey] = action.value;
      break;
    case "toggle_state":
      state.states[action.stateKey] =
        state.states[action.stateKey] === action.onValue ? action.offValue : action.onValue;
      break;
    case "reveal_object":
      state.hiddenObjectIds = state.hiddenObjectIds.filter((id) => id !== action.targetId);
      if (!state.revealedObjectIds.includes(action.targetId)) {
        state.revealedObjectIds.push(action.targetId);
      }
      break;
    case "hide_object":
      if (!state.hiddenObjectIds.includes(action.targetId)) {
        state.hiddenObjectIds.push(action.targetId);
      }
      break;
    case "move_object":
      state.positions[action.targetId] = { x: action.x, y: action.y };
      break;
    case "open_world":
      state.navigationTargetWorldId = action.targetWorldId;
      break;
    case "grant_item":
      if (!hasItem(state.inventory, action.itemId)) {
        state.inventory.push({ id: action.itemId, label: action.label });
      }
      break;
    case "consume_item":
      state.inventory = state.inventory.filter((item) => item.id !== action.itemId);
      break;
    case "show_line":
      state.lastLine = action.text;
      break;
    case "play_animation":
      state.lastAnimation = action.animationKey;
      break;
  }
}

export function getVisibleObjects(
  manifest: CompiledWorldManifest,
  state: WorldRuntimeState,
  unlockedIds: string[],
) {
  return manifest.objects.filter((object) => {
    if (state.hiddenObjectIds.includes(object.id)) {
      return false;
    }
    if (object.hiddenUntilUnlockId && !hasUnlock(unlockedIds, object.hiddenUntilUnlockId)) {
      return false;
    }
    return true;
  });
}

export function runTapInteraction(
  manifest: CompiledWorldManifest,
  state: WorldRuntimeState,
  objectId: string,
  unlockedIds: string[],
): LogicResult {
  const nextState = cloneState(state);
  nextState.lastLine = null;
  nextState.lastAnimation = null;
  nextState.navigationTargetWorldId = null;

  const appliedActions: LogicAction[] = [];
  for (const rule of manifest.logicRules) {
    if (rule.trigger.type !== "tap" || rule.trigger.targetId !== objectId) {
      continue;
    }
    if (!conditionsPass(rule.conditions, nextState, unlockedIds)) {
      continue;
    }
    for (const action of rule.actions) {
      applyAction(action, nextState);
      appliedActions.push(action);
    }
  }

  return { state: nextState, appliedActions };
}

export function resetTransientWorldState(state: WorldRuntimeState): WorldRuntimeState {
  return {
    ...state,
    lastLine: null,
    lastAnimation: null,
    navigationTargetWorldId: null,
  };
}
