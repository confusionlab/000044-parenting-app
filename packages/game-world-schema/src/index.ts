import { ownerScopeTypeSchema } from "@repo/domain";
import { parse } from "jsonc-parser";
import { z } from "zod";

export const assetRefSchema = z.object({
  assetKey: z.string(),
  kind: z.enum(["shape", "image", "pattern"]).default("shape"),
  color: z.string().nullable().default(null),
  publicUrl: z.string().url().nullable().optional(),
});

export const assetManifestEntrySchema = assetRefSchema.extend({
  storageKey: z.string().nullable().optional(),
  contentType: z.string().nullable().optional(),
  uploadedAt: z.string().datetime().optional(),
});

export const assetManifestSchema = z.array(assetManifestEntrySchema);

export const parameterDefinitionSchema = z.object({
  key: z.string(),
  label: z.string(),
  valueType: z.enum(["text", "theme", "image", "toggle"]),
  defaultValue: z.union([z.string(), z.boolean()]),
  exposeToParents: z.boolean().default(true),
  ownerScopeType: ownerScopeTypeSchema.default("child"),
});

export const logicTriggerSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("tap"), targetId: z.string() }),
  z.object({ type: z.literal("enter_world") }),
  z.object({
    type: z.literal("unlock_granted"),
    unlockDefinitionId: z.string(),
  }),
  z.object({
    type: z.literal("item_used"),
    targetId: z.string(),
    itemId: z.string(),
  }),
  z.object({
    type: z.literal("state_changed"),
    stateKey: z.string(),
    equals: z.string(),
  }),
  z.object({ type: z.literal("mini_game_completed"), miniGameId: z.string() }),
]);

export const logicConditionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("always") }),
  z.object({
    type: z.literal("state_equals"),
    stateKey: z.string(),
    value: z.string(),
  }),
  z.object({
    type: z.literal("unlock_granted"),
    unlockDefinitionId: z.string(),
  }),
  z.object({ type: z.literal("has_item"), itemId: z.string() }),
  z.object({ type: z.literal("flag_enabled"), flagKey: z.string() }),
  z.object({
    type: z.literal("child_scope_matches"),
    scopeType: ownerScopeTypeSchema,
  }),
]);

export const behaviorTriggerSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("tap") }),
  z.object({ type: z.literal("enter_world") }),
  z.object({
    type: z.literal("unlock_granted"),
    unlockDefinitionId: z.string(),
  }),
  z.object({
    type: z.literal("item_used"),
    itemId: z.string(),
  }),
  z.object({
    type: z.literal("state_changed"),
    stateKey: z.string(),
    equals: z.string(),
  }),
  z.object({ type: z.literal("mini_game_completed"), miniGameId: z.string() }),
]);

const movementPathPointSchema = z.object({
  key: z.string(),
  x: z.number(),
  y: z.number(),
  label: z.string().nullable().default(null),
});

export const miniGamePayloadValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
]);

export const logicActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("set_state"),
    stateKey: z.string(),
    value: z.string(),
  }),
  z.object({
    type: z.literal("toggle_state"),
    stateKey: z.string(),
    onValue: z.string(),
    offValue: z.string(),
  }),
  z.object({ type: z.literal("reveal_object"), targetId: z.string() }),
  z.object({ type: z.literal("hide_object"), targetId: z.string() }),
  z
    .object({
      type: z.literal("move_object"),
      targetId: z.string(),
      x: z.number().nullable().default(null),
      y: z.number().nullable().default(null),
      pointKey: z.string().nullable().default(null),
    })
    .refine(
      (value) =>
        value.pointKey !== null || (value.x !== null && value.y !== null),
      "move_object requires pointKey or x/y coordinates.",
    ),
  z.object({ type: z.literal("open_world"), targetWorldId: z.string() }),
  z.object({
    type: z.literal("grant_item"),
    itemId: z.string(),
    label: z.string(),
  }),
  z.object({ type: z.literal("consume_item"), itemId: z.string() }),
  z.object({ type: z.literal("show_line"), text: z.string() }),
  z.object({ type: z.literal("play_animation"), animationKey: z.string() }),
  z.object({ type: z.literal("play_audio"), cueKey: z.string() }),
  z.object({
    type: z.literal("set_flag"),
    flagKey: z.string(),
    value: z.boolean(),
  }),
  z.object({
    type: z.literal("launch_mini_game"),
    miniGameId: z.string(),
    label: z.string(),
    payload: z.record(z.string(), miniGamePayloadValueSchema).default({}),
  }),
]);

