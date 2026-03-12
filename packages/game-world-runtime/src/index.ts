import type {
  CompiledWorldManifest,
  LogicAction,
  LogicCondition,
  LogicRule,
  LogicTrigger,
} from "@repo/game-world-schema";

export type WorldInventoryItem = {
  id: string;
  label: string;
};

export type ActiveMiniGame = {
  miniGameId: string;
  label: string;
};

export type WorldRuntimeState = {
  states: Record<string, string>;
  flags: Record<string, boolean>;
  revealedObjectIds: string[];
  hiddenObjectIds: string[];
  processedUnlockIds: string[];
  positions: Record<string, { x: number; y: number }>;
  inventory: WorldInventoryItem[];
  lastLine: string | null;
  lastAnimation: string | null;
  lastAudioCue: string | null;
  navigationTargetWorldId: string | null;
  activeMiniGame: ActiveMiniGame | null;
};

export type LogicResult = {
  state: WorldRuntimeState;
  appliedActions: LogicAction[];
};

type RuntimeContext = {
  unlockedIds: string[];
  scopeType: CompiledWorldManifest["scopeType"];
};

type RuntimeTriggerEvent =
  | { type: "tap"; targetId: string }
  | { type: "enter_world" }
  | { type: "unlock_granted"; unlockDefinitionId: string }
  | { type: "item_used"; targetId: string; itemId: string }
  | { type: "state_changed"; stateKey: string; equals: string };

const MAX_RUNTIME_EVENTS = 100;

function cloneState(state: WorldRuntimeState): WorldRuntimeState {
  return {
    states: { ...state.states },
    flags: { ...state.flags },
    revealedObjectIds: [...state.revealedObjectIds],
    hiddenObjectIds: [...state.hiddenObjectIds],
    processedUnlockIds: [...state.processedUnlockIds],
    positions: Object.fromEntries(
      Object.entries(state.positions).map(([key, value]) => [key, { ...value }]),
    ),
    inventory: state.inventory.map((item) => ({ ...item })),
    lastLine: state.lastLine,
    lastAnimation: state.lastAnimation,
    lastAudioCue: state.lastAudioCue,
    navigationTargetWorldId: state.navigationTargetWorldId,
    activeMiniGame: state.activeMiniGame ? { ...state.activeMiniGame } : null,
  };
}

function createRuntimeContext(
  manifest: CompiledWorldManifest,
  unlockedIds: string[],
): RuntimeContext {
  return {
    unlockedIds,
    scopeType: manifest.scopeType,
  };
}

function hasUnlock(unlockedIds: string[], unlockDefinitionId: string): boolean {
  return unlockedIds.includes(unlockDefinitionId);
}

function hasItem(inventory: WorldInventoryItem[], itemId: string): boolean {
  return inventory.some((item) => item.id === itemId);
}

function getObject(
  manifest: CompiledWorldManifest,
  objectId: string,
): CompiledWorldManifest["objects"][number] | undefined {
  return manifest.objects.find((object) => object.id === objectId);
}

function resolveMovementPoint(
  manifest: CompiledWorldManifest,
  targetId: string,
  pointKey: string,
) {
  const object = getObject(manifest, targetId);
  if (!object) {
    throw new Error(`Cannot move missing object "${targetId}".`);
  }

  const movementPath = object.components.find((component) => component.type === "movement_path");
  const point = movementPath?.type === "movement_path"
    ? movementPath.points.find((candidate) => candidate.key === pointKey)
    : undefined;

  if (!point) {
    throw new Error(`Object "${targetId}" does not define movement point "${pointKey}".`);
  }

  return point;
}

function conditionsPass(
  conditions: LogicCondition[],
  state: WorldRuntimeState,
  context: RuntimeContext,
): boolean {
  return conditions.every((condition) => {
    switch (condition.type) {
      case "always":
        return true;
      case "state_equals":
        return state.states[condition.stateKey] === condition.value;
      case "unlock_granted":
        return hasUnlock(context.unlockedIds, condition.unlockDefinitionId);
      case "has_item":
        return hasItem(state.inventory, condition.itemId);
      case "flag_enabled":
        return state.flags[condition.flagKey] === true;
      case "child_scope_matches":
        return context.scopeType === condition.scopeType;
    }
  });
}

