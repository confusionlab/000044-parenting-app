import { ownerScopeTypeSchema } from "@repo/domain";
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
  .union([
    z.string(),
    textParameterBindingSchema,
    enumParameterBindingSchema,
    z.null(),
  ])
  .default(null);

const bindableNumberSchema = z.union([
  z.number(),
  numberParameterBindingSchema,
]);

const bindableBooleanSchema = z.union([
  z.boolean(),
  toggleParameterBindingSchema,
]);

const bindableColorSchema = z
  .union([
    z.string(),
    textParameterBindingSchema,
    enumParameterBindingSchema,
    z.null(),
  ])
  .default(null);

const bindableAssetKeySchema = z.union([
  z.string(),
  imageParameterBindingSchema,
]);

const concreteAssetRefSchema = z.object({
  assetKey: z.string(),
  kind: z.enum(["shape", "image", "pattern"]).default("shape"),
  color: z.string().nullable().default(null),
});

export const assetRefSchema = z.object({
  assetKey: bindableAssetKeySchema,
  kind: z.enum(["shape", "image", "pattern"]).default("shape"),
  color: bindableColorSchema,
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

export const logicConditionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("always") }),
  z.object({
    type: z.literal("state_equals"),
    targetId: z.string().nullable().default(null),
    stateKey: z.string(),
    value: z.string(),
  }),
  z.object({
    type: z.literal("unlock_granted"),
    unlockDefinitionId: z.string(),
  }),
  z.object({
    type: z.literal("unlock_not_granted"),
    unlockDefinitionId: z.string(),
  }),
  z.object({ type: z.literal("has_item"), itemId: z.string() }),
  z.object({
    type: z.literal("scope_matches"),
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
    itemId: z.string().nullable().default(null),
  }),
  z.object({
    type: z.literal("state_changed"),
    targetId: z.string().nullable().default(null),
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
    targetId: z.string().nullable().default(null),
    stateKey: z.string(),
    value: z.string(),
  }),
  z.object({
    type: z.literal("toggle_state"),
    targetId: z.string().nullable().default(null),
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
    type: z.literal("launch_mini_game"),
    miniGameId: z.string(),
    label: z.string(),
    payload: z.record(z.string(), miniGamePayloadValueSchema).default({}),
  }),
]);

export const behaviorComponentSchema = z.object({
  type: z.literal("behavior"),
  id: z.string(),
  trigger: behaviorTriggerSchema,
  conditions: z.array(logicConditionSchema).default([{ type: "always" }]),
  actions: z.array(logicActionSchema),
});

const prefabComponentBaseSchema = z.object({
  id: z.string(),
});

const renderTransformComponentSchema = prefabComponentBaseSchema.extend({
  type: z.literal("render_transform"),
  scaleX: bindableNumberSchema.default(1),
  scaleY: bindableNumberSchema.default(1),
  rotationDeg: bindableNumberSchema.default(0),
});

const spriteComponentSchema = prefabComponentBaseSchema
  .extend({
    type: z.literal("sprite"),
    asset: assetRefSchema,
    width: bindableNumberSchema,
    height: bindableNumberSchema,
    text: bindableNullableTextSchema,
  })
  .superRefine((component, context) => {
    if (component.asset.kind !== "image") {
      return;
    }

    if (component.asset.color !== null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Image sprites cannot define a fallback color.",
        path: ["asset", "color"],
      });
    }

    if (component.text !== null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Image sprites cannot define overlay text.",
        path: ["text"],
      });
    }
  });

