import {
  getWorldObjectBehaviorComponents,
  getWorldObjectMovementPathComponent,
  getWorldObjectNavigationLinkComponent,
  getWorldObjectVisibilityRules,
  materializeCompiledWorldManifest,
  materializeCompiledWorldObject,
  type CompiledWorldManifest,
  type MaterializedWorldManifest,
  type MaterializedWorldObject,
  type ParameterValue,
} from "@repo/game-world-schema";
import type {
  BehaviorComponent,
  LogicAction,
  LogicCondition,
} from "@repo/game-world-schema";

import {
  cloneState,
  closeMiniGame,
  getObjectRuntimeStates,
  getObjectRuntimeVisibility,
  incrementObjectTapCount,
  nextEffectToken,
  pushRuntimeEffect,
  resetTransientWorldState,
  setObjectRuntimePosition,
  setObjectRuntimeVisibility,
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
  | { type: "state_changed"; targetId: string; stateKey: string; equals: string }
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

function getObjectStateValue(
  state: WorldRuntimeState,
  targetId: string | null,
  stateKey: string,
) {
  if (!targetId) {
    return undefined;
  }

  return getObjectRuntimeStates(state, targetId)[stateKey];
}

function setObjectStateValue(
  state: WorldRuntimeState,
  targetId: string | null,
  stateKey: string,
  value: string,
) {
  if (!targetId) {
    throw new Error(`State action for "${stateKey}" is missing a target object id.`);
  }

  const runtimeStates = getObjectRuntimeStates(state, targetId);
  const previous = runtimeStates[stateKey];
  runtimeStates[stateKey] = value;
  return previous;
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

  const movementPath = getWorldObjectMovementPathComponent(object);
  const point = movementPath?.points.find(
    (candidate) => candidate.key === pointKey,
  );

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
        return (
          getObjectStateValue(state, condition.targetId, condition.stateKey) ===
          condition.value
        );
      case "unlock_granted":
        return hasUnlock(context.unlockedIds, condition.unlockDefinitionId);
      case "unlock_not_granted":
        return !hasUnlock(context.unlockedIds, condition.unlockDefinitionId);
      case "has_item":
        return hasItem(state.inventory, condition.itemId);
      case "scope_matches":
        return context.scopeType === condition.scopeType;
    }
  });
}

function createImplicitNavigationBehavior(targetWorldId: string): BehaviorComponent {
  return {
    type: "behavior",
    id: "__navigation_link__",
    trigger: { type: "tap" },
    conditions: [{ type: "always" }],
    actions: [{ type: "open_world", targetWorldId }],
  };
}