function matchesTrigger(trigger: LogicTrigger, event: RuntimeTriggerEvent) {
  switch (trigger.type) {
    case "tap":
      return event.type === "tap" && event.targetId === trigger.targetId;
    case "enter_world":
      return event.type === "enter_world";
    case "unlock_granted":
      return event.type === "unlock_granted" && event.unlockDefinitionId === trigger.unlockDefinitionId;
    case "item_used":
      return (
        event.type === "item_used" &&
        event.targetId === trigger.targetId &&
        event.itemId === trigger.itemId
      );
    case "state_changed":
      return (
        event.type === "state_changed" &&
        event.stateKey === trigger.stateKey &&
        event.equals === trigger.equals
      );
  }
}

function applyAction(
  action: LogicAction,
  state: WorldRuntimeState,
  manifest: CompiledWorldManifest,
): RuntimeTriggerEvent[] {
  switch (action.type) {
    case "set_state": {
      const previous = state.states[action.stateKey];
      state.states[action.stateKey] = action.value;
      return previous === action.value
        ? []
        : [{ type: "state_changed", stateKey: action.stateKey, equals: action.value }];
    }
    case "toggle_state": {
      const nextValue =
        state.states[action.stateKey] === action.onValue ? action.offValue : action.onValue;
      const previous = state.states[action.stateKey];
      state.states[action.stateKey] = nextValue;
      return previous === nextValue
        ? []
        : [{ type: "state_changed", stateKey: action.stateKey, equals: nextValue }];
    }
    case "reveal_object":
      state.hiddenObjectIds = state.hiddenObjectIds.filter((id) => id !== action.targetId);
      if (!state.revealedObjectIds.includes(action.targetId)) {
        state.revealedObjectIds.push(action.targetId);
      }
      return [];
    case "hide_object":
      state.revealedObjectIds = state.revealedObjectIds.filter((id) => id !== action.targetId);
      if (!state.hiddenObjectIds.includes(action.targetId)) {
        state.hiddenObjectIds.push(action.targetId);
      }
      return [];
    case "move_object": {
      const destination =
        action.pointKey !== null
          ? resolveMovementPoint(manifest, action.targetId, action.pointKey)
          : { x: action.x!, y: action.y! };
      state.positions[action.targetId] = { x: destination.x, y: destination.y };
      return [];
    }
    case "open_world":
      state.navigationTargetWorldId = action.targetWorldId;
      return [];
    case "grant_item":
      if (!hasItem(state.inventory, action.itemId)) {
        state.inventory.push({ id: action.itemId, label: action.label });
      }
      return [];
    case "consume_item":
      state.inventory = state.inventory.filter((item) => item.id !== action.itemId);
      return [];
    case "show_line":
      state.lastLine = action.text;
      return [];
    case "play_animation":
      state.lastAnimation = action.animationKey;
      return [];
    case "play_audio":
      state.lastAudioCue = action.cueKey;
      return [];
    case "set_flag":
      state.flags[action.flagKey] = action.value;
      return [];
    case "launch_mini_game":
      state.activeMiniGame = { miniGameId: action.miniGameId, label: action.label };
      return [];
  }
}

function runRulesForEvents(
  manifest: CompiledWorldManifest,
  state: WorldRuntimeState,
  events: RuntimeTriggerEvent[],
  context: RuntimeContext,
): LogicResult {
  const nextState = cloneState(state);
  const queue = [...events];
  const appliedActions: LogicAction[] = [];
  let processedCount = 0;

  while (queue.length > 0) {
    const event = queue.shift()!;
    processedCount += 1;
    if (processedCount > MAX_RUNTIME_EVENTS) {
      throw new Error("Game-world logic exceeded the runtime event safety limit.");
    }

    if (
      event.type === "unlock_granted" &&
      !nextState.processedUnlockIds.includes(event.unlockDefinitionId)
    ) {
      nextState.processedUnlockIds.push(event.unlockDefinitionId);
    }

    for (const rule of manifest.logicRules) {
      if (!matchesTrigger(rule.trigger, event)) {
        continue;
      }
      if (!conditionsPass(rule.conditions, nextState, context)) {
        continue;
      }
      for (const action of rule.actions) {
        const followUpEvents = applyAction(action, nextState, manifest);
        appliedActions.push(action);
        queue.push(...followUpEvents);
      }
    }
  }

  return { state: nextState, appliedActions };
}

function prepareStateForInteraction(state: WorldRuntimeState) {
  return resetTransientWorldState(state);
}