export const prefabComponentSchema = z.discriminatedUnion("type", [
  spriteComponentSchema,
  renderTransformComponentSchema,
  prefabComponentBaseSchema.extend({
    type: z.literal("label"),
    text: bindableTextSchema,
    tone: z
      .union([
        z.enum(["soft", "highlight", "warning"]).default("soft"),
        enumParameterBindingSchema,
      ])
      .default("soft"),
  }),
  prefabComponentBaseSchema.extend({
    type: z.literal("interaction_hotspot"),
    label: bindableTextSchema,
  }),
  prefabComponentBaseSchema.extend({
    type: z.literal("navigation_link"),
    targetWorldId: bindableTextSchema,
    label: bindableTextSchema,
  }),
  prefabComponentBaseSchema.extend({
    type: z.literal("rive_actor"),
    assetKey: bindableTextSchema,
    artboard: bindableNullableTextSchema,
    stateMachine: bindableNullableTextSchema,
    animation: bindableNullableTextSchema,
    fallbackColor: bindableColorSchema,
    label: bindableNullableTextSchema,
  }),
  prefabComponentBaseSchema.extend({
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
  prefabComponentBaseSchema.extend({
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
  prefabComponentBaseSchema.extend({
    type: z.literal("collision"),
    insetTop: bindableNumberSchema.default(0),
    insetRight: bindableNumberSchema.default(0),
    insetBottom: bindableNumberSchema.default(0),
    insetLeft: bindableNumberSchema.default(0),
    margin: bindableNumberSchema.default(0),
  }),
  prefabComponentBaseSchema.extend({
    type: z.literal("state_value"),
    stateKey: z.string(),
    value: z.string(),
  }),
  prefabComponentBaseSchema.extend({
    type: z.literal("visibility_rule"),
    mode: z
      .union([
        z.enum(["show_when", "hide_when"]).default("show_when"),
        enumParameterBindingSchema,
      ])
      .default("show_when"),
    conditions: z.array(logicConditionSchema).min(1),
  }),
  behaviorComponentSchema,
]);

export const placementComponentSchema = prefabComponentSchema;

export const scriptOccasionSchema = z.enum([
  "app_open",
  "character_tap",
  "prefab_interaction",
]);

export const mainCharacterScriptOccasionSchema = z.enum([
  "app_open",
  "character_tap",
]);

export const scriptConditionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("always") }),
  z.object({ type: z.literal("has_done_action_today") }),
  z.object({ type: z.literal("has_any_points_today") }),
  z.object({ type: z.literal("has_active_quests") }),
  z.object({
    type: z.literal("prefab_id_is"),
    prefabId: z.string().min(1),
  }),
  z.object({
    type: z.literal("world_id_is"),
    worldId: z.string().min(1),
  }),
  z.object({ type: z.literal("has_recent_unlock") }),
]);

const scriptConditionRouteSchema = z.object({
  id: z.string().min(1),
  condition: scriptConditionSchema,
  nextBeatId: z.string().min(1),
});

const scriptRandomRouteSchema = z.object({
  id: z.string().min(1),
  weight: z.number().positive().default(1),
  nextBeatId: z.string().min(1),
});

export const scriptBeatSchema = z.union([
  z.object({
    id: z.string().min(1),
    type: z.literal("line"),
    text: z.string(),
    nextBeatId: z.string().min(1).nullable().default(null),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal("ai_line"),
    prompt: z.string(),
    fallbackText: z.string().nullable().default(null),
    skipOnFailure: z.boolean().default(false),
    nextBeatId: z.string().min(1).nullable().default(null),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal("branch"),
    mode: z.literal("condition"),
    routes: z.array(scriptConditionRouteSchema).min(1),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal("branch"),
    mode: z.literal("random"),
    routes: z.array(scriptRandomRouteSchema).min(1),
  }),
]);

type ScriptGraphRefineContext = {
  addIssue: (issue: {
    code: "custom";
    message: string;
    path?: Array<string | number>;
  }) => void;
};