export const logicRuleSchema = z.object({
  id: z.string(),
  trigger: logicTriggerSchema,
  conditions: z.array(logicConditionSchema).default([{ type: "always" }]),
  actions: z.array(logicActionSchema),
});

export const behaviorComponentSchema = z.object({
  type: z.literal("behavior"),
  id: z.string(),
  trigger: behaviorTriggerSchema,
  conditions: z.array(logicConditionSchema).default([{ type: "always" }]),
  actions: z.array(logicActionSchema),
});

export const prefabComponentSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("sprite"),
    asset: assetRefSchema,
    width: z.number().positive(),
    height: z.number().positive(),
    text: z.string().nullable().default(null),
  }),
  z.object({
    type: z.literal("label"),
    text: z.string(),
    tone: z.enum(["soft", "highlight", "warning"]).default("soft"),
  }),
  z.object({
    type: z.literal("interaction_hotspot"),
    label: z.string(),
  }),
  z.object({
    type: z.literal("state_toggle"),
    stateKey: z.string(),
    onValue: z.string().default("open"),
    offValue: z.string().default("closed"),
  }),
  z.object({
    type: z.literal("navigation_link"),
    targetWorldId: z.string(),
    label: z.string(),
  }),
  z.object({
    type: z.literal("game_world_item_gate"),
    requiredItemId: z.string(),
    lockedLine: z.string(),
    successLine: z.string().nullable().default(null),
  }),
  z.object({
    type: z.literal("play_animation"),
    animationKey: z.string(),
  }),
  z.object({
    type: z.literal("rive_actor"),
    assetKey: z.string(),
    artboard: z.string().nullable().default(null),
    stateMachine: z.string().nullable().default(null),
    animation: z.string().nullable().default(null),
    fallbackColor: z.string().nullable().default(null),
    label: z.string().nullable().default(null),
  }),
  z.object({
    type: z.literal("movement_path"),
    points: z.array(movementPathPointSchema).min(1),
  }),
  z.object({
    type: z.literal("draggable"),
    axis: z.enum(["both", "x", "y"]).default("both"),
    snapToPath: z.boolean().default(false),
    pathObjectId: z.string().nullable().default(null),
  }),
  z.object({
    type: z.literal("audio_cue"),
    cueKey: z.string(),
    label: z.string(),
  }),
  z.object({
    type: z.literal("visibility_rule"),
    mode: z.enum(["show_when", "hide_when"]).default("show_when"),
    conditions: z.array(logicConditionSchema).min(1),
  }),
  z.object({
    type: z.literal("unlock_binding"),
    unlockDefinitionId: z.string(),
    hiddenUntilUnlocked: z.boolean().default(true),
  }),
  behaviorComponentSchema,
]);

export const placementComponentSchema = z.discriminatedUnion("type", [
  behaviorComponentSchema,
]);

export const prefabDefinitionSchema = z.object({
  id: z.string(),
  name: z.string(),
  defaultWidth: z.number().positive(),
  defaultHeight: z.number().positive(),
  components: z.array(prefabComponentSchema),
  parameters: z.array(parameterDefinitionSchema).default([]),
  defaultStates: z.record(z.string(), z.string()).default({}),
});

export const placementSchema = z.object({
  id: z.string(),
  prefabId: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number().positive().nullable().default(null),
  height: z.number().positive().nullable().default(null),
  parameterValues: z
    .record(z.string(), z.union([z.string(), z.boolean()]))
    .default({}),
  overrides: z.object({
    label: z.string().nullable().default(null),
    targetWorldId: z.string().nullable().default(null),
    hiddenUntilUnlockId: z.string().nullable().default(null),
  }),
  components: z.array(placementComponentSchema).default([]),
});

export const worldNavigationSchema = z.object({
  id: z.string(),
  label: z.string(),
  targetWorldId: z.string(),
  x: z.number(),
  y: z.number(),
});

export const worldDefinitionSchema = z.object({
  id: z.string(),
  mapId: z.string(),
  name: z.string(),
  scopeType: ownerScopeTypeSchema,
  width: z.number().positive(),
  height: z.number().positive(),
  background: z.object({
    skyColor: z.string(),
    groundColor: z.string(),
    accentColor: z.string(),
  }),
  placements: z.array(placementSchema),
  navigation: z.array(worldNavigationSchema).default([]),
  entryMessageTag: z.string().default("daily_open"),
});