function applyItemGateFallback(
  manifest: CompiledWorldManifest,
  state: WorldRuntimeState,
  objectId: string,
  itemId: string,
): LogicResult {
  const nextState = cloneState(state);
  const object = getObject(manifest, objectId);
  const gate = object?.components.find((component) => component.type === "game_world_item_gate");

  if (!gate || gate.type !== "game_world_item_gate") {
    return { state: nextState, appliedActions: [] };
  }

  nextState.lastLine =
    gate.requiredItemId === itemId
      ? (gate.successLine ?? "That fits.")
      : gate.lockedLine;

  return { state: nextState, appliedActions: [] };
}

function objectIsVisible(
  object: CompiledWorldManifest["objects"][number],
  state: WorldRuntimeState,
  context: RuntimeContext,
) {
  if (state.hiddenObjectIds.includes(object.id)) {
    return false;
  }
  if (state.revealedObjectIds.includes(object.id)) {
    return true;
  }
  if (object.hiddenUntilUnlockId && !hasUnlock(context.unlockedIds, object.hiddenUntilUnlockId)) {
    return false;
  }

  for (const component of object.components) {
    if (
      component.type === "unlock_binding" &&
      component.hiddenUntilUnlocked &&
      !hasUnlock(context.unlockedIds, component.unlockDefinitionId)
    ) {
      return false;
    }
    if (component.type === "visibility_rule") {
      const matched = conditionsPass(component.conditions, state, context);
      if (component.mode === "show_when" && !matched) {
        return false;
      }
      if (component.mode === "hide_when" && matched) {
        return false;
      }
    }
  }

  return true;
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
    flags: {},
    revealedObjectIds: [],
    hiddenObjectIds: [],
    processedUnlockIds: [],
    positions,
    inventory: [],
    lastLine: null,
    lastAnimation: null,
    lastAudioCue: null,
    navigationTargetWorldId: null,
    activeMiniGame: null,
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

export function getVisibleObjects(
  manifest: CompiledWorldManifest,
  state: WorldRuntimeState,
  unlockedIds: string[],
) {
  const context = createRuntimeContext(manifest, unlockedIds);
  return manifest.objects.filter((object) => objectIsVisible(object, state, context));
}

export function runTapInteraction(
  manifest: CompiledWorldManifest,
  state: WorldRuntimeState,
  objectId: string,
  unlockedIds: string[],
): LogicResult {
  const preparedState = prepareStateForInteraction(state);
  return runRulesForEvents(
    manifest,
    preparedState,
    [{ type: "tap", targetId: objectId }],
    createRuntimeContext(manifest, unlockedIds),
  );
}

export function runItemUseInteraction(
  manifest: CompiledWorldManifest,
  state: WorldRuntimeState,
  objectId: string,
  itemId: string,
  unlockedIds: string[],
): LogicResult {
  const preparedState = prepareStateForInteraction(state);
  const result = runRulesForEvents(
    manifest,
    preparedState,
    [{ type: "item_used", targetId: objectId, itemId }],
    createRuntimeContext(manifest, unlockedIds),
  );

  if (result.appliedActions.length > 0) {
    return result;
  }

  return applyItemGateFallback(manifest, result.state, objectId, itemId);
}

export function runEnterWorldInteraction(
  manifest: CompiledWorldManifest,
  state: WorldRuntimeState,
  unlockedIds: string[],
): LogicResult {
  const preparedState = prepareStateForInteraction(state);
  return runRulesForEvents(
    manifest,
    preparedState,
    [{ type: "enter_world" }],
    createRuntimeContext(manifest, unlockedIds),
  );
}

export function runUnlockGrantedInteraction(
  manifest: CompiledWorldManifest,
  state: WorldRuntimeState,
  unlockedIds: string[],
  unlockDefinitionIds?: string[],
): LogicResult {
  const pendingUnlockIds = (unlockDefinitionIds ?? unlockedIds).filter(
    (unlockId) => !state.processedUnlockIds.includes(unlockId),
  );
  if (pendingUnlockIds.length === 0) {
    return { state: cloneState(state), appliedActions: [] };
  }

  return runRulesForEvents(
    manifest,
    prepareStateForInteraction(state),
    pendingUnlockIds.map((unlockDefinitionId) => ({
      type: "unlock_granted" as const,
      unlockDefinitionId,
    })),
    createRuntimeContext(manifest, unlockedIds),
  );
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

export function getApplicableRules(
  manifest: CompiledWorldManifest,
  objectId: string,
): LogicRule[] {
  return manifest.logicRules.filter((rule) => {
    return (
      (rule.trigger.type === "tap" && rule.trigger.targetId === objectId) ||
      (rule.trigger.type === "item_used" && rule.trigger.targetId === objectId)
    );
  });
}
