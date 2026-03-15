import {
  unlockCatalogSchema,
  type UnlockCatalog,
  type UnlockDefinition,
} from "@repo/game-world-content";
import {
  behaviorComponentSchema,
  behaviorTriggerSchema,
  characterDefinitionSchema,
  characterMotionPresetSchema,
  characterSpeechBubbleToneSchema,
  logicActionSchema,
  logicConditionSchema,
  mainCharacterScriptDefinitionSchema,
  mainCharacterScriptOccasionSchema,
  mapDefinitionSchema,
  prefabComponentSchema,
  prefabDefinitionSchema,
  parameterDefinitionSchema,
  scriptConditionSchema,
  worldDefinitionSchema,
  type BehaviorComponent,
  type BehaviorTrigger,
  type CharacterDefinition,
  type LogicAction,
  type LogicCondition,
  type MainCharacterScriptDefinition,
  type MapDefinition,
  type PrefabDefinition,
  type ScriptBeat,
  type ScriptCondition,
  type WorldDefinition,
} from "@repo/game-world-schema";
import { parseJsoncDocument } from "@repo/game-world-schema/jsonc";

import type { EditorFileKind } from "./editor-types";

export type EditorDocumentByKind = {
  map: MapDefinition;
  prefab: PrefabDefinition;
  world: WorldDefinition;
  unlock: UnlockCatalog;
  character: CharacterDefinition;
  script: MainCharacterScriptDefinition;
};

export type EditorDocument = EditorDocumentByKind[EditorFileKind];
export type WorldPlacement = WorldDefinition["placements"][number];
export type PlacementComponent = WorldPlacement["components"][number];
export type WorldNavigationItem = WorldDefinition["navigation"][number];
export type MapNode = MapDefinition["nodes"][number];
export type PrefabComponent = PrefabDefinition["components"][number];
export type RenderTransformComponent = Extract<
  PrefabComponent,
  { type: "render_transform" }
>;
export type ParameterDefinition = PrefabDefinition["parameters"][number];
export type ScriptRoute = Extract<
  ScriptBeat,
  { type: "branch" }
>["routes"][number];
export type UnlockCatalogEntry = UnlockCatalog["unlocks"][number];

export const unlockStatusOptions = ["active", "retired"] as const;

export const scopeTypeOptions = ["child", "family_shared"] as const;
export const logicTriggerTypeOptions = [
  "tap",
  "enter_world",
  "unlock_granted",
  "item_used",
  "state_changed",
  "mini_game_completed",
] as const;
export const logicConditionTypeOptions = [
  "always",
  "state_equals",
  "unlock_granted",
  "unlock_not_granted",
  "has_item",
  "scope_matches",
] as const;
export const logicActionTypeOptions = [
  "set_state",
  "toggle_state",
  "reveal_object",
  "hide_object",
  "move_object",
  "open_world",
  "grant_item",
  "consume_item",
  "show_line",
  "play_animation",
  "play_audio",
  "launch_mini_game",
] as const;
export const prefabComponentTypeOptions = [
  "sprite",
  "label",
  "interaction_hotspot",
  "navigation_link",
  "rive_actor",
  "movement_path",
  "draggable",
  "collision",
  "state_value",
  "visibility_rule",
  "behavior",
] as const;
export const scriptBeatTypeOptions = [
  "line",
  "ai_line",
  "branch_condition",
  "branch_random",
] as const;
export const scriptConditionTypeOptions = [
  "always",
  "has_done_action_today",
  "has_any_points_today",
  "has_active_quests",
  "prefab_id_is",
  "world_id_is",
  "has_recent_unlock",
] as const;
export const scriptOccasionOptions = mainCharacterScriptOccasionSchema.options;
export const characterMotionPresetOptions = characterMotionPresetSchema.options;
export const characterSpeechBubbleToneOptions =
  characterSpeechBubbleToneSchema.options;