export const mapNodeSchema = z.object({
  id: z.string(),
  worldId: z.string(),
  label: z.string(),
  x: z.number(),
  y: z.number(),
  scopeType: ownerScopeTypeSchema,
});

export const mapDefinitionSchema = z.object({
  id: z.string(),
  name: z.string(),
  initialWorldByScope: z.object({
    child: z.string(),
    family_shared: z.string(),
  }),
  nodes: z.array(mapNodeSchema),
});

export const scriptConditionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("always") }),
  z.object({ type: z.literal("has_recent_unlock") }),
  z.object({ type: z.literal("has_parent_note") }),
  z.object({ type: z.literal("repeat_open") }),
]);

export const liveValueKeySchema = z.enum([
  "child_name",
  "active_quest_count",
  "total_points_today",
  "points_breakdown_today",
  "featured_point_amount_today",
  "featured_point_type_name_today",
]);

export const scriptInlinePartSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("text"),
    text: z.string(),
  }),
  z.object({
    type: z.literal("live_value"),
    key: liveValueKeySchema,
  }),
]);

export const scriptBlockSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("literal_pool"),
    id: z.string(),
    lines: z.array(
      z.object({
        text: z.string(),
        weight: z.number().positive().default(1),
      }),
    ),
    conditions: z.array(scriptConditionSchema).default([{ type: "always" }]),
  }),
  z.object({
    type: z.literal("template_line"),
    id: z.string(),
    template: z.string(),
    conditions: z.array(scriptConditionSchema).default([{ type: "always" }]),
  }),
  z.object({
    type: z.literal("live_stat_block"),
    id: z.string(),
    parts: z.array(scriptInlinePartSchema).min(1),
    conditions: z.array(scriptConditionSchema).default([{ type: "always" }]),
  }),
  z.object({
    type: z.literal("llm_block"),
    id: z.string(),
    promptHint: z.string(),
    maxSentences: z.number().int().positive().default(2),
    conditions: z.array(scriptConditionSchema).default([{ type: "always" }]),
  }),
]);

export const scriptPackDefinitionSchema = z.object({
  id: z.string(),
  characterId: z.string(),
  blocksByOccasion: z.record(z.string(), z.array(scriptBlockSchema)),
});

export const compiledWorldObjectSchema = z.object({
  id: z.string(),
  prefabId: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  components: z.array(prefabComponentSchema),
  states: z.record(z.string(), z.string()).default({}),
  parameterValues: z.record(z.string(), z.union([z.string(), z.boolean()])),
  hiddenUntilUnlockId: z.string().nullable().default(null),
});

export const compiledWorldManifestSchema = z.object({
  id: z.string(),
  mapId: z.string(),
  name: z.string(),
  contentRevision: z.string(),
  scopeType: ownerScopeTypeSchema,
  width: z.number(),
  height: z.number(),
  background: worldDefinitionSchema.shape.background,
  objects: z.array(compiledWorldObjectSchema),
  navigation: z.array(worldNavigationSchema),
  logicRules: z.array(logicRuleSchema),
  entryMessageTag: z.string(),
});

export type AssetRef = z.infer<typeof assetRefSchema>;
export type AssetManifestEntry = z.infer<typeof assetManifestEntrySchema>;
export type ParameterDefinition = z.infer<typeof parameterDefinitionSchema>;
export type PrefabDefinition = z.infer<typeof prefabDefinitionSchema>;
export type LogicTrigger = z.infer<typeof logicTriggerSchema>;
export type BehaviorTrigger = z.infer<typeof behaviorTriggerSchema>;
export type LogicCondition = z.infer<typeof logicConditionSchema>;
export type LogicRule = z.infer<typeof logicRuleSchema>;
export type LogicAction = z.infer<typeof logicActionSchema>;
export type BehaviorComponent = z.infer<typeof behaviorComponentSchema>;
export type WorldDefinition = z.infer<typeof worldDefinitionSchema>;
export type MapDefinition = z.infer<typeof mapDefinitionSchema>;
export type ScriptPackDefinition = z.infer<typeof scriptPackDefinitionSchema>;
export type CompiledWorldManifest = z.infer<typeof compiledWorldManifestSchema>;

export function parseJsoncDocument<T>(source: string, schema: z.ZodType<T>): T {
  const parsed = parse(source);
  return schema.parse(parsed);
}
