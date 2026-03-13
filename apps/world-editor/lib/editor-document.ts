import {
  logicActionSchema,
  logicConditionSchema,
  logicPackDefinitionSchema,
  logicRuleSchema,
  logicTriggerSchema,
  mapDefinitionSchema,
  parseJsoncDocument,
  prefabComponentSchema,
  prefabDefinitionSchema,
  scriptPackDefinitionSchema,
  parameterDefinitionSchema,
  worldDefinitionSchema,
  type LogicAction,
  type LogicCondition,
  type LogicPackDefinition,
  type LogicRule,
  type LogicTrigger,
  type MapDefinition,
  type PrefabDefinition,
  type ScriptPackDefinition,
  type WorldDefinition,
} from "@repo/game-world-schema";

import type { EditorFileKind } from "./editor-types";

export type EditorDocumentByKind = {
  map: MapDefinition;
  prefab: PrefabDefinition;
  logicPack: LogicPackDefinition;
  world: WorldDefinition;
  scriptPack: ScriptPackDefinition;
};

export type EditorDocument = EditorDocumentByKind[EditorFileKind];
export type WorldPlacement = WorldDefinition["placements"][number];
export type WorldNavigationItem = WorldDefinition["navigation"][number];
export type MapNode = MapDefinition["nodes"][number];
export type PrefabComponent = PrefabDefinition["components"][number];
export type ParameterDefinition = PrefabDefinition["parameters"][number];
export type ScriptBlock =
  ScriptPackDefinition["blocksByOccasion"][string][number];