export function parseEditorDocument<K extends EditorFileKind>(
  kind: K,
  source: string,
): EditorDocumentByKind[K] {
  switch (kind) {
    case "map":
      return parseJsoncDocument(
        source,
        mapDefinitionSchema,
      ) as EditorDocumentByKind[K];
    case "prefab":
      return parseJsoncDocument(
        source,
        prefabDefinitionSchema,
      ) as EditorDocumentByKind[K];
    case "world":
      return parseJsoncDocument(
        source,
        worldDefinitionSchema,
      ) as EditorDocumentByKind[K];
    case "unlock":
      return parseJsoncDocument(
        source,
        unlockCatalogSchema,
      ) as EditorDocumentByKind[K];
    case "character":
      return parseJsoncDocument(
        source,
        characterDefinitionSchema,
      ) as EditorDocumentByKind[K];
    case "script":
      return parseJsoncDocument(
        source,
        mainCharacterScriptDefinitionSchema,
      ) as EditorDocumentByKind[K];
    default:
      throw new Error(`Unsupported editor file kind "${String(kind)}".`);
  }
}

export function serializeEditorDocument<K extends EditorFileKind>(
  kind: K,
  document: EditorDocumentByKind[K],
) {
  switch (kind) {
    case "map":
    case "prefab":
    case "world":
    case "unlock":
    case "character":
    case "script":
      return `${JSON.stringify(document, null, 2)}\n`;
    default:
      throw new Error(`Unsupported editor file kind "${String(kind)}".`);
  }
}

