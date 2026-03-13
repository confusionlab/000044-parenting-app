import { ownerScopeTypeSchema } from "@repo/domain";
import { parse } from "jsonc-parser";
import { z } from "zod";

export const parameterValueTypeSchema = z.enum([
  "text",
  "number",
  "image",
  "enum",
  "toggle",
]);

export const parameterValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
]);

export const parameterOptionSchema = z.object({
  value: z.string(),
  label: z.string(),
});

export const parameterBindingSchema = z.object({
  kind: z.literal("parameter"),
  key: z.string(),
  valueType: parameterValueTypeSchema,
});

const textParameterBindingSchema = parameterBindingSchema.extend({
  valueType: z.literal("text"),
});

const numberParameterBindingSchema = parameterBindingSchema.extend({
  valueType: z.literal("number"),
});

const imageParameterBindingSchema = parameterBindingSchema.extend({
  valueType: z.literal("image"),
});

const enumParameterBindingSchema = parameterBindingSchema.extend({
  valueType: z.literal("enum"),
});

const toggleParameterBindingSchema = parameterBindingSchema.extend({
  valueType: z.literal("toggle"),
});

const bindableTextSchema = z.union([
  z.string(),
  z.union([textParameterBindingSchema, enumParameterBindingSchema]),
]);

const bindableNullableTextSchema = z
  .union([z.string(), textParameterBindingSchema, enumParameterBindingSchema, z.null()])
  .default(null);

const bindableNumberSchema = z.union([z.number(), numberParameterBindingSchema]);

const bindableBooleanSchema = z.union([
  z.boolean(),
  toggleParameterBindingSchema,
]);

const bindableColorSchema = z
  .union([z.string(), textParameterBindingSchema, enumParameterBindingSchema, z.null()])
  .default(null);

const bindableAssetPublicUrlSchema = z
  .union([z.string().url(), imageParameterBindingSchema, z.null()])
  .optional();

const concreteAssetRefSchema = z.object({
  assetKey: z.string(),
  kind: z.enum(["shape", "image", "pattern"]).default("shape"),
  color: z.string().nullable().default(null),
  publicUrl: z.string().url().nullable().optional(),
});

export const assetRefSchema = z.object({
  assetKey: z.string(),
  kind: z.enum(["shape", "image", "pattern"]).default("shape"),
  color: bindableColorSchema,
  publicUrl: bindableAssetPublicUrlSchema,
});

export const assetManifestEntrySchema = concreteAssetRefSchema.extend({
  storageKey: z.string().nullable().optional(),
  contentType: z.string().nullable().optional(),
  uploadedAt: z.string().datetime().optional(),
});

export const assetManifestSchema = z.array(assetManifestEntrySchema);

