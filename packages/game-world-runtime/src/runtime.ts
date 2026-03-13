import {
  materializeCompiledWorldManifest,
  materializeCompiledWorldObject,
  type CompiledWorldManifest,
  type MaterializedWorldManifest,
  type MaterializedWorldObject,
  type ParameterValue,
} from "@repo/game-world-schema";
import type {
  LogicAction,
  LogicCondition,
  LogicRule,
  LogicTrigger,
} from "@repo/game-world-schema";

import {
  cloneState,
  closeMiniGame,
  nextPresentationToken,
  resetTransientWorldState,
} from "./state";
import type {
  LogicResult,
  MiniGameCompletion,
  WorldInventoryItem,
  WorldRuntimeState,
} from "./types";

type RuntimeContext = {
  unlockedIds: string[];
  scopeType: CompiledWorldManifest["scopeType"];
};

type RuntimeManifest = CompiledWorldManifest | MaterializedWorldManifest;

type RuntimeTriggerEvent =
  | { type: "tap"; targetId: string }
  | { type: "enter_world" }
  | { type: "unlock_granted"; unlockDefinitionId: string }
  | { type: "item_used"; targetId: string; itemId: string }
  | { type: "state_changed"; stateKey: string; equals: string }
  | { type: "mini_game_completed"; miniGameId: string };

const MAX_RUNTIME_EVENTS = 100;

function createRuntimeContext(
  manifest: RuntimeManifest,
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
  manifest: RuntimeManifest,
  objectId: string,
): MaterializedWorldObject | undefined {
  const object = manifest.objects.find((item) => item.id === objectId);
  return object ? materializeCompiledWorldObject(object) : undefined;
}

function resolveMovementPoint(
  manifest: RuntimeManifest,
  targetId: string,
  pointKey: string,
) {
  const object = getObject(manifest, targetId);
  if (!object) {
    throw new Error(`Cannot move missing object "${targetId}".`);
  }

  const movementPath = object.components.find(
    (component) => component.type === "movement_path",
  );
  const point =
    movementPath?.type === "movement_path"
      ? movementPath.points.find((candidate) => candidate.key === pointKey)
      : undefined;

  if (!point) {
    throw new Error(
      `Object "${targetId}" does not define movement point "${pointKey}".`,
    );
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
      return (
        event.type === "unlock_granted" &&
        event.unlockDefinitionId === trigger.unlockDefinitionId
      );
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
    case "mini_game_completed":
      return (
        event.type === "mini_game_completed" &&
        event.miniGameId === trigger.miniGameId
      );
  }
}

function applyAction(
  action: LogicAction,
  state: WorldRuntimeState,
  manifest: RuntimeManifest,
): RuntimeTriggerEvent[] {
  switch (action.type) {
    case "set_state": {
      const previous = state.states[action.stateKey];
      state.states[action.stateKey] = action.value;
      return previous === action.value
        ? []
        : [
            {
              type: "state_changed",
              stateKey: action.stateKey,
              equals: action.value,
            },
          ];
    }
    case "toggle_state": {
      const nextValue =
        state.states[action.stateKey] === action.onValue
          ? action.offValue
          : action.onValue;
      const previous = state.states[action.stateKey];
      state.states[action.stateKey] = nextValue;
      return previous === nextValue
        ? []
        : [
            {
              type: "state_changed",
              stateKey: action.stateKey,
              equals: nextValue,
            },
          ];
    }
    case "reveal_object":
      state.hiddenObjectIds = state.hiddenObjectIds.filter(
        (id) => id !== action.targetId,
      );
      if (!state.revealedObjectIds.includes(action.targetId)) {
        state.revealedObjectIds.push(action.targetId);
      }
      return [];
    case "hide_object":
      state.revealedObjectIds = state.revealedObjectIds.filter(
        (id) => id !== action.targetId,
      );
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
      state.inventory = state.inventory.filter(
        (item) => item.id !== action.itemId,
      );
      return [];
    case "show_line":
      state.lastLine = action.text;
      return [];
    case "play_animation":
      state.lastAnimation = {
        animationKey: action.animationKey,
        token: nextPresentationToken(state),
      };
      return [];
    case "play_audio":
      state.lastAudioCue = {
        cueKey: action.cueKey,
        token: nextPresentationToken(state),
      };
      return [];
    case "set_flag":
      state.flags[action.flagKey] = action.value;
      return [];
    case "launch_mini_game":
      state.activeMiniGame = {
        miniGameId: action.miniGameId,
        label: action.label,
        payload: action.payload,
        token: nextPresentationToken(state),
      };
      return [];
  }
}