export function formatTitle(value: string) {
  return value
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function slugify(value: string) {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return normalized || "item";
}

export function makeUniqueId(base: string, existingIds: string[]) {
  const normalizedBase = slugify(base);
  if (!existingIds.includes(normalizedBase)) {
    return normalizedBase;
  }

  let suffix = 2;
  while (existingIds.includes(`${normalizedBase}_${suffix}`)) {
    suffix += 1;
  }
  return `${normalizedBase}_${suffix}`;
}

export function createWorldPlacement(
  prefab: PrefabDefinition | null,
  existingIds: string[],
): WorldPlacement {
  const baseId = makeUniqueId(prefab?.id ?? "new_object", existingIds);
  return {
    id: baseId,
    prefabId: prefab?.id ?? "",
    x: 120,
    y: 120,
    width: null,
    height: null,
    parameterValues: {},
    components: [],
  };
}

export function createWorldNavigation(
  existingIds: string[],
  targetWorldId: string | null,
): WorldNavigationItem {
  const safeTarget = targetWorldId ?? "target_world";
  return {
    id: makeUniqueId(`nav_${safeTarget}`, existingIds),
    label: targetWorldId ? `To ${formatTitle(targetWorldId)}` : "New link",
    targetWorldId: targetWorldId ?? "",
    x: 200,
    y: 180,
  };
}

export function createMapNode(
  existingIds: string[],
  worldId: string | null,
  label?: string,
): MapNode {
  const baseWorldId = worldId ?? "world";
  return {
    id: makeUniqueId(`node_${baseWorldId}`, existingIds),
    worldId: worldId ?? "",
    label: label ?? (worldId ? formatTitle(worldId) : "New node"),
    x: 140,
    y: 120,
    scopeType: "child",
  };
}

export function createBehaviorTrigger(
  type: (typeof logicTriggerTypeOptions)[number],
): BehaviorTrigger {
  switch (type) {
    case "tap":
      return behaviorTriggerSchema.parse({ type });
    case "enter_world":
      return behaviorTriggerSchema.parse({ type });
    case "unlock_granted":
      return behaviorTriggerSchema.parse({
        type,
        unlockDefinitionId: "unlock_id",
      });
    case "item_used":
      return behaviorTriggerSchema.parse({
        type,
        itemId: "item_id",
      });
    case "state_changed":
      return behaviorTriggerSchema.parse({
        type,
        targetId: null,
        stateKey: "state_key",
        equals: "value",
      });
    case "mini_game_completed":
      return behaviorTriggerSchema.parse({ type, miniGameId: "mini_game" });
    default:
      return behaviorTriggerSchema.parse({ type: "enter_world" });
  }
}

export function createLogicCondition(
  type: (typeof logicConditionTypeOptions)[number],
): LogicCondition {
  switch (type) {
    case "always":
      return logicConditionSchema.parse({ type });
    case "state_equals":
      return logicConditionSchema.parse({
        type,
        targetId: null,
        stateKey: "state_key",
        value: "value",
      });
    case "unlock_granted":
    case "unlock_not_granted":
      return logicConditionSchema.parse({
        type,
        unlockDefinitionId: "unlock_id",
      });
    case "has_item":
      return logicConditionSchema.parse({ type, itemId: "item_id" });
    case "scope_matches":
      return logicConditionSchema.parse({ type, scopeType: "child" });
    default:
      return logicConditionSchema.parse({ type: "always" });
  }
}

export function createLogicAction(
  type: (typeof logicActionTypeOptions)[number],
): LogicAction {
  switch (type) {
    case "set_state":
      return logicActionSchema.parse({
        type,
        targetId: null,
        stateKey: "state_key",
        value: "value",
      });
    case "toggle_state":
      return logicActionSchema.parse({
        type,
        targetId: null,
        stateKey: "state_key",
        onValue: "open",
        offValue: "closed",
      });
    case "reveal_object":
      return logicActionSchema.parse({ type, targetId: "target_object" });
    case "hide_object":
      return logicActionSchema.parse({ type, targetId: "target_object" });
    case "move_object":
      return logicActionSchema.parse({
        type,
        targetId: "target_object",
        pointKey: null,
        x: 0,
        y: 0,
      });
    case "open_world":
      return logicActionSchema.parse({ type, targetWorldId: "world_id" });
    case "grant_item":
      return logicActionSchema.parse({
        type,
        itemId: "item_id",
        label: "Item",
      });
    case "consume_item":
      return logicActionSchema.parse({ type, itemId: "item_id" });
    case "show_line":
      return logicActionSchema.parse({ type, text: "A warm little line." });
    case "play_animation":
      return logicActionSchema.parse({ type, animationKey: "animation_key" });
    case "play_audio":
      return logicActionSchema.parse({ type, cueKey: "audio_key" });
    case "launch_mini_game":
      return logicActionSchema.parse({
        type,
        miniGameId: "mini_game",
        label: "Mini game",
        payload: {},
      });
    default:
      return logicActionSchema.parse({
        type: "show_line",
        text: "A warm little line.",
      });
  }
}

export function createBehaviorComponent(
  existingIds: string[],
): BehaviorComponent {
  return behaviorComponentSchema.parse({
    type: "behavior",
    id: makeUniqueId("new_behavior", existingIds),
    trigger: createBehaviorTrigger("tap"),
    conditions: [createLogicCondition("always")],
    actions: [createLogicAction("show_line")],
  });
}

export function createRenderTransformComponent(
  id = "instance_transform",
): RenderTransformComponent {
  return prefabComponentSchema.parse({
    id,
    type: "render_transform",
    scaleX: 1,
    scaleY: 1,
    rotationDeg: 0,
  }) as RenderTransformComponent;
}

export function createPrefabComponent(
  type: (typeof prefabComponentTypeOptions)[number],
  existingIds: string[] = [],
): PrefabComponent {
  const id = makeUniqueId(type, existingIds);

  switch (type) {
    case "sprite":
      return prefabComponentSchema.parse({
        id,
        type,
        asset: { assetKey: "shape_asset", kind: "shape", color: "#A2D2FF" },
        width: 120,
        height: 120,
        text: null,
      });
    case "label":
      return prefabComponentSchema.parse({
        id,
        type,
        text: "Label",
        tone: "soft",
      });
    case "interaction_hotspot":
      return prefabComponentSchema.parse({
        id,
        type,
        label: "Tap",
      });
    case "navigation_link":
      return prefabComponentSchema.parse({
        id,
        type,
        targetWorldId: "target_world",
        label: "Go",
      });
    case "rive_actor":
      return prefabComponentSchema.parse({
        id,
        type,
        assetKey: "rive_asset",
        artboard: null,
        stateMachine: null,
        animation: null,
        fallbackColor: "#9EE3D5",
        label: "Rive actor",
      });
    case "movement_path":
      return prefabComponentSchema.parse({
        id,
        type,
        points: [{ key: "point_a", x: 0, y: 0, label: "Point A" }],
      });
    case "draggable":
      return prefabComponentSchema.parse({
        id,
        type,
        axis: "both",
        snapToPath: false,
        pathObjectId: null,
      });
    case "collision":
      return prefabComponentSchema.parse({
        id,
        type,
        insetTop: 0,
        insetRight: 0,
        insetBottom: 0,
        insetLeft: 0,
        margin: 0,
      });
    case "state_value":
      return prefabComponentSchema.parse({
        id,
        type,
        stateKey: "state_key",
        value: "default",
      });
    case "visibility_rule":
      return prefabComponentSchema.parse({
        id,
        type,
        mode: "show_when",
        conditions: [createLogicCondition("always")],
      });
    case "behavior":
      return createBehaviorComponent([]);
    default:
      return prefabComponentSchema.parse({
        id,
        type: "label",
        text: "Label",
        tone: "soft",
      });
  }
}

export function createPrefabDefinition(
  existingIds: string[],
): PrefabDefinition {
  const id = makeUniqueId("new_prefab", existingIds);
  return prefabDefinitionSchema.parse({
    id,
    name: formatTitle(id),
    defaultWidth: 120,
    defaultHeight: 120,
    tags: [],
    components: [],
    parameters: [],
    interactionScript: null,
  });
}

export function createParameterDefinition(
  existingKeys: string[],
): ParameterDefinition {
  return parameterDefinitionSchema.parse({
    key: makeUniqueId("parameter", existingKeys),
    label: "New parameter",
    valueType: "text",
    defaultValue: "",
    options: [],
    exposeToParents: true,
    ownerScopeType: "child",
  });
}

export function createUnlockDefinition(
  existingIds: string[],
): UnlockDefinition {
  return {
    id: makeUniqueId("unlock", existingIds),
    name: "New unlock",
    theme: "home",
    ownerScopeType: "child",
    status: "active",
    sortOrder: 10,
    requiresUnlockIds: [],
    worldId: "home_base",
    objectIds: ["object_id"],
    narrativeCopy: "A new reward appears.",
  };
}

export function createScriptCondition(
  type: (typeof scriptConditionTypeOptions)[number],
): ScriptCondition {
  switch (type) {
    case "always":
    case "has_done_action_today":
    case "has_any_points_today":
    case "has_active_quests":
    case "has_recent_unlock":
      return scriptConditionSchema.parse({ type });
    case "prefab_id_is":
      return scriptConditionSchema.parse({
        type,
        prefabId: "prefab_id",
      });
    case "world_id_is":
      return scriptConditionSchema.parse({
        type,
        worldId: "world_id",
      });
    default:
      return scriptConditionSchema.parse({ type: "always" });
  }
}

export function createScriptBeat(
  type: (typeof scriptBeatTypeOptions)[number],
  existingIds: string[],
): ScriptBeat {
  const id = makeUniqueId(type, existingIds);
  switch (type) {
    case "line":
      return {
        id,
        type: "line",
        text: "A warm authored line.",
        nextBeatId: null,
      };
    case "ai_line":
      return {
        id,
        type: "ai_line",
        prompt: "Write one short child-safe line about {{latestActionName}}.",
        fallbackText: "Something bright happened today.",
        skipOnFailure: false,
        nextBeatId: null,
      };
    case "branch_condition":
      return {
        id,
        type: "branch",
        mode: "condition",
        routes: [
          {
            id: "default_route",
            condition: createScriptCondition("always"),
            nextBeatId: makeUniqueId("next_line", [...existingIds, id]),
          },
        ],
      };
    case "branch_random":
      return {
        id,
        type: "branch",
        mode: "random",
        routes: [
          {
            id: "route_a",
            weight: 1,
            nextBeatId: makeUniqueId("next_line", [...existingIds, id]),
          },
          {
            id: "route_b",
            weight: 1,
            nextBeatId: makeUniqueId("alt_line", [
              ...existingIds,
              id,
              "next_line",
            ]),
          },
        ],
      };
    default:
      return {
        id,
        type: "line",
        text: "A warm authored line.",
        nextBeatId: null,
      };
  }
}

export function createCharacterDefinition(
  existingIds: string[],
): CharacterDefinition {
  return characterDefinitionSchema.parse({
    id: makeUniqueId("character", existingIds),
    name: "New Character",
    description: "",
    kind: "primary",
    visuals: {
      worldAssetKey: null,
      portraitAssetKey: null,
      mapIconAssetKey: null,
      accentColor: "#FFC857",
      coreColor: "#FFE39A",
      shadowColor: "rgba(24, 49, 74, 0.16)",
      nameplateColor: "#FFF4CC",
      scale: 1,
    },
    motion: {
      preset: "bouncy",
    },
    ui: {
      speechBubbleTone: "sunny",
    },
    scriptVariables: {
      characterName: "New Character",
    },
  });
}