export const parameterDefinitionSchema = z
  .object({
    key: z.string(),
    label: z.string(),
    valueType: parameterValueTypeSchema,
    defaultValue: parameterValueSchema,
    options: z.array(parameterOptionSchema).default([]),
    exposeToParents: z.boolean().default(true),
    ownerScopeType: ownerScopeTypeSchema.default("child"),
  })
  .superRefine((value, context) => {
    const defaultType = typeof value.defaultValue;

    if (value.valueType === "number" && defaultType !== "number") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Number parameters require a numeric default value.",
        path: ["defaultValue"],
      });
    }

    if (value.valueType === "toggle" && defaultType !== "boolean") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Toggle parameters require a boolean default value.",
        path: ["defaultValue"],
      });
    }

    if (
      (value.valueType === "text" ||
        value.valueType === "image" ||
        value.valueType === "enum") &&
      defaultType !== "string"
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${value.valueType} parameters require a text default value.`,
        path: ["defaultValue"],
      });
    }

    if (value.valueType === "enum") {
      if (value.options.length === 0) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enum parameters require at least one option.",
          path: ["options"],
        });
      }

      if (
        typeof value.defaultValue === "string" &&
        !value.options.some((option) => option.value === value.defaultValue)
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enum default value must match one of the authored options.",
          path: ["defaultValue"],
        });
      }
    } else if (value.options.length > 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Only enum parameters can define options.",
        path: ["options"],
      });
    }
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
    width: bindableNumberSchema,
    height: bindableNumberSchema,
    text: bindableNullableTextSchema,
  }),
  z.object({
    type: z.literal("label"),
    text: bindableTextSchema,
    tone: z
      .union([
        z.enum(["soft", "highlight", "warning"]).default("soft"),
        enumParameterBindingSchema,
      ])
      .default("soft"),
  }),
  z.object({
    type: z.literal("interaction_hotspot"),
    label: bindableTextSchema,
  }),
  z.object({
    type: z.literal("state_toggle"),
    stateKey: bindableTextSchema,
    onValue: bindableTextSchema.default("open"),
    offValue: bindableTextSchema.default("closed"),
  }),
  z.object({
    type: z.literal("navigation_link"),
    targetWorldId: bindableTextSchema,
    label: bindableTextSchema,
  }),
  z.object({
    type: z.literal("game_world_item_gate"),
    requiredItemId: bindableTextSchema,
    lockedLine: bindableTextSchema,
    successLine: bindableNullableTextSchema,
  }),
  z.object({
    type: z.literal("play_animation"),
    animationKey: bindableTextSchema,
  }),
  z.object({
    type: z.literal("rive_actor"),
    assetKey: bindableTextSchema,
    artboard: bindableNullableTextSchema,
    stateMachine: bindableNullableTextSchema,
    animation: bindableNullableTextSchema,
    fallbackColor: bindableColorSchema,
    label: bindableNullableTextSchema,
  }),
  z.object({
    type: z.literal("movement_path"),
    points: z
      .array(
        movementPathPointSchema.extend({
          x: bindableNumberSchema,
          y: bindableNumberSchema,
          label: bindableNullableTextSchema,
        }),
      )
      .min(1),
  }),
  z.object({
    type: z.literal("draggable"),
    axis: z
      .union([
        z.enum(["both", "x", "y"]).default("both"),
        enumParameterBindingSchema,
      ])
      .default("both"),
    snapToPath: bindableBooleanSchema.default(false),
    pathObjectId: bindableNullableTextSchema,
  }),
  z.object({
    type: z.literal("audio_cue"),
    cueKey: bindableTextSchema,
    label: bindableTextSchema,
  }),
  z.object({
    type: z.literal("visibility_rule"),
    mode: z
      .union([
        z.enum(["show_when", "hide_when"]).default("show_when"),
        enumParameterBindingSchema,
      ])
      .default("show_when"),
    conditions: z.array(logicConditionSchema).min(1),
  }),
  z.object({
    type: z.literal("unlock_binding"),
    unlockDefinitionId: bindableTextSchema,
    hiddenUntilUnlocked: bindableBooleanSchema.default(true),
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
    .record(z.string(), parameterValueSchema)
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
  parameterValues: z.record(z.string(), parameterValueSchema),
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
export type ParameterValue = z.infer<typeof parameterValueSchema>;
export type ParameterBinding = z.infer<typeof parameterBindingSchema>;
export type ParameterOption = z.infer<typeof parameterOptionSchema>;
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

export type ResolvedParameterValue<T> = T extends {
  kind: "parameter";
  valueType: "number";
}
  ? number
  : T extends {
        kind: "parameter";
        valueType: "toggle";
      }
    ? boolean
    : T extends { kind: "parameter" }
      ? string
      : T extends Array<infer Item>
        ? Array<ResolvedParameterValue<Item>>
        : T extends object
          ? { [Key in keyof T]: ResolvedParameterValue<T[Key]> }
          : T;

export type MaterializedWorldObject = Omit<
  CompiledWorldManifest["objects"][number],
  "components"
> & {
  components: ResolvedParameterValue<
    CompiledWorldManifest["objects"][number]["components"]
  >;
};

export type MaterializedWorldManifest = Omit<CompiledWorldManifest, "objects"> & {
  objects: MaterializedWorldObject[];
};

export function isParameterBinding(value: unknown): value is ParameterBinding {
  return (
    typeof value === "object" &&
    value !== null &&
    "kind" in value &&
    "key" in value &&
    "valueType" in value &&
    (value as { kind?: unknown }).kind === "parameter"
  );
}

export function buildParameterDefaults(
  parameters: readonly ParameterDefinition[],
): Record<string, ParameterValue> {
  return Object.fromEntries(
    parameters.map((parameter) => [parameter.key, parameter.defaultValue]),
  );
}

function parameterValueMatchesBindingType(
  value: ParameterValue | undefined,
  valueType: ParameterBinding["valueType"],
) {
  if (valueType === "number") {
    return typeof value === "number";
  }
  if (valueType === "toggle") {
    return typeof value === "boolean";
  }
  return typeof value === "string";
}

function fallbackParameterValue(
  valueType: ParameterBinding["valueType"],
): ParameterValue {
  switch (valueType) {
    case "number":
      return 0;
    case "toggle":
      return false;
    default:
      return "";
  }
}

export function applyParameterOverrides(
  defaults: Record<string, ParameterValue>,
  overrides: Record<string, ParameterValue>,
) {
  return {
    ...defaults,
    ...Object.fromEntries(
      Object.entries(overrides).filter(([key, value]) =>
        key in defaults
          ? typeof defaults[key] === typeof value
          : false,
      ),
    ),
  };
}

export function resolveParameterBindings<T>(
  value: T,
  parameterValues: Record<string, ParameterValue>,
): ResolvedParameterValue<T> {
  if (isParameterBinding(value)) {
    const resolvedValue = parameterValues[value.key];
    return (
      parameterValueMatchesBindingType(resolvedValue, value.valueType)
        ? resolvedValue
        : fallbackParameterValue(value.valueType)
    ) as ResolvedParameterValue<T>;
  }

  if (Array.isArray(value)) {
    return value.map((item) =>
      resolveParameterBindings(item, parameterValues),
    ) as ResolvedParameterValue<T>;
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        resolveParameterBindings(item, parameterValues),
      ]),
    ) as ResolvedParameterValue<T>;
  }

  return value as ResolvedParameterValue<T>;
}

export function materializeCompiledWorldObject(
  object:
    | CompiledWorldManifest["objects"][number]
    | MaterializedWorldObject,
  parameterOverrides: Record<string, ParameterValue> = {},
): MaterializedWorldObject {
  const parameterValues = applyParameterOverrides(
    object.parameterValues,
    parameterOverrides,
  );

  return {
    ...object,
    parameterValues,
    components: resolveParameterBindings(
      object.components,
      parameterValues,
    ) as MaterializedWorldObject["components"],
  };
}

export function materializeCompiledWorldManifest(
  manifest: CompiledWorldManifest | MaterializedWorldManifest,
  parameterOverrides: Record<string, ParameterValue> = {},
): MaterializedWorldManifest {
  return {
    ...manifest,
    objects: manifest.objects.map((object) =>
      materializeCompiledWorldObject(object, parameterOverrides),
    ),
  };
}

export function parseJsoncDocument<T>(source: string, schema: z.ZodType<T>): T {
  const parsed = parse(source);
  return schema.parse(parsed);
}