export type ScriptCondition = ScriptBlock["conditions"][number];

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
  "has_item",
  "flag_enabled",
  "child_scope_matches",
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
  "set_flag",
  "launch_mini_game",
] as const;
export const prefabComponentTypeOptions = [
  "sprite",
  "label",
  "interaction_hotspot",
  "state_toggle",
  "navigation_link",
  "game_world_item_gate",
  "play_animation",
  "rive_actor",
  "movement_path",
  "draggable",
  "audio_cue",
  "visibility_rule",
  "unlock_binding",
] as const;
export const scriptBlockTypeOptions = [
  "literal_pool",
  "template_line",
  "live_stat_block",
  "llm_block",
] as const;
export const scriptConditionTypeOptions = [
  "always",
  "has_recent_unlock",
  "has_parent_note",
  "repeat_open",
] as const;
export const liveValueOptions = [
  "child_name",
  "active_quest_count",
  "total_points_today",
  "points_breakdown_today",
  "featured_point_amount_today",
  "featured_point_type_name_today",
] as const;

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
    case "logicPack":
      return parseJsoncDocument(
        source,
        logicPackDefinitionSchema,
      ) as EditorDocumentByKind[K];
    case "world":
      return parseJsoncDocument(
        source,
        worldDefinitionSchema,
      ) as EditorDocumentByKind[K];
    case "scriptPack":
      return parseJsoncDocument(
        source,
        scriptPackDefinitionSchema,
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
    case "logicPack":
    case "world":
    case "scriptPack":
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
    parameterValues: Object.fromEntries(
      (prefab?.parameters ?? []).map((parameter) => [
        parameter.key,
        parameter.defaultValue,
      ]),
    ),
    overrides: {
      label: prefab ? formatTitle(prefab.id) : "New object",
      targetWorldId: null,
      hiddenUntilUnlockId: null,
    },
    logicRuleIds: [...(prefab?.logicRuleIds ?? [])],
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

export function createLogicTrigger(
  type: (typeof logicTriggerTypeOptions)[number],
): LogicTrigger {
  switch (type) {
    case "tap":
      return logicTriggerSchema.parse({ type, targetId: "target_object" });
    case "enter_world":
      return logicTriggerSchema.parse({ type });
    case "unlock_granted":
      return logicTriggerSchema.parse({
        type,
        unlockDefinitionId: "unlock_id",
      });
    case "item_used":
      return logicTriggerSchema.parse({
        type,
        targetId: "target_object",
        itemId: "item_id",
      });
    case "state_changed":
      return logicTriggerSchema.parse({
        type,
        stateKey: "state_key",
        equals: "value",
      });
    case "mini_game_completed":
      return logicTriggerSchema.parse({ type, miniGameId: "mini_game" });
    default:
      return logicTriggerSchema.parse({ type: "enter_world" });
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
        stateKey: "state_key",
        value: "value",
      });
    case "unlock_granted":
      return logicConditionSchema.parse({
        type,
        unlockDefinitionId: "unlock_id",
      });
    case "has_item":
      return logicConditionSchema.parse({ type, itemId: "item_id" });
    case "flag_enabled":
      return logicConditionSchema.parse({ type, flagKey: "flag_key" });
    case "child_scope_matches":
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
        stateKey: "state_key",
        value: "value",
      });
    case "toggle_state":
      return logicActionSchema.parse({
        type,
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
    case "set_flag":
      return logicActionSchema.parse({
        type,
        flagKey: "flag_key",
        value: true,
      });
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

export function createLogicRule(existingIds: string[]): LogicRule {
  return logicRuleSchema.parse({
    id: makeUniqueId("new_rule", existingIds),
    trigger: createLogicTrigger("tap"),
    conditions: [createLogicCondition("always")],
    actions: [createLogicAction("show_line")],
  });
}

export function createPrefabComponent(
  type: (typeof prefabComponentTypeOptions)[number],
): PrefabComponent {
  switch (type) {
    case "sprite":
      return prefabComponentSchema.parse({
        type,
        asset: { assetKey: "shape_asset", kind: "shape", color: "#A2D2FF" },
        width: 120,
        height: 120,
        text: null,
      });
    case "label":
      return prefabComponentSchema.parse({ type, text: "Label", tone: "soft" });
    case "interaction_hotspot":
      return prefabComponentSchema.parse({ type, label: "Tap" });
    case "state_toggle":
      return prefabComponentSchema.parse({
        type,
        stateKey: "state_key",
        onValue: "open",
        offValue: "closed",
      });
    case "navigation_link":
      return prefabComponentSchema.parse({
        type,
        targetWorldId: "target_world",
        label: "Go",
      });
    case "game_world_item_gate":
      return prefabComponentSchema.parse({
        type,
        requiredItemId: "item_id",
        lockedLine: "You need the item first.",
        successLine: "That worked.",
      });
    case "play_animation":
      return prefabComponentSchema.parse({
        type,
        animationKey: "animation_key",
      });
    case "rive_actor":
      return prefabComponentSchema.parse({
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
        type,
        points: [{ key: "point_a", x: 0, y: 0, label: "Point A" }],
      });
    case "draggable":
      return prefabComponentSchema.parse({
        type,
        axis: "both",
        snapToPath: false,
        pathObjectId: null,
      });
    case "audio_cue":
      return prefabComponentSchema.parse({
        type,
        cueKey: "audio_key",
        label: "Audio cue",
      });
    case "visibility_rule":
      return prefabComponentSchema.parse({
        type,
        mode: "show_when",
        conditions: [createLogicCondition("always")],
      });
    case "unlock_binding":
      return prefabComponentSchema.parse({
        type,
        unlockDefinitionId: "unlock_id",
        hiddenUntilUnlocked: true,
      });
    default:
      return prefabComponentSchema.parse({
        type: "label",
        text: "Label",
        tone: "soft",
      });
  }
}

export function createParameterDefinition(
  existingKeys: string[],
): ParameterDefinition {
  return parameterDefinitionSchema.parse({
    key: makeUniqueId("parameter", existingKeys),
    label: "New config field",
    valueType: "text",
    defaultValue: "",
    exposeToParents: true,
    ownerScopeType: "child",
  });
}

export function createScriptCondition(
  type: (typeof scriptConditionTypeOptions)[number],
): ScriptCondition {
  return { type };
}

export function createScriptBlock(
  type: (typeof scriptBlockTypeOptions)[number],
  existingIds: string[],
): ScriptBlock {
  const id = makeUniqueId(type, existingIds);
  switch (type) {
    case "literal_pool":
      return {
        type,
        id,
        lines: [
          { text: "Hi, bright star.", weight: 1 },
          { text: "Another cozy line.", weight: 1 },
        ],
        conditions: [createScriptCondition("always")],
      };
    case "template_line":
      return {
        type,
        id,
        template: "A new line with {{token}}.",
        conditions: [createScriptCondition("always")],
      };
    case "live_stat_block":
      return {
        type,
        id,
        parts: [
          { type: "text", text: "You earned " },
          { type: "live_value", key: "total_points_today" },
          { type: "text", text: " points." },
        ],
        conditions: [createScriptCondition("always")],
      };
    case "llm_block":
      return {
        type,
        id,
        promptHint: "Write one warm sentence.",
        maxSentences: 1,
        conditions: [createScriptCondition("always")],
      };
    default:
      return {
        type: "template_line",
        id,
        template: "A new line with {{token}}.",
        conditions: [createScriptCondition("always")],
      };
  }
}