function refineScriptGraph(
  beats: readonly z.infer<typeof scriptBeatSchema>[],
  entryBeatIds: readonly string[],
  ctx: ScriptGraphRefineContext,
) {
  const beatIds = new Set<string>();
  const beatIdList = beats.map((beat) => beat.id);

  for (const [index, beat] of beats.entries()) {
    if (beatIds.has(beat.id)) {
      ctx.addIssue({
        code: "custom",
        message: `Duplicate beat id "${beat.id}".`,
        path: ["beats", index, "id"],
      });
    }
    beatIds.add(beat.id);

    if (
      beat.type === "ai_line" &&
      beat.fallbackText === null &&
      !beat.skipOnFailure
    ) {
      ctx.addIssue({
        code: "custom",
        message:
          "AI beats must provide fallbackText or set skipOnFailure to true.",
        path: ["beats", index],
      });
    }
  }

  const references: Array<{
    targetId: string;
    path: Array<string | number>;
  }> = [];

  for (const entryBeatId of entryBeatIds) {
    references.push({
      targetId: entryBeatId,
      path: ["entryBeatId"],
    });
  }

  for (const [index, beat] of beats.entries()) {
    if (beat.type === "line" || beat.type === "ai_line") {
      if (beat.nextBeatId) {
        references.push({
          targetId: beat.nextBeatId,
          path: ["beats", index, "nextBeatId"],
        });
      }
      continue;
    }

    for (const [routeIndex, route] of beat.routes.entries()) {
      references.push({
        targetId: route.nextBeatId,
        path: ["beats", index, "routes", routeIndex, "nextBeatId"],
      });
    }
  }

  for (const reference of references) {
    if (!beatIds.has(reference.targetId)) {
      ctx.addIssue({
        code: "custom",
        message: `Script references missing beat "${reference.targetId}".`,
        path: reference.path,
      });
    }
  }

  if (beatIds.size === 0) {
    return;
  }

  const edges = new Map<string, string[]>();
  for (const beat of beats) {
    const nextIds =
      beat.type === "line" || beat.type === "ai_line"
        ? beat.nextBeatId
          ? [beat.nextBeatId]
          : []
        : beat.routes.map((route) => route.nextBeatId);
    edges.set(beat.id, nextIds);
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();

  function visit(beatId: string, path: string[]) {
    if (visiting.has(beatId)) {
      ctx.addIssue({
        code: "custom",
        message: `Script graphs must be acyclic in v1. Cycle found through "${beatId}".`,
        path: ["beats", beatIdList.indexOf(beatId)],
      });
      return;
    }
    if (visited.has(beatId)) {
      return;
    }
    visiting.add(beatId);
    for (const nextBeatId of edges.get(beatId) ?? []) {
      if (!beatIds.has(nextBeatId)) {
        continue;
      }
      visit(nextBeatId, [...path, nextBeatId]);
    }
    visiting.delete(beatId);
    visited.add(beatId);
  }

  for (const entryBeatId of entryBeatIds) {
    if (!beatIds.has(entryBeatId)) {
      continue;
    }
    visit(entryBeatId, [entryBeatId]);
  }
}

export const prefabInteractionScriptSchema = z
  .object({
    entryBeatId: z.string().min(1),
    beats: z.array(scriptBeatSchema).min(1),
  })
  .superRefine((script, ctx) => {
    refineScriptGraph(script.beats, [script.entryBeatId], ctx);
  });

export const prefabDefinitionSchema = z.object({
  id: z.string(),
  name: z.string(),
  defaultWidth: z.number().positive(),
  defaultHeight: z.number().positive(),
  tags: z.array(z.string().trim().min(1)).default([]),
  components: z.array(prefabComponentSchema),
  parameters: z.array(parameterDefinitionSchema).default([]),
  interactionScript: prefabInteractionScriptSchema.nullable().default(null),
});

export const placementSchema = z.object({
  id: z.string(),
  prefabId: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number().positive().nullable().default(null),
  height: z.number().positive().nullable().default(null),
  parameterValues: z.record(z.string(), parameterValueSchema).default({}),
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

export const mainCharacterScriptDefinitionSchema = z
  .object({
    id: z.string(),
    entryByOccasion: z
      .object({
        app_open: z.string().min(1).optional(),
        character_tap: z.string().min(1).optional(),
      })
      .refine(
        (value) => Boolean(value.app_open || value.character_tap),
        "At least one main-character occasion entry is required.",
      ),
    beats: z.array(scriptBeatSchema).min(1),
  })
  .superRefine((script, ctx) => {
    const entryBeatIds = Object.values(script.entryByOccasion).filter(
      (entryBeatId): entryBeatId is string => typeof entryBeatId === "string",
    );
    refineScriptGraph(script.beats, entryBeatIds, ctx);
  });

export const characterMotionPresetSchema = z.enum([
  "bouncy",
  "floaty",
  "steady",
]);

export const characterSpeechBubbleToneSchema = z.enum([
  "sunny",
  "calm",
  "cozy",
]);

export const characterDefinitionSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().default(""),
  kind: z.literal("primary").default("primary"),
  visuals: z.object({
    worldAssetKey: z.string().nullable().default(null),
    portraitAssetKey: z.string().nullable().default(null),
    mapIconAssetKey: z.string().nullable().default(null),
    accentColor: z.string(),
    coreColor: z.string(),
    shadowColor: z.string().default("rgba(24, 49, 74, 0.16)"),
    nameplateColor: z.string().default("#FFF4CC"),
    scale: z.number().positive().default(1),
  }),
  motion: z.object({
    preset: characterMotionPresetSchema.default("bouncy"),
  }),
  ui: z.object({
    speechBubbleTone: characterSpeechBubbleToneSchema.default("sunny"),
  }),
  scriptVariables: z.record(z.string(), z.string()).default({}),
});

export const compiledWorldObjectSchema = z.object({
  id: z.string(),
  prefabId: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  components: z.array(prefabComponentSchema),
  parameterValues: z.record(z.string(), parameterValueSchema),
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
  entryMessageTag: z.string(),
});

export type AssetRef = z.infer<typeof assetRefSchema>;
export type AssetManifestEntry = z.infer<typeof assetManifestEntrySchema>;
export type ParameterValue = z.infer<typeof parameterValueSchema>;
export type ParameterBinding = z.infer<typeof parameterBindingSchema>;
export type ParameterOption = z.infer<typeof parameterOptionSchema>;
export type ParameterDefinition = z.infer<typeof parameterDefinitionSchema>;
export type PrefabDefinition = z.infer<typeof prefabDefinitionSchema>;
export type BehaviorTrigger = z.infer<typeof behaviorTriggerSchema>;
export type LogicCondition = z.infer<typeof logicConditionSchema>;
export type LogicAction = z.infer<typeof logicActionSchema>;
export type BehaviorComponent = z.infer<typeof behaviorComponentSchema>;
export type WorldDefinition = z.infer<typeof worldDefinitionSchema>;
export type MapDefinition = z.infer<typeof mapDefinitionSchema>;
export type ScriptOccasion = z.infer<typeof scriptOccasionSchema>;
export type MainCharacterScriptOccasion = z.infer<
  typeof mainCharacterScriptOccasionSchema
>;
export type ScriptCondition = z.infer<typeof scriptConditionSchema>;
export type ScriptBeat = z.infer<typeof scriptBeatSchema>;
export type PrefabInteractionScriptDefinition = z.infer<
  typeof prefabInteractionScriptSchema
>;
export type MainCharacterScriptDefinition = z.infer<
  typeof mainCharacterScriptDefinitionSchema
>;
export type CharacterDefinition = z.infer<typeof characterDefinitionSchema>;
export type CompiledWorldManifest = z.infer<typeof compiledWorldManifestSchema>;

type WorldObjectRenderTransform = {
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
};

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
  renderTransform: WorldObjectRenderTransform;
  components: ResolvedParameterValue<
    CompiledWorldManifest["objects"][number]["components"]
  >;
};