function matchesBehaviorTrigger(
  objectId: string,
  trigger: BehaviorComponent["trigger"],
  event: RuntimeTriggerEvent,
) {
  switch (trigger.type) {
    case "tap":
      return event.type === "tap" && event.targetId === objectId;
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
        event.targetId === objectId &&
        (trigger.itemId === null || event.itemId === trigger.itemId)
      );
    case "state_changed":
      return (
        event.type === "state_changed" &&
        event.targetId === (trigger.targetId ?? objectId) &&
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

function getTriggeredBehaviors(
  manifest: RuntimeManifest,
  event: RuntimeTriggerEvent,
) {
  if (event.type === "tap") {
    const targetObject = manifest.objects.find((object) => object.id === event.targetId);
    if (!targetObject) {
      return [];
    }

    const explicitBehaviors = getWorldObjectBehaviorComponents(targetObject).filter(
      (behavior) => matchesBehaviorTrigger(targetObject.id, behavior.trigger, event),
    );
    const navigationLink = getWorldObjectNavigationLinkComponent(targetObject);
    const hasExplicitOpenWorldAction = explicitBehaviors.some((behavior) =>
      behavior.actions.some((action) => action.type === "open_world"),
    );

    if (!navigationLink || hasExplicitOpenWorldAction) {
      return explicitBehaviors;
    }

    return [
      ...explicitBehaviors,
      createImplicitNavigationBehavior(navigationLink.targetWorldId),
    ];
  }

  if (event.type !== "item_used") {
    return manifest.objects.flatMap((object) =>
      getWorldObjectBehaviorComponents(object)
        .filter((behavior) =>
          matchesBehaviorTrigger(object.id, behavior.trigger, event),
        ),
    );
  }

  const targetObject = manifest.objects.find((object) => object.id === event.targetId);
  if (!targetObject) {
    return [];
  }

  const behaviors = getWorldObjectBehaviorComponents(targetObject);
  const specificBehaviors = behaviors
    .filter(
      (behavior) =>
        behavior.trigger.type === "item_used" &&
        behavior.trigger.itemId === event.itemId,
    );
  if (specificBehaviors.length > 0) {
    return specificBehaviors;
  }

  return behaviors
    .filter(
      (behavior) =>
        behavior.trigger.type === "item_used" &&
        behavior.trigger.itemId === null,
    );
}

function applyAction(
  action: LogicAction,
  state: WorldRuntimeState,
  manifest: RuntimeManifest,
): RuntimeTriggerEvent[] {
  switch (action.type) {
    case "set_state": {
      const previous = setObjectStateValue(
        state,
        action.targetId,
        action.stateKey,
        action.value,
      );
      return previous === action.value
        ? []
        : [
            {
              type: "state_changed",
              targetId: action.targetId!,
              stateKey: action.stateKey,
              equals: action.value,
            },
          ];
    }
    case "toggle_state": {
      const nextValue =
        getObjectStateValue(state, action.targetId, action.stateKey) ===
        action.onValue
          ? action.offValue
          : action.onValue;
      const previous = setObjectStateValue(
        state,
        action.targetId,
        action.stateKey,
        nextValue,
      );
      return previous === nextValue
        ? []
        : [
            {
              type: "state_changed",
              targetId: action.targetId!,
              stateKey: action.stateKey,
              equals: nextValue,
            },
          ];
    }
    case "reveal_object":
      setObjectRuntimeVisibility(state, action.targetId, "visible");
      return [];
    case "hide_object":
      setObjectRuntimeVisibility(state, action.targetId, "hidden");
      return [];
    case "move_object": {
      const destination =
        action.pointKey !== null
          ? resolveMovementPoint(manifest, action.targetId, action.pointKey)
          : { x: action.x!, y: action.y! };
      setObjectRuntimePosition(state, action.targetId, {
        x: destination.x,
        y: destination.y,
      });
      return [];
    }
    case "open_world":
      pushRuntimeEffect(state, {
        type: "navigation",
        targetWorldId: action.targetWorldId,
      });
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
      pushRuntimeEffect(state, {
        type: "line",
        text: action.text,
      });
      return [];
    case "play_animation":
      pushRuntimeEffect(state, {
        type: "animation",
        animationKey: action.animationKey,
      });
      return [];
    case "play_audio":
      pushRuntimeEffect(state, {
        type: "audio",
        cueKey: action.cueKey,
      });
      return [];
    case "launch_mini_game":
      state.activeMiniGame = {
        miniGameId: action.miniGameId,
        label: action.label,
        payload: action.payload,
        token: nextEffectToken(state),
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

    for (const behavior of getTriggeredBehaviors(manifest, event)) {
      if (!conditionsPass(behavior.conditions, nextState, context)) {
        continue;
      }
      for (const action of behavior.actions) {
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

function objectIsVisible(
  object: CompiledWorldManifest["objects"][number] | MaterializedWorldObject,
  state: WorldRuntimeState,
  context: RuntimeContext,
) {
  const resolvedObject = materializeCompiledWorldObject(object);
  const visibilityOverride = getObjectRuntimeVisibility(state, object.id);

  if (visibilityOverride === "hidden") {
    return false;
  }
  if (visibilityOverride === "visible") {
    return true;
  }

  for (const component of getWorldObjectVisibilityRules(resolvedObject)) {
    const matched = conditionsPass(component.conditions, state, context);
    if (component.mode === "show_when" && !matched) {
      return false;
    }
    if (component.mode === "hide_when" && matched) {
      return false;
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
  incrementObjectTapCount(preparedState, objectId);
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
  return runRulesForEvents(
    manifest,
    preparedState,
    [{ type: "item_used", targetId: objectId, itemId }],
    createRuntimeContext(manifest, unlockedIds),
  );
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