function runRulesForEvents(
  manifest: RuntimeManifest,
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
      throw new Error(
        "Game-world logic exceeded the runtime event safety limit.",
      );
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
  manifest: RuntimeManifest,
  state: WorldRuntimeState,
  objectId: string,
  itemId: string,
): LogicResult {
  const nextState = cloneState(state);
  const object = getObject(manifest, objectId);
  const gate = object?.components.find(
    (component) => component.type === "game_world_item_gate",
  );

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
  object: CompiledWorldManifest["objects"][number] | MaterializedWorldObject,
  state: WorldRuntimeState,
  context: RuntimeContext,
) {
  const resolvedObject = materializeCompiledWorldObject(object);

  if (state.hiddenObjectIds.includes(object.id)) {
    return false;
  }
  if (state.revealedObjectIds.includes(object.id)) {
    return true;
  }
  if (
    resolvedObject.hiddenUntilUnlockId &&
    !hasUnlock(context.unlockedIds, resolvedObject.hiddenUntilUnlockId)
  ) {
    return false;
  }

  for (const component of resolvedObject.components) {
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

export function applyConfigurableParameters(
  manifest: CompiledWorldManifest,
  parameterValues: Record<string, ParameterValue>,
): MaterializedWorldManifest {
  return materializeCompiledWorldManifest(manifest, parameterValues);
}

export function getVisibleObjects(
  manifest: RuntimeManifest,
  state: WorldRuntimeState,
  unlockedIds: string[],
) {
  const context = createRuntimeContext(manifest, unlockedIds);
  return manifest.objects.filter((object) =>
    objectIsVisible(object, state, context),
  );
}

export function runTapInteraction(
  manifest: RuntimeManifest,
  state: WorldRuntimeState,
  objectId: string,
  unlockedIds: string[],
): LogicResult {
  const preparedState = prepareStateForInteraction(state);
  preparedState.objectTapCounts[objectId] =
    (preparedState.objectTapCounts[objectId] ?? 0) + 1;
  return runRulesForEvents(
    manifest,
    preparedState,
    [{ type: "tap", targetId: objectId }],
    createRuntimeContext(manifest, unlockedIds),
  );
}

export function runItemUseInteraction(
  manifest: RuntimeManifest,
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
  manifest: RuntimeManifest,
  state: WorldRuntimeState,
  unlockedIds: string[],
  enteredAt = new Date().toISOString(),
): LogicResult {
  const preparedState = prepareStateForInteraction(state);
  preparedState.visitCount += 1;
  preparedState.lastEnteredAt = enteredAt;
  return runRulesForEvents(
    manifest,
    preparedState,
    [{ type: "enter_world" }],
    createRuntimeContext(manifest, unlockedIds),
  );
}

export function runUnlockGrantedInteraction(
  manifest: RuntimeManifest,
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

export function runMiniGameCompletedInteraction(
  manifest: RuntimeManifest,
  state: WorldRuntimeState,
  unlockedIds: string[],
  completion: MiniGameCompletion,
): LogicResult {
  const preparedState = closeMiniGame(prepareStateForInteraction(state));
  return runRulesForEvents(
    manifest,
    preparedState,
    [{ type: "mini_game_completed", miniGameId: completion.miniGameId }],
    createRuntimeContext(manifest, unlockedIds),
  );
}

export function getApplicableRules(
  manifest: RuntimeManifest,
  objectId: string,
): LogicRule[] {
  return manifest.logicRules.filter((rule) => {
    return (
      (rule.trigger.type === "tap" && rule.trigger.targetId === objectId) ||
      (rule.trigger.type === "item_used" && rule.trigger.targetId === objectId)
    );
  });
}