export type MaterializedWorldManifest = Omit<
  CompiledWorldManifest,
  "objects"
> & {
  objects: MaterializedWorldObject[];
};

type WorldObjectSource =
  | CompiledWorldManifest["objects"][number]
  | MaterializedWorldObject;

const defaultWorldObjectRenderTransform: WorldObjectRenderTransform = {
  scaleX: 1,
  scaleY: 1,
  rotationDeg: 0,
};

type WorldObjectBounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

function normalizeRenderScale(value: number | null | undefined) {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    Math.abs(value) > 0.0001
    ? value
    : 1;
}

function normalizeRotationDeg(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 0;
  }
  const wrapped = value % 360;
  if (wrapped <= -180) {
    return wrapped + 360;
  }
  if (wrapped > 180) {
    return wrapped - 360;
  }
  return wrapped;
}

function getRenderScaleMagnitude(value: number) {
  return Math.abs(value);
}

function normalizeWorldObjectRenderTransform(
  component: Partial<WorldObjectRenderTransform> | null | undefined,
): WorldObjectRenderTransform {
  return {
    scaleX: normalizeRenderScale(component?.scaleX),
    scaleY: normalizeRenderScale(component?.scaleY),
    rotationDeg: normalizeRotationDeg(component?.rotationDeg),
  };
}

function getRenderTransformComponent(
  components: MaterializedWorldObject["components"],
) {
  return components.find(
    (
      component,
    ): component is Extract<
      MaterializedWorldObject["components"][number],
      { type: "render_transform" }
    > => component.type === "render_transform",
  );
}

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

function ensureUniqueComponentIds(
  components: readonly PrefabDefinition["components"][number][],
  ownerLabel: string,
) {
  const seenIds = new Set<string>();

  for (const component of components) {
    if (seenIds.has(component.id)) {
      throw new Error(
        `${ownerLabel} defines duplicate component id "${component.id}".`,
      );
    }
    seenIds.add(component.id);
  }
}

export function mergePrefabComponents(
  baseComponents: readonly PrefabDefinition["components"][number][],
  overrideComponents: readonly PrefabDefinition["components"][number][],
): PrefabDefinition["components"] {
  ensureUniqueComponentIds(baseComponents, "Base component list");
  ensureUniqueComponentIds(overrideComponents, "Override component list");

  const baseById = new Map(
    baseComponents.map((component) => [component.id, component]),
  );
  const merged = [...baseComponents];

  for (const overrideComponent of overrideComponents) {
    const baseComponent = baseById.get(overrideComponent.id);
    if (!baseComponent) {
      merged.push(overrideComponent);
      continue;
    }

    if (baseComponent.type !== overrideComponent.type) {
      throw new Error(
        `Component override "${overrideComponent.id}" changes type from "${baseComponent.type}" to "${overrideComponent.type}".`,
      );
    }

    const componentIndex = merged.findIndex(
      (component) => component.id === overrideComponent.id,
    );
    merged[componentIndex] = overrideComponent;
  }

  return merged as PrefabDefinition["components"];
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
        key in defaults ? typeof defaults[key] === typeof value : false,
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
  object: WorldObjectSource,
  parameterOverrides: Record<string, ParameterValue> = {},
): MaterializedWorldObject {
  const parameterValues = applyParameterOverrides(
    object.parameterValues,
    parameterOverrides,
  );
  const components = resolveParameterBindings(
    object.components,
    parameterValues,
  ) as MaterializedWorldObject["components"];
  const previousRenderTransform =
    "renderTransform" in object
      ? normalizeWorldObjectRenderTransform(object.renderTransform)
      : defaultWorldObjectRenderTransform;
  const renderTransform =
    "renderTransform" in object
      ? normalizeWorldObjectRenderTransform({
          ...object.renderTransform,
          ...getRenderTransformComponent(components),
        })
      : normalizeWorldObjectRenderTransform(
          getRenderTransformComponent(components),
        );
  const baseWidth =
    object.width / getRenderScaleMagnitude(previousRenderTransform.scaleX);
  const baseHeight =
    object.height / getRenderScaleMagnitude(previousRenderTransform.scaleY);

  return {
    ...object,
    width: baseWidth * getRenderScaleMagnitude(renderTransform.scaleX),
    height: baseHeight * getRenderScaleMagnitude(renderTransform.scaleY),
    parameterValues,
    renderTransform,
    components,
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

function resolveWorldObject(object: WorldObjectSource) {
  return materializeCompiledWorldObject(object);
}

export function getWorldObjectRenderTransform(
  object: WorldObjectSource,
): WorldObjectRenderTransform {
  const resolvedObject = resolveWorldObject(object);
  return resolvedObject.renderTransform;
}

function rotateBoundsAroundObjectCenter(
  bounds: WorldObjectBounds,
  size: { width: number; height: number },
  rotationDeg: number,
) {
  if (Math.abs(rotationDeg) < 0.0001) {
    return bounds;
  }

  const radians = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const centerX = size.width / 2;
  const centerY = size.height / 2;
  const corners = [
    { x: bounds.left, y: bounds.top },
    { x: bounds.right, y: bounds.top },
    { x: bounds.right, y: bounds.bottom },
    { x: bounds.left, y: bounds.bottom },
  ].map((point) => {
    const offsetX = point.x - centerX;
    const offsetY = point.y - centerY;
    return {
      x: centerX + offsetX * cos - offsetY * sin,
      y: centerY + offsetX * sin + offsetY * cos,
    };
  });

  return {
    left: Math.min(...corners.map((point) => point.x)),
    top: Math.min(...corners.map((point) => point.y)),
    right: Math.max(...corners.map((point) => point.x)),
    bottom: Math.max(...corners.map((point) => point.y)),
  };
}

function offsetBounds(
  bounds: WorldObjectBounds,
  position: { x: number; y: number },
): WorldObjectBounds {
  return {
    left: position.x + bounds.left,
    top: position.y + bounds.top,
    right: position.x + bounds.right,
    bottom: position.y + bounds.bottom,
  };
}

export function getWorldObjectFootprintBoundsAtPosition(
  object: WorldObjectSource,
  position: { x: number; y: number },
) {
  const resolvedObject = resolveWorldObject(object);
  const localBounds = rotateBoundsAroundObjectCenter(
    {
      left: 0,
      top: 0,
      right: resolvedObject.width,
      bottom: resolvedObject.height,
    },
    {
      width: resolvedObject.width,
      height: resolvedObject.height,
    },
    resolvedObject.renderTransform.rotationDeg,
  );
  return offsetBounds(localBounds, position);
}

export function getWorldObjectBehaviorComponents(object: WorldObjectSource) {
  return resolveWorldObject(object).components.filter(
    (
      component,
    ): component is Extract<
      MaterializedWorldObject["components"][number],
      { type: "behavior" }
    > => component.type === "behavior",
  );
}

export function getWorldObjectLabel(object: WorldObjectSource): string {
  const resolvedObject = resolveWorldObject(object);
  const explicitLabel = resolvedObject.components.find(
    (component) => component.type === "label",
  );
  if (explicitLabel?.type === "label") {
    return explicitLabel.text;
  }

  const riveActor = resolvedObject.components.find(
    (component) => component.type === "rive_actor",
  );
  if (riveActor?.type === "rive_actor" && riveActor.label) {
    return riveActor.label;
  }

  return object.id;
}

export function getWorldObjectDraggableComponent(object: WorldObjectSource) {
  const draggable = resolveWorldObject(object).components.find(
    (component) => component.type === "draggable",
  );
  return draggable?.type === "draggable" ? draggable : null;
}

export function getWorldObjectMovementPathComponent(object: WorldObjectSource) {
  const movementPath = resolveWorldObject(object).components.find(
    (component) => component.type === "movement_path",
  );
  return movementPath?.type === "movement_path" ? movementPath : null;
}

export function getWorldObjectCollisionComponent(object: WorldObjectSource) {
  const collision = resolveWorldObject(object).components.find(
    (component) => component.type === "collision",
  );
  return collision?.type === "collision" ? collision : null;
}

export function getWorldObjectCollisionBounds(object: WorldObjectSource) {
  const resolvedObject = resolveWorldObject(object);
  const collision = getWorldObjectCollisionComponent(resolvedObject);
  if (!collision) {
    return null;
  }

  const position = {
    x: resolvedObject.x,
    y: resolvedObject.y,
  };

  return getWorldObjectCollisionBoundsAtPosition(resolvedObject, position);
}

export function getWorldObjectCollisionBoundsAtPosition(
  object: WorldObjectSource,
  position: { x: number; y: number },
) {
  const resolvedObject = resolveWorldObject(object);
  const collision = getWorldObjectCollisionComponent(resolvedObject);
  if (!collision) {
    return null;
  }
  const renderTransform = resolvedObject.renderTransform;
  const scaleX = getRenderScaleMagnitude(renderTransform.scaleX);
  const scaleY = getRenderScaleMagnitude(renderTransform.scaleY);
  const scaledInsetTop = collision.insetTop * scaleY;
  const scaledInsetRight = collision.insetRight * scaleX;
  const scaledInsetBottom = collision.insetBottom * scaleY;
  const scaledInsetLeft = collision.insetLeft * scaleX;
  const scaledMargin = collision.margin * Math.max(scaleX, scaleY);
  const localBounds = rotateBoundsAroundObjectCenter(
    {
      left: scaledInsetLeft - scaledMargin,
      top: scaledInsetTop - scaledMargin,
      right: resolvedObject.width - scaledInsetRight + scaledMargin,
      bottom: resolvedObject.height - scaledInsetBottom + scaledMargin,
    },
    {
      width: resolvedObject.width,
      height: resolvedObject.height,
    },
    renderTransform.rotationDeg,
  );

  return offsetBounds(localBounds, position);
}

export function buildAssetDeliveryUrl(
  assetBaseUrl: string,
  storageKey: string,
) {
  const normalizedAssetBaseUrl = assetBaseUrl
    .trim()
    .match(/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//)
    ? assetBaseUrl.trim()
    : `https://${assetBaseUrl.trim()}`;
  const base = normalizedAssetBaseUrl.endsWith("/")
    ? normalizedAssetBaseUrl
    : `${normalizedAssetBaseUrl}/`;
  return new URL(storageKey, base).toString();
}

export function getWorldObjectInitialStates(object: WorldObjectSource) {
  return Object.fromEntries(
    resolveWorldObject(object)
      .components.filter(
        (
          component,
        ): component is Extract<
          MaterializedWorldObject["components"][number],
          { type: "state_value" }
        > => component.type === "state_value",
      )
      .map((component) => [component.stateKey, component.value]),
  );
}

export function getWorldObjectNavigationLinkComponent(
  object: WorldObjectSource,
) {
  const navigationLink = resolveWorldObject(object).components.find(
    (component) => component.type === "navigation_link",
  );
  return navigationLink?.type === "navigation_link" ? navigationLink : null;
}

export function getWorldObjectVisibilityRules(object: WorldObjectSource) {
  return resolveWorldObject(object).components.filter(
    (
      component,
    ): component is Extract<
      MaterializedWorldObject["components"][number],
      { type: "visibility_rule" }
    > => component.type === "visibility_rule",
  );
}

export function worldObjectSupportsTapInteraction(
  object: WorldObjectSource,
): boolean {
  const resolvedObject = resolveWorldObject(object);
  return (
    resolvedObject.components.some(
      (component) =>
        component.type === "navigation_link" || component.type === "draggable",
    ) ||
    getWorldObjectBehaviorComponents(resolvedObject).some(
      (component) => component.trigger.type === "tap",
    )
  );
}

export function worldObjectSupportsItemUseInteraction(
  object: WorldObjectSource,
): boolean {
  return getWorldObjectBehaviorComponents(object).some(
    (component) => component.trigger.type === "item_used",
  );
}

export function getWorldObjectInteractionHint(
  object: WorldObjectSource,
): string | null {
  const resolvedObject = resolveWorldObject(object);
  const hotspot = resolvedObject.components.find(
    (component) => component.type === "interaction_hotspot",
  );
  const navigationLink = getWorldObjectNavigationLinkComponent(resolvedObject);
  const draggable = getWorldObjectDraggableComponent(resolvedObject);
  const hasTapBehavior = getWorldObjectBehaviorComponents(resolvedObject).some(
    (component) => component.trigger.type === "tap",
  );
  const hasItemUseBehavior =
    worldObjectSupportsItemUseInteraction(resolvedObject);

  if (
    hotspot?.type === "interaction_hotspot" &&
    (navigationLink !== null ||
      draggable !== null ||
      hasTapBehavior ||
      hasItemUseBehavior)
  ) {
    return draggable ? `${hotspot.label} or drag` : hotspot.label;
  }
  if (navigationLink) {
    return navigationLink.label;
  }
  if (draggable) {
    return "Drag";
  }
  if (worldObjectSupportsItemUseInteraction(resolvedObject)) {
    return "Use item";
  }

  return null;
}

export function getWorldObjectBadges(object: WorldObjectSource): string[] {
  const resolvedObject = resolveWorldObject(object);
  const badges = new Set<string>();

  for (const component of resolvedObject.components) {
    switch (component.type) {
      case "rive_actor":
        badges.add("Rive");
        break;
      case "movement_path":
        badges.add("Path");
        break;
      case "draggable":
        badges.add("Drag");
        break;
      case "collision":
        badges.add("Solid");
        break;
      case "visibility_rule":
        badges.add("Visible");
        break;
      case "navigation_link":
        badges.add("Link");
        break;
      default:
        break;
    }
  }

  for (const behavior of getWorldObjectBehaviorComponents(resolvedObject)) {
    for (const action of behavior.actions) {
      if (action.type === "play_audio") {
        badges.add("Audio");
      }
      if (action.type === "launch_mini_game") {
        badges.add("Mini");
      }
      if (action.type === "open_world") {
        badges.add("Link");
      }
    }
  }

  if (worldObjectSupportsItemUseInteraction(resolvedObject)) {
    badges.add("Item");
  }

  return [...badges];
}

export function worldObjectHasRenderableSurface(
  object: WorldObjectSource,
): boolean {
  const resolvedObject = resolveWorldObject(object);
  return (
    resolvedObject.components.some((component) => {
      switch (component.type) {
        case "sprite":
        case "label":
        case "rive_actor":
        case "interaction_hotspot":
        case "navigation_link":
        case "draggable":
          return true;
        default:
          return false;
      }
    }) || worldObjectSupportsItemUseInteraction(resolvedObject)
  );
}
