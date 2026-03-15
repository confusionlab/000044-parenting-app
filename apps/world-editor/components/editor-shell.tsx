"use client";

import { parse } from "jsonc-parser";
import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
  type CSSProperties,
  type ReactNode,
} from "react";

import {
  applyParameterOverrides,
  buildAssetDeliveryUrl,
  buildParameterDefaults,
  getWorldObjectFootprintBoundsAtPosition,
  getWorldObjectInteractionHint,
  getWorldObjectLabel,
  getWorldObjectNavigationLinkComponent,
  getWorldObjectRenderTransform,
  mergePrefabComponents,
  isParameterBinding,
  materializeCompiledWorldObject,
  resolveParameterBindings,
  worldObjectHasRenderableSurface,
  type AssetManifestEntry,
  type AssetRef,
  type BehaviorTrigger,
  type CharacterDefinition,
  type CompiledWorldManifest,
  type LogicAction,
  type LogicCondition,
  type MapDefinition,
  type ParameterBinding,
  type ParameterValue,
  type PrefabDefinition,
  type MainCharacterScriptDefinition,
  type ScriptBeat,
  type ScriptCondition,
  type WorldDefinition,
} from "@repo/game-world-schema";
import {
  closeMiniGame,
  createInitialWorldState,
  getLatestAnimationEffect,
  getLatestAudioEffect,
  getLatestLineEffect,
  getLatestNavigationEffect,
  getObjectRuntimePosition,
  getVisibleObjects,
  runEnterWorldInteraction,
  runItemUseInteraction,
  runMiniGameCompletedInteraction,
  runTapInteraction,
  runUnlockGrantedInteraction,
  worldRuntimeStateMatchesManifest,
  type WorldRuntimeState,
} from "@repo/game-world-runtime";
import { Badge, Button } from "@repo/ui-web";

import {
  createLogicAction,
  createBehaviorComponent,
  createBehaviorTrigger,
  createLogicCondition,
  createMapNode,
  createPrefabDefinition,
  createPrefabComponent,
  createRenderTransformComponent,
  createUnlockDefinition,
  createScriptCondition,
  createScriptBeat,
  createParameterDefinition,
  createWorldPlacement,
  characterMotionPresetOptions,
  characterSpeechBubbleToneOptions,
  formatTitle,
  logicActionTypeOptions,
  logicConditionTypeOptions,
  logicTriggerTypeOptions,
  makeUniqueId,
  parseEditorDocument,
  prefabComponentTypeOptions,
  scopeTypeOptions,
  scriptBeatTypeOptions,
  scriptConditionTypeOptions,
  scriptOccasionOptions,
  serializeEditorDocument,
  unlockStatusOptions,
  type EditorDocument,
  type EditorDocumentByKind,
  type PrefabComponent,
  type ParameterDefinition,
  type WorldPlacement,
} from "../lib/editor-document";
import type {
  AssetSyncResponse,
  CompiledContentBundle,
  ContentIndexResponse,
  EditorFileEntry,
  EditorFileKind,
  EditorFilePayload,
  ManagedAssetCatalogEntry,
  UnlockCatalogDocument,
} from "../lib/editor-types";

const FILE_KIND_ORDER: EditorFileKind[] = [
  "world",
  "unlock",
  "map",
  "character",
  "prefab",
  "script",
];

type BehaviorComponent = Extract<PrefabComponent, { type: "behavior" }>;
type CollisionPrefabComponent = Extract<PrefabComponent, { type: "collision" }>;
type CollisionPreviewEdge = "top" | "right" | "bottom" | "left";
type AuthoredScriptGraph = Pick<
  MainCharacterScriptDefinition,
  "entryBeatId" | "beats"
>;

type SelectionKey = string;
type ScriptBeatType = (typeof scriptBeatTypeOptions)[number];

const SCRIPT_BEAT_TYPE_META: Record<
  ScriptBeatType,
  {
    label: string;
    description: string;
  }
> = {
  line: {
    label: "Line",
    description: "One authored line with variables.",
  },
  ai_line: {
    label: "AI line",
    description: "Generate one line on demand from a prompt recipe.",
  },
  branch_condition: {
    label: "Condition branch",
    description: "Choose exactly one next beat from authored conditions.",
  },
  branch_random: {
    label: "Random branch",
    description: "Choose exactly one next beat by weight.",
  },
};

const EDITOR_CHROME_UTILITY_BUTTON_STYLE: CSSProperties = {
  background: "#171d24",
  color: "#f3f6f9",
  border: "1px solid #394351",
  boxShadow: "none",
};

const EDITOR_CHROME_ACTIVE_BUTTON_STYLE: CSSProperties = {
  background: "#f3f6f9",
  color: "#0c1117",
  border: "1px solid #f3f6f9",
  boxShadow: "none",
};

const EDITOR_SPLITTER_SIZE = 10;
const MIN_INSPECTOR_WIDTH = 280;
const MAX_INSPECTOR_WIDTH = 560;
const MIN_STAGE_RATIO = 0.35;
const MAX_STAGE_RATIO = 0.8;
const SCRIPT_GRAPH_NODE_WIDTH = 292;
const SCRIPT_GRAPH_COLUMN_GAP = 52;
const SCRIPT_GRAPH_ROW_GAP = 44;
const SCRIPT_GRAPH_CANVAS_PADDING = 24;

const stringParameterTypes = ["text", "enum"] as const;
const numberParameterTypes = ["number"] as const;
const toggleParameterTypes = ["toggle"] as const;
type ParameterValueType = ParameterDefinition["valueType"];

function convertScriptBeatType(
  beat: ScriptBeat,
  nextType: ScriptBeatType,
): ScriptBeat {
  const currentType =
    beat.type === "branch" ? `branch_${beat.mode}` : beat.type;
  if (currentType === nextType) {
    return beat;
  }

  const nextBeat = createScriptBeat(nextType, []);
  return {
    ...nextBeat,
    id: beat.id,
  };
}

function cn(...tokens: Array<string | false | null | undefined>) {
  return tokens.filter(Boolean).join(" ");
}

async function fetchJson<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error ?? "Request failed.");
  }
  return payload;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function getCompatibleParameters(
  parameters: ParameterDefinition[],
  allowedTypes: readonly ParameterValueType[],
) {
  return parameters.filter((parameter) =>
    allowedTypes.includes(parameter.valueType),
  );
}

function createParameterBinding(
  parameter: ParameterDefinition,
): ParameterBinding {
  return {
    kind: "parameter",
    key: parameter.key,
    valueType: parameter.valueType,
  };
}

function getParameterDefinition(
  parameters: ParameterDefinition[],
  key: string,
) {
  return parameters.find((parameter) => parameter.key === key) ?? null;
}

function getResolvedPrefabParameterValues(
  prefab: PrefabDefinition | null,
  overrides: Record<string, ParameterValue> = {},
) {
  return applyParameterOverrides(
    buildParameterDefaults(prefab?.parameters ?? []),
    overrides,
  );
}

function getResolvedPrefabComponents(
  prefab: PrefabDefinition | null,
  parameterOverrides: Record<string, ParameterValue> = {},
) {
  if (!prefab) {
    return [];
  }
  return resolveParameterBindings(
    prefab.components,
    getResolvedPrefabParameterValues(prefab, parameterOverrides),
  );
}

function getResolvedPlacementObject(
  placement: WorldPlacement,
  prefab: PrefabDefinition | null,
) {
  return materializeCompiledWorldObject({
    id: placement.id,
    prefabId: placement.prefabId,
    x: placement.x,
    y: placement.y,
    width: placement.width ?? prefab?.defaultWidth ?? 120,
    height: placement.height ?? prefab?.defaultHeight ?? 120,
    components: mergePrefabComponents(
      prefab?.components ?? [],
      placement.components,
    ),
    parameterValues: getResolvedPrefabParameterValues(
      prefab,
      placement.parameterValues,
    ),
  });
}

const instanceRenderTransformComponentId = "instance_transform";

type RenderTransformValues = {
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
};

function normalizeRenderScaleValue(value: number | null | undefined) {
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

function clampEditorRenderScale(value: number, fallback: number) {
  if (!Number.isFinite(value)) {
    return normalizeRenderScaleValue(fallback);
  }
  const sign =
    value === 0
      ? Math.sign(fallback) || 1
      : Math.sign(value) || Math.sign(fallback) || 1;
  return sign * clamp(Math.abs(value === 0 ? fallback : value), 0.1, 4);
}

function normalizeRenderTransformValues(
  component: Partial<RenderTransformValues> | null | undefined,
): RenderTransformValues {
  return {
    scaleX: normalizeRenderScaleValue(component?.scaleX),
    scaleY: normalizeRenderScaleValue(component?.scaleY),
    rotationDeg: normalizeRotationDeg(component?.rotationDeg),
  };
}

function renderTransformEquals(
  left: RenderTransformValues,
  right: RenderTransformValues,
) {
  return (
    Math.abs(left.scaleX - right.scaleX) < 0.0001 &&
    Math.abs(left.scaleY - right.scaleY) < 0.0001 &&
    Math.abs(left.rotationDeg - right.rotationDeg) < 0.0001
  );
}

function getRenderTransformComponent(components: readonly PrefabComponent[]) {
  return components.find(
    (
      component,
    ): component is Extract<PrefabComponent, { type: "render_transform" }> =>
      component.type === "render_transform",
  );
}

function getResolvedPrefabRenderTransform(
  prefab: PrefabDefinition | null,
  parameterOverrides: Record<string, ParameterValue> = {},
) {
  const component = getResolvedPrefabComponents(
    prefab,
    parameterOverrides,
  ).find((item) => item.type === "render_transform");
  return normalizeRenderTransformValues(component);
}

function upsertPlacementRenderTransform(
  placement: WorldPlacement,
  prefab: PrefabDefinition | null,
  nextTransform: RenderTransformValues,
) {
  const normalizedNext = normalizeRenderTransformValues(nextTransform);
  const overrideComponent = getRenderTransformComponent(placement.components);
  const baseComponent = getRenderTransformComponent(prefab?.components ?? []);
  const inheritedTransform = getResolvedPrefabRenderTransform(
    prefab,
    placement.parameterValues,
  );

  if (renderTransformEquals(normalizedNext, inheritedTransform)) {
    return overrideComponent
      ? removePlacementComponentById(placement, overrideComponent.id)
      : placement;
  }

  const componentId =
    overrideComponent?.id ??
    baseComponent?.id ??
    instanceRenderTransformComponentId;

  return upsertPlacementComponent(placement, {
    ...createRenderTransformComponent(componentId),
    ...normalizedNext,
  });
}

function upsertPlacementComponent(
  placement: WorldPlacement,
  nextComponent: PrefabComponent,
) {
  const existingIndex = placement.components.findIndex(
    (component) => component.id === nextComponent.id,
  );
  if (existingIndex === -1) {
    return {
      ...placement,
      components: [...placement.components, nextComponent],
    };
  }

  return {
    ...placement,
    components: placement.components.map((component, index) =>
      index === existingIndex ? nextComponent : component,
    ),
  };
}

function removePlacementComponentById(
  placement: WorldPlacement,
  componentId: string,
) {
  return {
    ...placement,
    components: placement.components.filter(
      (component) => component.id !== componentId,
    ),
  };
}

function moveArrayItem<T>(
  items: readonly T[],
  fromIndex: number,
  toIndex: number,
) {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length
  ) {
    return [...items];
  }

  const nextItems = [...items];
  const [movedItem] = nextItems.splice(fromIndex, 1);
  nextItems.splice(toIndex, 0, movedItem);
  return nextItems;
}

function describeEditableValue(value: unknown) {
  if (isParameterBinding(value)) {
    return `$${value.key}`;
  }
  if (value === null) {
    return "None";
  }
  if (typeof value === "boolean") {
    return value ? "On" : "Off";
  }
  return String(value);
}

function parseCommaList(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseUniqueCommaList(value: string) {
  return Array.from(new Set(parseCommaList(value)));
}

function normalizePrefabTag(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

function sanitizePrefabTags(tags: readonly string[]) {
  const nextTags: string[] = [];
  const seen = new Set<string>();

  for (const tag of tags) {
    const normalized = normalizePrefabTag(tag);
    if (!normalized) {
      continue;
    }
    const dedupeKey = normalized.toLowerCase();
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);
    nextTags.push(normalized);
  }

  return nextTags;
}

function getPrefabTags(prefab: PrefabDefinition | null | undefined) {
  return sanitizePrefabTags(prefab?.tags ?? []);
}

function toggleStringListValue(values: string[], candidate: string) {
  return values.includes(candidate)
    ? values.filter((value) => value !== candidate)
    : [...values, candidate];
}

function getStagePoint(
  stageElement: HTMLElement,
  clientX: number,
  clientY: number,
  width: number,
  height: number,
) {
  const rect = stageElement.getBoundingClientRect();
  return {
    x: clamp(
      Math.round(((clientX - rect.left) / rect.width) * width),
      0,
      width,
    ),
    y: clamp(
      Math.round(((clientY - rect.top) / rect.height) * height),
      0,
      height,
    ),
  };
}

function placementSize(
  placement: WorldPlacement,
  prefab: PrefabDefinition | null,
) {
  const resolvedPlacementObject = getResolvedPlacementObject(placement, prefab);
  return {
    width: resolvedPlacementObject.width,
    height: resolvedPlacementObject.height,
  };
}

function formatEditorNumber(value: number) {
  if (Number.isInteger(value)) {
    return String(value);
  }
  return value.toFixed(2).replace(/\.?0+$/, "");
}

function resolveAssetColor(
  asset: AssetRef | null | undefined,
  assetLookup: Map<string, AssetManifestEntry>,
  fallbackColor: string | null,
): string | null {
  if (!asset) {
    return fallbackColor;
  }
  if (asset.kind === "image") {
    return null;
  }
  return (
    (typeof asset.color === "string" ? asset.color : null) ??
    (typeof asset.assetKey === "string"
      ? (assetLookup.get(asset.assetKey)?.color ?? null)
      : null) ??
    fallbackColor
  );
}

function resolveAssetUrl(
  asset: AssetRef | null | undefined,
  assetLookup: Map<string, AssetManifestEntry>,
  assetBaseUrl: string | null,
) {
  if (!asset || typeof asset.assetKey !== "string") {
    return null;
  }
  const storageKey = assetLookup.get(asset.assetKey)?.storageKey ?? null;
  if (storageKey && assetBaseUrl) {
    return buildAssetDeliveryUrl(assetBaseUrl, storageKey);
  }
  return /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(asset.assetKey.trim())
    ? asset.assetKey.trim()
    : null;
}

function resolveManagedAssetUrl(
  assetKey: string | null | undefined,
  assetLookup: Map<string, AssetManifestEntry>,
  assetBaseUrl: string | null,
) {
  if (!assetKey) {
    return null;
  }
  const storageKey = assetLookup.get(assetKey)?.storageKey ?? null;
  if (storageKey && assetBaseUrl) {
    return buildAssetDeliveryUrl(assetBaseUrl, storageKey);
  }
  return /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(assetKey.trim())
    ? assetKey.trim()
    : null;
}

function normalizeTextureScale(value: number) {
  return Number.isFinite(value) && value > 0 ? value : 1;
}

function buildBackgroundTextureLayerStyle(
  textureUrl: string | null,
  textureScale: number,
  width: number,
  height: number,
): CSSProperties | null {
  if (!textureUrl) {
    return null;
  }

  const normalizedScale = normalizeTextureScale(textureScale);
  return {
    width: `${width / normalizedScale}px`,
    height: `${height / normalizedScale}px`,
    transform: `scale(${normalizedScale})`,
    transformOrigin: "top left",
    backgroundImage: `url("${textureUrl}")`,
    backgroundPosition: "left top",
    backgroundRepeat: "repeat",
  };
}

function buildAssetSurfaceStyle(
  asset: AssetRef | null | undefined,
  assetLookup: Map<string, AssetManifestEntry>,
  assetBaseUrl: string | null,
  fallbackColor: string | null,
): CSSProperties {
  const backgroundColor = resolveAssetColor(asset, assetLookup, fallbackColor);
  const assetUrl = resolveAssetUrl(asset, assetLookup, assetBaseUrl);
  const style: CSSProperties = {};

  if (backgroundColor) {
    style.backgroundColor = backgroundColor;
  }

  if (!assetUrl) {
    return style;
  }

  return {
    ...style,
    backgroundImage: `url("${assetUrl}")`,
    backgroundPosition: "center",
    backgroundSize: "cover",
  };
}

function isManagedImageAsset(asset: ManagedAssetCatalogEntry) {
  return asset.contentType.startsWith("image/");
}

function isManagedRiveAsset(asset: ManagedAssetCatalogEntry) {
  return asset.relativePath.toLowerCase().endsWith(".riv");
}

function matchesManagedAssetQuery(
  asset: ManagedAssetCatalogEntry,
  query: string,
) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return true;
  }
  return (
    asset.assetKey.toLowerCase().includes(normalized) ||
    asset.relativePath.toLowerCase().includes(normalized) ||
    asset.contentType.toLowerCase().includes(normalized)
  );
}

function getPrefabSpriteAsset(prefab: PrefabDefinition | null) {
  const resolvedComponents = getResolvedPrefabComponents(prefab);
  const sprite = resolvedComponents.find(
    (component) => component.type === "sprite",
  );
  return sprite?.type === "sprite" ? sprite.asset : null;
}

function prefabColor(
  prefab: PrefabDefinition | null,
  assetLookup: Map<string, AssetManifestEntry>,
): string | null {
  const spriteAsset = getPrefabSpriteAsset(prefab);
  if (spriteAsset) {
    return resolveAssetColor(spriteAsset, assetLookup, "#F5F3EA");
  }

  const riveActor = getResolvedPrefabComponents(prefab).find(
    (component) => component.type === "rive_actor",
  );
  if (riveActor?.type === "rive_actor" && riveActor.fallbackColor) {
    return riveActor.fallbackColor;
  }

  return "#F5F3EA";
}

function prefabSurfaceStyle(
  prefab: PrefabDefinition | null,
  assetLookup: Map<string, AssetManifestEntry>,
  assetBaseUrl: string | null,
) {
  const fallbackColor = prefabColor(prefab, assetLookup);
  return buildAssetSurfaceStyle(
    getPrefabSpriteAsset(prefab),
    assetLookup,
    assetBaseUrl,
    fallbackColor,
  );
}

function placementLabel(
  placement: WorldPlacement,
  prefab: PrefabDefinition | null,
) {
  return getWorldObjectLabel(getResolvedPlacementObject(placement, prefab));
}

function getWorldObjectSpriteAsset(
  worldObject:
    | CompiledWorldManifest["objects"][number]
    | ReturnType<typeof materializeCompiledWorldObject>,
) {
  const resolvedObject = materializeCompiledWorldObject(worldObject);
  const sprite = resolvedObject.components.find(
    (component) => component.type === "sprite",
  );
  return sprite?.type === "sprite" ? sprite.asset : null;
}

function worldObjectUsesImageSurface(
  worldObject:
    | CompiledWorldManifest["objects"][number]
    | ReturnType<typeof materializeCompiledWorldObject>,
) {
  return getWorldObjectSpriteAsset(worldObject)?.kind === "image";
}

function objectColor(
  worldObject:
    | CompiledWorldManifest["objects"][number]
    | ReturnType<typeof materializeCompiledWorldObject>,
  assetLookup: Map<string, AssetManifestEntry>,
): string | null {
  const resolvedObject = materializeCompiledWorldObject(worldObject);
  const spriteAsset = getWorldObjectSpriteAsset(resolvedObject);
  if (spriteAsset) {
    return resolveAssetColor(spriteAsset, assetLookup, "#ffffff");
  }

  const riveActor = resolvedObject.components.find(
    (component) => component.type === "rive_actor",
  );
  if (riveActor?.type === "rive_actor" && riveActor.fallbackColor) {
    return riveActor.fallbackColor;
  }

  return "#ffffff";
}

function objectSurfaceStyle(
  worldObject:
    | CompiledWorldManifest["objects"][number]
    | ReturnType<typeof materializeCompiledWorldObject>,
  assetLookup: Map<string, AssetManifestEntry>,
  assetBaseUrl: string | null,
) {
  const fallbackColor = objectColor(worldObject, assetLookup);
  return buildAssetSurfaceStyle(
    getWorldObjectSpriteAsset(worldObject),
    assetLookup,
    assetBaseUrl,
    fallbackColor,
  );
}

function objectSurfaceTransformStyle(
  worldObject:
    | CompiledWorldManifest["objects"][number]
    | ReturnType<typeof materializeCompiledWorldObject>,
): CSSProperties {
  const renderTransform = getWorldObjectRenderTransform(worldObject);
  const scaleX = renderTransform.scaleX < 0 ? -1 : 1;
  const scaleY = renderTransform.scaleY < 0 ? -1 : 1;
  const transforms = [
    Math.abs(renderTransform.rotationDeg) > 0.0001
      ? `rotate(${renderTransform.rotationDeg}deg)`
      : null,
    scaleX !== 1 || scaleY !== 1 ? `scale(${scaleX}, ${scaleY})` : null,
  ].filter(Boolean);
  if (transforms.length === 0) {
    return {};
  }

  return {
    transform: transforms.join(" "),
  };
}

function objectContentTransformStyle(
  worldObject:
    | CompiledWorldManifest["objects"][number]
    | ReturnType<typeof materializeCompiledWorldObject>,
): CSSProperties {
  const renderTransform = getWorldObjectRenderTransform(worldObject);
  const scaleX = renderTransform.scaleX < 0 ? -1 : 1;
  const scaleY = renderTransform.scaleY < 0 ? -1 : 1;
  if (scaleX === 1 && scaleY === 1) {
    return {};
  }

  return {
    transform: `scale(${scaleX}, ${scaleY})`,
  };
}

function getPlacementBounds(
  worldObject:
    | CompiledWorldManifest["objects"][number]
    | ReturnType<typeof materializeCompiledWorldObject>,
  worldWidth: number,
  worldHeight: number,
) {
  const footprintBounds = getWorldObjectFootprintBoundsAtPosition(worldObject, {
    x: 0,
    y: 0,
  });

  return {
    minX: -footprintBounds.left,
    maxX: worldWidth - footprintBounds.right,
    minY: -footprintBounds.top,
    maxY: worldHeight - footprintBounds.bottom,
  };
}

function getRenderScaleSign(value: number) {
  return value < 0 ? -1 : 1;
}

function getApproximateUniformScaleMagnitude(
  worldObject:
    | CompiledWorldManifest["objects"][number]
    | ReturnType<typeof materializeCompiledWorldObject>,
) {
  const renderTransform = getWorldObjectRenderTransform(worldObject);
  const baseWidth = worldObject.width / Math.abs(renderTransform.scaleX);
  const baseHeight = worldObject.height / Math.abs(renderTransform.scaleY);
  const baseDiagonal = Math.hypot(baseWidth, baseHeight);
  return baseDiagonal > 0
    ? Math.hypot(worldObject.width, worldObject.height) / baseDiagonal
    : 1;
}

function objectLabel(
  worldObject:
    | CompiledWorldManifest["objects"][number]
    | ReturnType<typeof materializeCompiledWorldObject>,
) {
  return getWorldObjectLabel(worldObject);
}

function objectHint(
  worldObject:
    | CompiledWorldManifest["objects"][number]
    | ReturnType<typeof materializeCompiledWorldObject>,
) {
  return getWorldObjectInteractionHint(worldObject);
}

function objectHasRenderableSurface(
  worldObject:
    | CompiledWorldManifest["objects"][number]
    | ReturnType<typeof materializeCompiledWorldObject>,
) {
  return worldObjectHasRenderableSurface(worldObject);
}

function describeTrigger(trigger: BehaviorTrigger) {
  switch (trigger.type) {
    case "tap":
      return "Tap";
    case "enter_world":
      return "Enter world";
    case "unlock_granted":
      return `Unlock ${trigger.unlockDefinitionId}`;
    case "item_used":
      return trigger.itemId ? `Use ${trigger.itemId}` : "Use any item";
    case "state_changed":
      return `${trigger.targetId ? `${trigger.targetId}.` : ""}${trigger.stateKey} = ${trigger.equals}`;
    case "mini_game_completed":
      return `Mini ${trigger.miniGameId} done`;
  }
}

function describeComponent(component: PrefabComponent) {
  switch (component.type) {
    case "sprite":
      return `${describeEditableValue(component.asset.assetKey)} • ${describeEditableValue(component.width)}x${describeEditableValue(component.height)}`;
    case "render_transform":
      return `Scale ${describeEditableValue(component.scaleX)} x ${describeEditableValue(component.scaleY)} • ${describeEditableValue(component.rotationDeg)}deg`;
    case "label":
      return describeEditableValue(component.text);
    case "interaction_hotspot":
      return describeEditableValue(component.label);
    case "navigation_link":
      return describeEditableValue(component.targetWorldId);
    case "rive_actor":
      return describeEditableValue(component.label ?? component.assetKey);
    case "movement_path":
      return `${component.points.length} points`;
    case "draggable":
      return `${describeEditableValue(component.axis)} axis`;
    case "collision":
      return "Solid bounds";
    case "state_value":
      return `${component.stateKey} = ${component.value}`;
    case "visibility_rule":
      return `${describeEditableValue(component.mode)} • ${component.conditions.length} rules`;
    case "behavior":
      return `${describeTrigger(component.trigger)} • ${component.actions.length} actions`;
  }
}

function getScriptBeatTypeKey(beat: ScriptBeat): ScriptBeatType {
  return beat.type === "branch" ? `branch_${beat.mode}` : beat.type;
}

function describeScriptBeat(beat: ScriptBeat) {
  switch (beat.type) {
    case "line":
      return `${SCRIPT_BEAT_TYPE_META.line.label} • ${beat.text}`;
    case "ai_line":
      return `${SCRIPT_BEAT_TYPE_META.ai_line.label} • ${beat.prompt}`;
    case "branch":
      return `${SCRIPT_BEAT_TYPE_META[getScriptBeatTypeKey(beat)].label} • ${beat.routes.length} routes`;
  }
}

function renameScriptBeatReferences(
  script: MainCharacterScriptDefinition,
  previousBeatId: string,
  nextBeatId: string,
): MainCharacterScriptDefinition {
  if (!previousBeatId || previousBeatId === nextBeatId) {
    return script;
  }

  return {
    ...script,
    entryBeatId:
      script.entryBeatId === previousBeatId ? nextBeatId : script.entryBeatId,
    beats: script.beats.map((beat) => {
      const renamedBeat =
        beat.id === previousBeatId ? { ...beat, id: nextBeatId } : beat;
      if (renamedBeat.type === "line" || renamedBeat.type === "ai_line") {
        return {
          ...renamedBeat,
          nextBeatId:
            renamedBeat.nextBeatId === previousBeatId
              ? nextBeatId
              : renamedBeat.nextBeatId,
        };
      }
      if (renamedBeat.mode === "condition") {
        return {
          ...renamedBeat,
          routes: renamedBeat.routes.map((route) => ({
            ...route,
            nextBeatId:
              route.nextBeatId === previousBeatId
                ? nextBeatId
                : route.nextBeatId,
          })),
        };
      }
      return {
        ...renamedBeat,
        routes: renamedBeat.routes.map((route) => ({
          ...route,
          nextBeatId:
            route.nextBeatId === previousBeatId ? nextBeatId : route.nextBeatId,
        })),
      };
    }),
  };
}

function renamePrefabInteractionBeatReferences(
  interactionScript: NonNullable<PrefabDefinition["interactionScript"]>,
  previousBeatId: string,
  nextBeatId: string,
): NonNullable<PrefabDefinition["interactionScript"]> {
  if (!previousBeatId || previousBeatId === nextBeatId) {
    return interactionScript;
  }

  return {
    ...interactionScript,
    entryBeatId:
      interactionScript.entryBeatId === previousBeatId
        ? nextBeatId
        : interactionScript.entryBeatId,
    beats: interactionScript.beats.map((beat) => {
      const renamedBeat =
        beat.id === previousBeatId ? { ...beat, id: nextBeatId } : beat;
      if (renamedBeat.type === "line" || renamedBeat.type === "ai_line") {
        return {
          ...renamedBeat,
          nextBeatId:
            renamedBeat.nextBeatId === previousBeatId
              ? nextBeatId
              : renamedBeat.nextBeatId,
        };
      }
      if (renamedBeat.mode === "condition") {
        return {
          ...renamedBeat,
          routes: renamedBeat.routes.map((route) => ({
            ...route,
            nextBeatId:
              route.nextBeatId === previousBeatId
                ? nextBeatId
                : route.nextBeatId,
          })),
        };
      }
      return {
        ...renamedBeat,
        routes: renamedBeat.routes.map((route) => ({
          ...route,
          nextBeatId:
            route.nextBeatId === previousBeatId ? nextBeatId : route.nextBeatId,
        })),
      };
    }),
  };
}

function createScriptBeatInsertions(
  beatType: ScriptBeatType,
  existingBeatIds: string[],
): ScriptBeat[] {
  const nextBeat = createScriptBeat(beatType, existingBeatIds);
  if (nextBeat.type !== "branch") {
    return [nextBeat];
  }

  const placeholderIds = Array.from(
    new Set(nextBeat.routes.map((route) => route.nextBeatId)),
  ).filter((beatId) => !existingBeatIds.includes(beatId));

  return [
    nextBeat,
    ...placeholderIds.map((placeholderId) => ({
      id: placeholderId,
      type: "line" as const,
      text: "New branch line.",
      nextBeatId: null,
    })),
  ];
}

function EmptyState({ title, body }: { title: string; body?: string }) {
  return (
    <div className="editor-empty-state">
      <strong>{title}</strong>
      {body ? <p>{body}</p> : null}
    </div>
  );
}

function buildPreviewState(
  world: CompiledWorldManifest,
  unlockedIds: string[],
) {
  const initialState = createInitialWorldState(world);
  const afterEnter = runEnterWorldInteraction(world, initialState, unlockedIds);
  return runUnlockGrantedInteraction(world, afterEnter.state, unlockedIds)
    .state;
}

function WorldRuntimePreview({
  world,
  previewUnlockedIds,
  previewKeyValue,
  assetLookup,
  assetBaseUrl,
}: {
  world: CompiledWorldManifest | null;
  previewUnlockedIds: string[];
  previewKeyValue: string;
  assetLookup: Map<string, AssetManifestEntry>;
  assetBaseUrl: string | null;
}) {
  const [state, setState] = useState<WorldRuntimeState | null>(
    world ? buildPreviewState(world, previewUnlockedIds) : null,
  );
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [collectedStars, setCollectedStars] = useState<string[]>([]);
  const effectiveState =
    world && state && worldRuntimeStateMatchesManifest(world, state)
      ? state
      : world
        ? buildPreviewState(world, previewUnlockedIds)
        : null;

  useEffect(() => {
    if (!world) {
      setState(null);
      setSelectedItemId(null);
      setCollectedStars([]);
      return;
    }
    setState(buildPreviewState(world, previewUnlockedIds));
    setSelectedItemId(null);
    setCollectedStars([]);
  }, [previewKeyValue, previewUnlockedIds, world]);

  useEffect(() => {
    if (!world || !effectiveState) {
      return;
    }

    if (state !== effectiveState) {
      setState(effectiveState);
      setSelectedItemId(null);
      setCollectedStars([]);
    }
  }, [effectiveState, state, world]);

  if (!world || !effectiveState) {
    return <EmptyState title="No runtime preview" body="Compile to preview." />;
  }

  const visibleObjects = getVisibleObjects(
    world,
    effectiveState,
    previewUnlockedIds,
  );
  const renderedObjects = visibleObjects.filter(objectHasRenderableSurface);
  const latestLineEffect = getLatestLineEffect(effectiveState);
  const latestAnimationEffect = getLatestAnimationEffect(effectiveState);
  const latestAudioEffect = getLatestAudioEffect(effectiveState);
  const latestNavigationEffect = getLatestNavigationEffect(effectiveState);
  const backgroundTextureUrl = resolveManagedAssetUrl(
    world.background.textureAssetKey,
    assetLookup,
    assetBaseUrl,
  );
  const backgroundTextureStyle = buildBackgroundTextureLayerStyle(
    backgroundTextureUrl,
    world.background.textureScale,
    world.width,
    world.height,
  );
  const miniGameStars = effectiveState.activeMiniGame
    ? Array.from(
        {
          length:
            typeof effectiveState.activeMiniGame.payload.starCount ===
              "number" &&
            Number.isFinite(effectiveState.activeMiniGame.payload.starCount)
              ? Math.max(
                  1,
                  Math.min(
                    8,
                    Math.floor(effectiveState.activeMiniGame.payload.starCount),
                  ),
                )
              : 3,
        },
        (_, index) =>
          `${effectiveState.activeMiniGame!.miniGameId}-${index + 1}`,
      )
    : ["star-1", "star-2", "star-3"];
  const miniGameDone = collectedStars.length === miniGameStars.length;

  return (
    <div className="editor-runtime-stack">
      <div
        className="editor-runtime-stage"
        style={{ background: world.background.color }}
      >
        {backgroundTextureStyle ? (
          <div
            className="editor-runtime-background-texture"
            style={backgroundTextureStyle}
          />
        ) : null}

        <div className="editor-runtime-hud">
          <div className="editor-pill-row">
            <span className="editor-pill">
              {world.scopeType === "child" ? "Child world" : "Shared world"}
            </span>
            {latestAnimationEffect ? (
              <span className="editor-pill">
                Anim: {latestAnimationEffect.animationKey}
              </span>
            ) : null}
            {latestAudioEffect ? (
              <span className="editor-pill">
                Audio: {latestAudioEffect.cueKey}
              </span>
            ) : null}
            {latestNavigationEffect ? (
              <span className="editor-pill">
                Nav: {latestNavigationEffect.targetWorldId}
              </span>
            ) : null}
            {selectedItemId ? (
              <span className="editor-pill">Using: {selectedItemId}</span>
            ) : null}
          </div>
        </div>

        {renderedObjects.map((worldObject) => {
          const position = getObjectRuntimePosition(
            effectiveState,
            worldObject.id,
          );
          const label = objectLabel(worldObject);
          const hint = objectHint(worldObject);
          const showSurfaceText = !worldObjectUsesImageSurface(worldObject);
          const surfaceTransformStyle =
            objectSurfaceTransformStyle(worldObject);
          const contentTransformStyle =
            objectContentTransformStyle(worldObject);
          return (
            <button
              key={worldObject.id}
              aria-label={label}
              className="editor-runtime-object"
              data-image-surface={showSurfaceText ? "false" : "true"}
              onClick={() => {
                const result = selectedItemId
                  ? runItemUseInteraction(
                      world,
                      effectiveState,
                      worldObject.id,
                      selectedItemId,
                      previewUnlockedIds,
                    )
                  : runTapInteraction(
                      world,
                      effectiveState,
                      worldObject.id,
                      previewUnlockedIds,
                    );
                setState(result.state);
                setSelectedItemId((current) =>
                  current &&
                  result.state.inventory.some((item) => item.id === current)
                    ? current
                    : null,
                );
              }}
              style={{
                left: `${(position.x / world.width) * 100}%`,
                top: `${(position.y / world.height) * 100}%`,
                width: `${(worldObject.width / world.width) * 100}%`,
                height: `${(worldObject.height / world.height) * 100}%`,
                ...objectSurfaceStyle(worldObject, assetLookup, assetBaseUrl),
                ...surfaceTransformStyle,
                outline: selectedItemId
                  ? "2px solid rgba(255, 183, 3, 0.86)"
                  : "none",
              }}
              title={hint ? `${label} - ${hint}` : label}
              type="button"
            >
              {showSurfaceText ? (
                <div
                  style={{
                    display: "grid",
                    gap: 4,
                    justifyItems: "start",
                    ...contentTransformStyle,
                  }}
                >
                  <strong>{label}</strong>
                  {hint ? <small>{hint}</small> : null}
                </div>
              ) : null}
            </button>
          );
        })}

        <div className="editor-runtime-bottom">
          <div className="editor-runtime-panel">
            <div className="editor-panel-kicker">Bag</div>
            <div className="editor-pill-row">
              {effectiveState.inventory.length === 0 ? (
                <span className="editor-runtime-copy">No items yet</span>
              ) : (
                effectiveState.inventory.map((item) => (
                  <button
                    key={item.id}
                    className="editor-tag"
                    data-active={selectedItemId === item.id}
                    onClick={() =>
                      setSelectedItemId((current) =>
                        current === item.id ? null : item.id,
                      )
                    }
                    type="button"
                  >
                    {item.label}
                  </button>
                ))
              )}
            </div>
          </div>
          <div className="editor-runtime-panel">
            <div className="editor-panel-kicker">Runtime line</div>
            <div className="editor-runtime-copy">
              {latestLineEffect?.text ?? "Tap an object to see its output."}
            </div>
          </div>
        </div>

        {effectiveState.activeMiniGame ? (
          <div className="editor-mini-game">
            <div className="editor-mini-game-card">
              <div className="editor-panel-kicker">
                {effectiveState.activeMiniGame.label}
              </div>
              <div className="editor-runtime-copy">
                Tap every star to finish the smoke test.
              </div>
              <div className="editor-pill-row">
                {miniGameStars.map((starId) => (
                  <button
                    key={starId}
                    className="editor-tag"
                    data-active={collectedStars.includes(starId)}
                    onClick={() =>
                      setCollectedStars((current) =>
                        current.includes(starId)
                          ? current
                          : [...current, starId],
                      )
                    }
                    type="button"
                  >
                    {collectedStars.includes(starId) ? "Done" : "Star"}
                  </button>
                ))}
              </div>
              <div className="editor-runtime-copy">
                {miniGameDone
                  ? "Mini-game complete."
                  : `${collectedStars.length} / ${miniGameStars.length} stars`}
              </div>
              <Button
                tone="ghost"
                onClick={() => {
                  setState((current) =>
                    current
                      ? miniGameDone
                        ? runMiniGameCompletedInteraction(
                            world,
                            current,
                            previewUnlockedIds,
                            {
                              miniGameId:
                                current.activeMiniGame?.miniGameId ??
                                "mini_game",
                            },
                          ).state
                        : closeMiniGame(current)
                      : current,
                  );
                  setCollectedStars([]);
                }}
              >
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="editor-pill-row">
        {world.navigation.map((link) => (
          <span key={link.id} className="editor-pill">
            {link.label}
          </span>
        ))}
        {previewUnlockedIds.length > 0 ? (
          <span className="editor-pill">
            Unlocks: {previewUnlockedIds.join(", ")}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function Panel({
  title,
  subtitle,
  actions,
  children,
  className,
}: {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const hasHeaderCopy = Boolean(title || subtitle);
  const hasHeader = hasHeaderCopy || Boolean(actions);

  return (
    <section className={cn("editor-panel", className)}>
      {hasHeader ? (
        <div
          className={cn(
            "editor-panel-head",
            !hasHeaderCopy &&
              Boolean(actions) &&
              "editor-panel-head-actions-only",
          )}
        >
          {hasHeaderCopy ? (
            <div>
              {title ? <div className="editor-panel-title">{title}</div> : null}
              {subtitle ? (
                <p className="editor-panel-subtitle">{subtitle}</p>
              ) : null}
            </div>
          ) : null}
          {actions ? (
            <div className="editor-panel-actions">{actions}</div>
          ) : null}
        </div>
      ) : null}
      <div className="editor-panel-body">{children}</div>
    </section>
  );
}

function Field({
  label,
  children,
  hint,
}: {
  label?: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className="editor-field">
      {label ? <span>{label}</span> : null}
      {children}
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

function TextField({
  label,
  value,
  onChange,
  hint,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  placeholder?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <input
        className="editor-input"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        placeholder={placeholder}
      />
    </Field>
  );
}

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  hint,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <input
        className="editor-input"
        type="number"
        value={String(value)}
        min={min}
        max={max}
        step={step}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      />
    </Field>
  );
}

function NullableNumberField({
  label,
  value,
  onChange,
  placeholder,
  hint,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <input
        className="editor-input"
        type="number"
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(event) =>
          onChange(
            event.currentTarget.value
              ? Number(event.currentTarget.value)
              : null,
          )
        }
      />
    </Field>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <select
        className="editor-select"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

function ManagedAssetField({
  label,
  value,
  onChange,
  assets,
  hint,
  searchPlaceholder,
  emptyLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  assets: ManagedAssetCatalogEntry[];
  hint?: string;
  searchPlaceholder: string;
  emptyLabel: string;
}) {
  const [query, setQuery] = useState("");
  const selectedAsset =
    assets.find((asset) => asset.assetKey === value) ?? null;
  const filteredAssets = assets.filter(
    (asset) =>
      asset.assetKey === value || matchesManagedAssetQuery(asset, query),
  );

  return (
    <Field label={label} hint={hint}>
      <div className="editor-stack-tight">
        <input
          className="editor-input"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          placeholder={searchPlaceholder}
        />
        <select
          className="editor-select"
          value={selectedAsset ? value : ""}
          size={Math.min(8, Math.max(3, filteredAssets.length || 1))}
          onChange={(event) => onChange(event.currentTarget.value)}
        >
          <option value="" disabled>
            {filteredAssets.length > 0 ? emptyLabel : "No synced assets found"}
          </option>
          {filteredAssets.map((asset) => (
            <option key={asset.storageKey} value={asset.assetKey}>
              {asset.assetKey} ({asset.relativePath})
            </option>
          ))}
        </select>
        {selectedAsset ? (
          <div className="editor-source-note">{selectedAsset.relativePath}</div>
        ) : null}
      </div>
    </Field>
  );
}

function NullableManagedAssetField({
  label,
  value,
  onChange,
  assets,
  hint,
  searchPlaceholder,
  emptyLabel,
}: {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  assets: ManagedAssetCatalogEntry[];
  hint?: string;
  searchPlaceholder: string;
  emptyLabel: string;
}) {
  const [query, setQuery] = useState("");
  const selectedAsset = value
    ? (assets.find((asset) => asset.assetKey === value) ?? null)
    : null;
  const filteredAssets = assets.filter(
    (asset) =>
      asset.assetKey === value || matchesManagedAssetQuery(asset, query),
  );

  return (
    <Field label={label} hint={hint}>
      <div className="editor-stack-tight">
        <input
          className="editor-input"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          placeholder={searchPlaceholder}
        />
        <select
          className="editor-select"
          value={selectedAsset ? (value ?? "") : ""}
          size={Math.min(8, Math.max(3, filteredAssets.length + 1))}
          onChange={(event) => onChange(event.currentTarget.value || null)}
        >
          <option value="">{emptyLabel}</option>
          {filteredAssets.map((asset) => (
            <option key={asset.storageKey} value={asset.assetKey}>
              {asset.assetKey} ({asset.relativePath})
            </option>
          ))}
        </select>
        {selectedAsset ? (
          <div className="editor-source-note">{selectedAsset.relativePath}</div>
        ) : null}
      </div>
    </Field>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label}>
      <div className="editor-color-field">
        <input
          className="editor-color-input"
          type="color"
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
        <input
          className="editor-input"
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
      </div>
    </Field>
  );
}

function TextAreaField({
  label,
  value,
  onChange,
  rows = 4,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
}) {
  return (
    <Field label={label}>
      <textarea
        className="editor-textarea"
        rows={rows}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    </Field>
  );
}

function ToggleField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="editor-toggle">
      <input
        type="checkbox"
        checked={value}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

function getStringLiteralValue(
  value: string | ParameterBinding | null,
  parameters: ParameterDefinition[],
  fallback = "",
) {
  if (isParameterBinding(value)) {
    const defaultValue = getParameterDefinition(
      parameters,
      value.key,
    )?.defaultValue;
    return typeof defaultValue === "string" ? defaultValue : fallback;
  }
  return value ?? fallback;
}

function getNumberLiteralValue(
  value: number | ParameterBinding,
  parameters: ParameterDefinition[],
  fallback = 0,
) {
  if (isParameterBinding(value)) {
    const defaultValue = getParameterDefinition(
      parameters,
      value.key,
    )?.defaultValue;
    return typeof defaultValue === "number" ? defaultValue : fallback;
  }
  return value;
}

function getBooleanLiteralValue(
  value: boolean | ParameterBinding,
  parameters: ParameterDefinition[],
  fallback = false,
) {
  if (isParameterBinding(value)) {
    const defaultValue = getParameterDefinition(
      parameters,
      value.key,
    )?.defaultValue;
    return typeof defaultValue === "boolean" ? defaultValue : fallback;
  }
  return value;
}

function BindableFieldShell({
  label,
  hint,
  parameters,
  allowedParameterTypes,
  value,
  onChange,
  renderLiteral,
}: {
  label: string;
  hint?: string;
  parameters: ParameterDefinition[];
  allowedParameterTypes: readonly ParameterValueType[];
  value: any;
  onChange: (value: any) => void;
  renderLiteral: () => ReactNode;
}) {
  const compatibleParameters = getCompatibleParameters(
    parameters,
    allowedParameterTypes,
  );
  const binding = isParameterBinding(value) ? value : null;

  return (
    <Field label={label} hint={hint}>
      <div className="editor-stack-tight">
        {compatibleParameters.length > 0 ? (
          <div className="editor-bindable-controls">
            <select
              className="editor-select editor-inline-select-compact"
              value={binding ? "parameter" : "literal"}
              onChange={(event) => {
                if (event.currentTarget.value === "parameter") {
                  const firstParameter = compatibleParameters[0];
                  if (firstParameter) {
                    onChange(createParameterBinding(firstParameter));
                  }
                  return;
                }
                onChange(null);
              }}
            >
              <option value="literal">Literal</option>
              <option value="parameter">Parameter</option>
            </select>
            {binding ? (
              <select
                className="editor-select editor-inline-select-compact"
                value={binding.key}
                onChange={(event) => {
                  const parameter = compatibleParameters.find(
                    (item) => item.key === event.currentTarget.value,
                  );
                  if (parameter) {
                    onChange(createParameterBinding(parameter));
                  }
                }}
              >
                {compatibleParameters.map((parameter) => (
                  <option key={parameter.key} value={parameter.key}>
                    {parameter.label}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
        ) : null}
        {binding ? (
          <div className="editor-source-note">
            Uses `{binding.key}` at runtime.
          </div>
        ) : (
          renderLiteral()
        )}
      </div>
    </Field>
  );
}

function BindableTextField({
  label,
  value,
  onChange,
  parameters,
  allowedParameterTypes = stringParameterTypes,
  hint,
  placeholder,
  nullable = false,
}: {
  label: string;
  value: any;
  onChange: (value: any) => void;
  parameters: ParameterDefinition[];
  allowedParameterTypes?: readonly ParameterValueType[];
  hint?: string;
  placeholder?: string;
  nullable?: boolean;
}) {
  const literalValue = getStringLiteralValue(value, parameters);
  return (
    <BindableFieldShell
      label={label}
      hint={hint}
      parameters={parameters}
      allowedParameterTypes={allowedParameterTypes}
      value={value}
      onChange={(nextValue) => {
        if (nextValue === null) {
          onChange(nullable ? null : literalValue);
          return;
        }
        onChange(nextValue);
      }}
      renderLiteral={() => (
        <input
          className="editor-input"
          value={literalValue}
          onChange={(event) =>
            onChange(
              nullable && event.currentTarget.value === ""
                ? null
                : event.currentTarget.value,
            )
          }
          placeholder={placeholder}
        />
      )}
    />
  );
}

function BindableManagedAssetField({
  label,
  value,
  onChange,
  parameters,
  assets,
  hint,
  searchPlaceholder,
  emptyLabel,
}: {
  label: string;
  value: any;
  onChange: (value: any) => void;
  parameters: ParameterDefinition[];
  assets: ManagedAssetCatalogEntry[];
  hint?: string;
  searchPlaceholder: string;
  emptyLabel: string;
}) {
  const literalValue = getStringLiteralValue(value, parameters);
  const [query, setQuery] = useState("");
  const selectedAsset =
    assets.find((asset) => asset.assetKey === literalValue) ?? null;
  const filteredAssets = assets.filter(
    (asset) =>
      asset.assetKey === literalValue || matchesManagedAssetQuery(asset, query),
  );

  return (
    <BindableFieldShell
      label={label}
      hint={hint}
      parameters={parameters}
      allowedParameterTypes={stringParameterTypes}
      value={value}
      onChange={(nextValue) => onChange(nextValue ?? literalValue)}
      renderLiteral={() => (
        <div className="editor-stack-tight">
          <input
            className="editor-input"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder={searchPlaceholder}
          />
          <select
            className="editor-select"
            value={selectedAsset ? literalValue : ""}
            size={Math.min(8, Math.max(3, filteredAssets.length || 1))}
            onChange={(event) => onChange(event.currentTarget.value)}
          >
            <option value="" disabled>
              {filteredAssets.length > 0
                ? emptyLabel
                : "No synced assets found"}
            </option>
            {filteredAssets.map((asset) => (
              <option key={asset.storageKey} value={asset.assetKey}>
                {asset.assetKey} ({asset.relativePath})
              </option>
            ))}
          </select>
          {selectedAsset ? (
            <div className="editor-source-note">
              {selectedAsset.relativePath}
            </div>
          ) : null}
        </div>
      )}
    />
  );
}

function BindableNumberField({
  label,
  value,
  onChange,
  parameters,
  min,
  max,
  step = 1,
  hint,
}: {
  label: string;
  value: any;
  onChange: (value: any) => void;
  parameters: ParameterDefinition[];
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
}) {
  const literalValue = getNumberLiteralValue(value, parameters);
  return (
    <BindableFieldShell
      label={label}
      hint={hint}
      parameters={parameters}
      allowedParameterTypes={numberParameterTypes}
      value={value}
      onChange={(nextValue) => onChange(nextValue ?? literalValue)}
      renderLiteral={() => (
        <input
          className="editor-input"
          type="number"
          value={String(literalValue)}
          min={min}
          max={max}
          step={step}
          onChange={(event) => onChange(Number(event.currentTarget.value))}
        />
      )}
    />
  );
}

function BindableSelectField({
  label,
  value,
  onChange,
  parameters,
  allowedParameterTypes = ["enum"] as const,
  options,
  hint,
}: {
  label: string;
  value: any;
  onChange: (value: any) => void;
  parameters: ParameterDefinition[];
  allowedParameterTypes?: readonly ParameterValueType[];
  options: Array<{ value: string; label: string }>;
  hint?: string;
}) {
  const literalValue = getStringLiteralValue(
    value,
    parameters,
    options[0]?.value ?? "",
  );
  return (
    <BindableFieldShell
      label={label}
      hint={hint}
      parameters={parameters}
      allowedParameterTypes={allowedParameterTypes}
      value={value}
      onChange={(nextValue) => onChange(nextValue ?? literalValue)}
      renderLiteral={() => (
        <select
          className="editor-select"
          value={literalValue}
          onChange={(event) => onChange(event.currentTarget.value)}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    />
  );
}

function BindableToggleField({
  label,
  value,
  onChange,
  parameters,
}: {
  label: string;
  value: any;
  onChange: (value: any) => void;
  parameters: ParameterDefinition[];
}) {
  const literalValue = getBooleanLiteralValue(value, parameters);
  return (
    <BindableFieldShell
      label={label}
      parameters={parameters}
      allowedParameterTypes={toggleParameterTypes}
      value={value}
      onChange={(nextValue) => onChange(nextValue ?? literalValue)}
      renderLiteral={() => (
        <label className="editor-toggle">
          <input
            type="checkbox"
            checked={literalValue}
            onChange={(event) => onChange(event.currentTarget.checked)}
          />
          <span>{label}</span>
        </label>
      )}
    />
  );
}

function BindableColorField({
  label,
  value,
  onChange,
  parameters,
}: {
  label: string;
  value: any;
  onChange: (value: any) => void;
  parameters: ParameterDefinition[];
}) {
  const literalValue = getStringLiteralValue(value, parameters, "#A2D2FF");
  return (
    <BindableFieldShell
      label={label}
      parameters={parameters}
      allowedParameterTypes={stringParameterTypes}
      value={value}
      onChange={(nextValue) => onChange(nextValue ?? literalValue)}
      renderLiteral={() => (
        <div className="editor-color-field">
          <input
            className="editor-color-input"
            type="color"
            value={literalValue}
            onChange={(event) => onChange(event.currentTarget.value)}
          />
          <input
            className="editor-input"
            value={literalValue}
            onChange={(event) => onChange(event.currentTarget.value)}
          />
        </div>
      )}
    />
  );
}

function SummaryTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="editor-summary-tile">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function summarizeScriptCondition(condition: ScriptCondition) {
  switch (condition.type) {
    case "always":
      return "Always";
    case "has_done_action_today":
      return "Action today";
    case "has_any_points_today":
      return "Points today";
    case "has_active_quests":
      return "Active quest";
    case "prefab_id_is":
      return `Prefab ${condition.prefabId}`;
    case "world_id_is":
      return `World ${condition.worldId}`;
    case "has_recent_unlock":
      return "Recent unlock";
  }
}

function summarizeBeatBody(beat: ScriptBeat) {
  if (beat.type === "line") {
    const normalized = beat.text.replace(/\s+/g, " ").trim();
    return normalized || "No line yet.";
  }

  if (beat.type === "ai_line") {
    const normalized = beat.prompt.replace(/\s+/g, " ").trim();
    return normalized || "No prompt yet.";
  }

  if (beat.mode === "condition") {
    return beat.routes
      .slice(0, 3)
      .map(
        (route) =>
          `${summarizeScriptCondition(route.condition)} -> ${route.nextBeatId}`,
      )
      .join(" / ");
  }

  return beat.routes
    .slice(0, 3)
    .map((route) => `${route.id} x${route.weight} -> ${route.nextBeatId}`)
    .join(" / ");
}

type ScriptGraphEdgePreview = {
  key: string;
  targetId: string | null;
  targetExists: boolean;
  label: string;
  laneOffset: number;
  flowOffset: number;
  kind: "linear" | "condition" | "random";
};

type ScriptGraphNodePreview = {
  beat: ScriptBeat;
  beatIndex: number;
  beatType: ScriptBeatType;
  depth: number;
  row: number;
  x: number;
  y: number;
  boxHeight: number;
  incomingCount: number;
  outgoing: ScriptGraphEdgePreview[];
  isEntry: boolean;
  isMerge: boolean;
  isTerminal: boolean;
};

type ScriptGraphConnection = {
  key: string;
  fromId: string;
  toId: string;
  label: string;
  kind: ScriptGraphEdgePreview["kind"];
};

type ScriptGraphModel = {
  nodes: ScriptGraphNodePreview[];
  connections: ScriptGraphConnection[];
  detachedNodes: ScriptGraphNodePreview[];
  missingReferenceCount: number;
  entryExists: boolean;
  branchCount: number;
  endCount: number;
  mergeCount: number;
  width: number;
  height: number;
};

function estimateScriptGraphNodeHeight(beat: ScriptBeat) {
  switch (beat.type) {
    case "line":
      return 136;
    case "ai_line":
      return 150;
    case "branch":
      return 148 + Math.min(beat.routes.length, 3) * 22;
  }
}

function getScriptBeatGraphEdges(
  beat: ScriptBeat,
  existingBeatIds: Set<string>,
): ScriptGraphEdgePreview[] {
  if (beat.type === "line" || beat.type === "ai_line") {
    return beat.nextBeatId
      ? [
          {
            key: `${beat.id}:next`,
            targetId: beat.nextBeatId,
            targetExists: existingBeatIds.has(beat.nextBeatId),
            label: "Next",
            laneOffset: 0,
            flowOffset: 1,
            kind: "linear",
          },
        ]
      : [];
  }

  const routeCount = beat.routes.length;
  if (beat.mode === "condition") {
    return beat.routes.map((route, routeIndex) => ({
      key: `${beat.id}:${route.id}`,
      targetId: route.nextBeatId,
      targetExists: existingBeatIds.has(route.nextBeatId),
      label: summarizeScriptCondition(route.condition),
      laneOffset: routeIndex - (routeCount - 1) / 2,
      flowOffset: 1,
      kind: "condition" as const,
    }));
  }

  return beat.routes.map((route, routeIndex) => ({
    key: `${beat.id}:${route.id}`,
    targetId: route.nextBeatId,
    targetExists: existingBeatIds.has(route.nextBeatId),
    label: `${route.id} x${route.weight}`,
    laneOffset: routeIndex - (routeCount - 1) / 2,
    flowOffset: 1,
    kind: "random" as const,
  }));
}

function buildScriptGraphModel(script: AuthoredScriptGraph): ScriptGraphModel {
  const beatIds = script.beats.map((beat) => beat.id);
  const existingBeatIds = new Set(beatIds);
  const orderById = new Map(beatIds.map((beatId, index) => [beatId, index]));
  const beatIndexById = new Map(
    beatIds.map((beatId, index) => [beatId, index]),
  );
  const outgoingById = new Map(
    script.beats.map((beat) => [
      beat.id,
      getScriptBeatGraphEdges(beat, existingBeatIds),
    ]),
  );
  const incomingCountById = new Map<string, number>();
  for (const beat of script.beats) {
    for (const edge of outgoingById.get(beat.id) ?? []) {
      if (!edge.targetId || !edge.targetExists) {
        continue;
      }
      incomingCountById.set(
        edge.targetId,
        (incomingCountById.get(edge.targetId) ?? 0) + 1,
      );
    }
  }

  const depthById = new Map<string, number>();
  const laneById = new Map<string, number>();
  const entryExists = existingBeatIds.has(script.entryBeatId);

  if (entryExists) {
    const reachableSet = new Set<string>();
    const traversalQueue = [script.entryBeatId];
    while (traversalQueue.length > 0) {
      const beatId = traversalQueue.shift();
      if (!beatId || reachableSet.has(beatId)) {
        continue;
      }
      reachableSet.add(beatId);
      for (const edge of outgoingById.get(beatId) ?? []) {
        if (!edge.targetId || !edge.targetExists) {
          continue;
        }
        traversalQueue.push(edge.targetId);
      }
    }

    const reachableIds = script.beats
      .map((beat) => beat.id)
      .filter((beatId) => reachableSet.has(beatId));
    const indegreeById = new Map(
      reachableIds.map((beatId) => [beatId, 0]),
    );
    const incomingById = new Map<
      string,
      Array<{ sourceId: string; edge: ScriptGraphEdgePreview }>
    >();

    for (const beatId of reachableIds) {
      for (const edge of outgoingById.get(beatId) ?? []) {
        if (!edge.targetId || !edge.targetExists || !reachableSet.has(edge.targetId)) {
          continue;
        }
        indegreeById.set(
          edge.targetId,
          (indegreeById.get(edge.targetId) ?? 0) + 1,
        );
        const incoming = incomingById.get(edge.targetId) ?? [];
        incoming.push({ sourceId: beatId, edge });
        incomingById.set(edge.targetId, incoming);
      }
    }

    const ready = reachableIds.filter(
      (beatId) => (indegreeById.get(beatId) ?? 0) === 0,
    );
    ready.sort(
      (left, right) => (orderById.get(left) ?? 0) - (orderById.get(right) ?? 0),
    );

    depthById.set(script.entryBeatId, 0);
    laneById.set(script.entryBeatId, 0);

    while (ready.length > 0) {
      const beatId = ready.shift();
      if (!beatId) {
        continue;
      }

      const incoming = incomingById.get(beatId) ?? [];
      if (incoming.length > 0) {
        depthById.set(
          beatId,
          Math.max(
            ...incoming.map(
              ({ sourceId, edge }) =>
                (depthById.get(sourceId) ?? 0) + edge.flowOffset,
            ),
          ),
        );
        laneById.set(
          beatId,
          incoming.reduce(
            (sum, { sourceId, edge }) =>
              sum + (laneById.get(sourceId) ?? 0) + edge.laneOffset,
            0,
          ) / incoming.length,
        );
      }

      for (const edge of outgoingById.get(beatId) ?? []) {
        if (!edge.targetId || !edge.targetExists || !reachableSet.has(edge.targetId)) {
          continue;
        }
        const nextIndegree = (indegreeById.get(edge.targetId) ?? 0) - 1;
        indegreeById.set(edge.targetId, nextIndegree);
        if (nextIndegree === 0) {
          ready.push(edge.targetId);
          ready.sort(
            (left, right) =>
              (orderById.get(left) ?? 0) - (orderById.get(right) ?? 0),
          );
        }
      }
    }
  }

  const reachableSorted = script.beats
    .filter((beat) => depthById.has(beat.id))
    .sort((left, right) => {
      const leftDepth = depthById.get(left.id) ?? 0;
      const rightDepth = depthById.get(right.id) ?? 0;
      if (leftDepth !== rightDepth) {
        return leftDepth - rightDepth;
      }
      return (orderById.get(left.id) ?? 0) - (orderById.get(right.id) ?? 0);
    });

  const estimatedHeightById = new Map(
    script.beats.map((beat) => [beat.id, estimateScriptGraphNodeHeight(beat)]),
  );
  const depths = Array.from(
    new Set(reachableSorted.map((beat) => depthById.get(beat.id) ?? 0)),
  ).sort((left, right) => left - right);
  const lanes = Array.from(
    new Set(reachableSorted.map((beat) => laneById.get(beat.id) ?? 0)),
  ).sort((left, right) => left - right);
  const minLane = Math.min(...lanes, 0);
  const maxLane = Math.max(...lanes, 0);
  const depthTopByDepth = new Map<number, number>();
  let currentTop = SCRIPT_GRAPH_CANVAS_PADDING;
  for (const depth of depths) {
    depthTopByDepth.set(depth, currentTop);
    const depthHeight = Math.max(
      ...reachableSorted
        .filter((beat) => (depthById.get(beat.id) ?? 0) === depth)
        .map((beat) => estimatedHeightById.get(beat.id) ?? 0),
      0,
    );
    currentTop += depthHeight + SCRIPT_GRAPH_ROW_GAP;
  }

  const nodes: ScriptGraphNodePreview[] = reachableSorted.map((beat) => {
    const beatType = getScriptBeatTypeKey(beat);
    const outgoing = outgoingById.get(beat.id) ?? [];
    const incomingCount = incomingCountById.get(beat.id) ?? 0;
    const boxHeight = estimatedHeightById.get(beat.id) ?? 360;
    const depth = depthById.get(beat.id) ?? 0;
    const row = laneById.get(beat.id) ?? 0;
    return {
      beat,
      beatIndex: beatIndexById.get(beat.id) ?? 0,
      beatType,
      depth,
      row,
      x:
        SCRIPT_GRAPH_CANVAS_PADDING +
        (row - minLane) * (SCRIPT_GRAPH_NODE_WIDTH + SCRIPT_GRAPH_COLUMN_GAP),
      y: depthTopByDepth.get(depth) ?? SCRIPT_GRAPH_CANVAS_PADDING,
      boxHeight,
      incomingCount,
      outgoing,
      isEntry: beat.id === script.entryBeatId,
      isMerge: incomingCount > 1,
      isTerminal:
        outgoing.filter((edge) => edge.targetExists && edge.targetId).length ===
        0,
    };
  });

  const nodeById = new Map(nodes.map((node) => [node.beat.id, node]));
  const connections: ScriptGraphConnection[] = [];
  let missingReferenceCount = 0;
  const reachableSet = new Set(nodes.map((node) => node.beat.id));
  for (const node of nodes) {
    for (const edge of node.outgoing) {
      if (!edge.targetId || !edge.targetExists) {
        missingReferenceCount += 1;
        continue;
      }
      if (!nodeById.has(edge.targetId)) {
        continue;
      }
      connections.push({
        key: edge.key,
        fromId: node.beat.id,
        toId: edge.targetId,
        label: edge.label,
        kind: edge.kind,
      });
    }
  }

  const detachedNodes = script.beats
    .filter((beat) => !reachableSet.has(beat.id))
    .map((beat) => {
      const outgoing = outgoingById.get(beat.id) ?? [];
      return {
        beat,
        beatIndex: beatIndexById.get(beat.id) ?? 0,
        beatType: getScriptBeatTypeKey(beat),
        depth: -1,
        row: -1,
        x: 0,
        y: 0,
        boxHeight: estimatedHeightById.get(beat.id) ?? 360,
        incomingCount: incomingCountById.get(beat.id) ?? 0,
        outgoing,
        isEntry: beat.id === script.entryBeatId,
        isMerge: (incomingCountById.get(beat.id) ?? 0) > 1,
        isTerminal:
          outgoing.filter((edge) => edge.targetExists && edge.targetId)
            .length === 0,
      };
    });
  const width =
    nodes.length > 0
      ? Math.max(
          320,
          SCRIPT_GRAPH_CANVAS_PADDING * 2 +
            (maxLane - minLane + 1) * SCRIPT_GRAPH_NODE_WIDTH +
            (maxLane - minLane) *
              SCRIPT_GRAPH_COLUMN_GAP,
        )
      : 320;
  const height =
    nodes.length > 0
      ? Math.max(
          220,
          currentTop - SCRIPT_GRAPH_ROW_GAP + SCRIPT_GRAPH_CANVAS_PADDING,
        )
      : 220;

  return {
    nodes,
    connections,
    detachedNodes,
    missingReferenceCount,
    entryExists,
    branchCount: script.beats.filter((beat) => beat.type === "branch").length,
    endCount: nodes.filter((node) => node.isTerminal).length,
    mergeCount: nodes.filter((node) => node.isMerge).length,
    width,
    height,
  };
}

function renderScriptConnectionPath(
  fromNode: ScriptGraphNodePreview,
  toNode: ScriptGraphNodePreview,
) {
  const startX = fromNode.x + SCRIPT_GRAPH_NODE_WIDTH / 2;
  const startY = fromNode.y + fromNode.boxHeight;
  const endX = toNode.x + SCRIPT_GRAPH_NODE_WIDTH / 2;
  const endY = toNode.y;
  const branchStemY =
    startY + (fromNode.outgoing.length > 1 ? 34 : 20);
  const mergeJoinY =
    endY - (toNode.incomingCount > 1 ? 34 : 20);

  if (mergeJoinY <= branchStemY + 12) {
    const curveOffset = Math.max(28, Math.abs(endY - startY) * 0.35);
    return `M ${startX} ${startY} C ${startX} ${startY + curveOffset}, ${endX} ${endY - curveOffset}, ${endX} ${endY}`;
  }

  const controlOffset = Math.max(26, (mergeJoinY - branchStemY) * 0.28);
  return [
    `M ${startX} ${startY}`,
    `L ${startX} ${branchStemY}`,
    `C ${startX} ${branchStemY + controlOffset}, ${endX} ${mergeJoinY - controlOffset}, ${endX} ${mergeJoinY}`,
    `L ${endX} ${endY}`,
  ].join(" ");
}

function ScriptGraphBeatCard({
  node,
  onOpen,
  style,
  detached = false,
}: {
  node: ScriptGraphNodePreview;
  onOpen: (beatIndex: number) => void;
  style?: CSSProperties;
  detached?: boolean;
}) {
  return (
    <button
      className="editor-script-graph-node"
      data-entry={node.isEntry}
      data-terminal={node.isTerminal}
      data-merge={node.isMerge}
      data-type={node.beatType}
      data-detached={detached}
      onClick={() => onOpen(node.beatIndex)}
      style={style}
      type="button"
    >
      <div className="editor-section-head">
        <div className="editor-stack-tight">
          <div className="editor-panel-kicker">Beat {node.beatIndex + 1}</div>
          <div className="editor-inline-card-title">{node.beat.id}</div>
          <div className="editor-pill-row">
            <span className="editor-script-graph-chip">
              {SCRIPT_BEAT_TYPE_META[node.beatType].label}
            </span>
            {node.isEntry ? (
              <span className="editor-script-graph-chip">Entry</span>
            ) : null}
            {node.isMerge ? (
              <span className="editor-script-graph-chip">Merge</span>
            ) : null}
            {node.isTerminal ? (
              <span className="editor-script-graph-chip">End</span>
            ) : null}
            {detached ? (
              <span className="editor-script-graph-chip">Detached</span>
            ) : null}
          </div>
          <div className="editor-inline-card-copy">
            {describeScriptBeat(node.beat)}
          </div>
        </div>
        <span className="editor-script-graph-open">Edit</span>
      </div>

      <p className="editor-script-graph-node-copy">
        {summarizeBeatBody(node.beat)}
      </p>
    </button>
  );
}

function ScriptBeatModal({
  open,
  node,
  availableBeatIds,
  onClose,
  onChangeBeat,
  onDeleteBeat,
  onMoveBeat,
}: {
  open: boolean;
  node: ScriptGraphNodePreview | null;
  availableBeatIds: string[];
  onClose: () => void;
  onChangeBeat: (beatIndex: number, nextBeat: ScriptBeat) => void;
  onDeleteBeat: (beatIndex: number) => void;
  onMoveBeat: (beatIndex: number, direction: -1 | 1) => void;
}) {
  useEffect(() => {
    if (!open) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, open]);

  if (!open || !node) {
    return null;
  }

  return (
    <div
      className="editor-modal-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="editor-modal editor-script-beat-modal"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Edit ${node.beat.id}`}
      >
        <div className="editor-modal-head">
          <div>
            <div className="editor-panel-kicker">Beat {node.beatIndex + 1}</div>
            <h2 className="editor-script-beat-modal-title">{node.beat.id}</h2>
            <p className="editor-inline-card-copy">
              Edit this beat without losing the graph view.
            </p>
          </div>
          <div className="editor-inline-actions">
            <Button
              tone="ghost"
              onClick={() => onMoveBeat(node.beatIndex, -1)}
              disabled={node.beatIndex === 0}
            >
              Up
            </Button>
            <Button
              tone="ghost"
              onClick={() => onMoveBeat(node.beatIndex, 1)}
              disabled={node.beatIndex === availableBeatIds.length - 1}
            >
              Down
            </Button>
            <Button
              tone="ghost"
              onClick={() => {
                onDeleteBeat(node.beatIndex);
                onClose();
              }}
            >
              Delete
            </Button>
            <Button tone="ghost" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>

        <div className="editor-modal-group">
          <ScriptBeatEditor
            beat={node.beat}
            availableBeatIds={availableBeatIds}
            onChange={(nextBeat) => onChangeBeat(node.beatIndex, nextBeat)}
            onDelete={() => {
              onDeleteBeat(node.beatIndex);
              onClose();
            }}
          />
        </div>
      </div>
    </div>
  );
}

function ScriptGraphEditor({
  script,
  title = "Flow map",
  copy = "Edit beats directly inside the flow map so branches and merges stay visible while you author.",
  onChangeBeat,
  onDeleteBeat,
  onMoveBeat,
}: {
  script: AuthoredScriptGraph;
  title?: string;
  copy?: string;
  onChangeBeat: (beatIndex: number, nextBeat: ScriptBeat) => void;
  onDeleteBeat: (beatIndex: number) => void;
  onMoveBeat: (beatIndex: number, direction: -1 | 1) => void;
}) {
  const graph = useMemo(
    () => buildScriptGraphModel(script),
    [script.beats, script.entryBeatId],
  );
  const markerId = useId();
  const [activeBeatIndex, setActiveBeatIndex] = useState<number | null>(null);
  const availableBeatIds = useMemo(
    () => script.beats.map((beat) => beat.id),
    [script.beats],
  );
  const activeNode = useMemo(() => {
    if (activeBeatIndex === null) {
      return null;
    }
    return (
      graph.nodes.find((node) => node.beatIndex === activeBeatIndex) ??
      graph.detachedNodes.find((node) => node.beatIndex === activeBeatIndex) ??
      null
    );
  }, [activeBeatIndex, graph.detachedNodes, graph.nodes]);

  useEffect(() => {
    if (
      activeBeatIndex !== null &&
      !script.beats.some((_, beatIndex) => beatIndex === activeBeatIndex)
    ) {
      setActiveBeatIndex(null);
    }
  }, [activeBeatIndex, script.beats]);

  return (
    <div className="editor-script-graph-shell">
      <div className="editor-section-head">
        <div>
          <div className="editor-inline-card-title">{title}</div>
          <p className="editor-inline-card-copy">{copy}</p>
        </div>
      </div>

      <div className="editor-summary-grid">
        <SummaryTile label="Branches" value={String(graph.branchCount)} />
        <SummaryTile label="End beats" value={String(graph.endCount)} />
        <SummaryTile label="Merges" value={String(graph.mergeCount)} />
        <SummaryTile
          label="Detached"
          value={String(graph.detachedNodes.length)}
        />
      </div>

      {!graph.entryExists ? (
        <div className="editor-inline-card">
          <div className="editor-inline-card-title">Entry beat missing</div>
          <p className="editor-inline-card-copy">
            Pick an existing entry beat to reconnect the authored flow.
          </p>
        </div>
      ) : graph.nodes.length > 0 ? (
        <div className="editor-script-graph-frame">
          <div className="editor-script-graph-scroll">
            <div
              className="editor-script-graph-canvas"
              style={{
                width: `${graph.width}px`,
                height: `${graph.height}px`,
              }}
            >
              <svg
                className="editor-script-graph-lines"
                viewBox={`0 0 ${graph.width} ${graph.height}`}
                aria-hidden="true"
              >
                <defs>
                  <marker
                    id={markerId}
                    markerWidth="10"
                    markerHeight="10"
                    refX="8"
                    refY="5"
                    orient="auto"
                  >
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
                  </marker>
                </defs>
                {graph.connections.map((connection) => {
                  const fromNode = graph.nodes.find(
                    (node) => node.beat.id === connection.fromId,
                  );
                  const toNode = graph.nodes.find(
                    (node) => node.beat.id === connection.toId,
                  );
                  if (!fromNode || !toNode) {
                    return null;
                  }
                  return (
                    <path
                      key={connection.key}
                      className="editor-script-graph-line"
                      data-kind={connection.kind}
                      d={renderScriptConnectionPath(fromNode, toNode)}
                      markerEnd={`url(#${markerId})`}
                    />
                  );
                })}
              </svg>

              {graph.nodes.map((node) => (
                <ScriptGraphBeatCard
                  key={node.beat.id}
                  node={node}
                  onOpen={setActiveBeatIndex}
                  style={{
                    left: `${node.x}px`,
                    top: `${node.y}px`,
                    minHeight: `${node.boxHeight}px`,
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      ) : (
        <EmptyState
          title={
            script.beats.length === 0 ? "No beats yet" : "No connected path"
          }
          body={
            script.beats.length === 0
              ? "Add a beat to start authoring."
              : "Fix the entry beat or reconnect a path to restore the flow map."
          }
        />
      )}

      {graph.missingReferenceCount > 0 ? (
        <div className="editor-inline-card">
          <div className="editor-inline-card-title">Missing links</div>
          <p className="editor-inline-card-copy">
            {graph.missingReferenceCount} route
            {graph.missingReferenceCount === 1 ? "" : "s"} point to missing
            beats.
          </p>
        </div>
      ) : null}

      {graph.detachedNodes.length > 0 ? (
        <div className="editor-stack-tight">
          <div className="editor-section-head">
            <div>
              <div className="editor-inline-card-title">Detached beats</div>
              <p className="editor-inline-card-copy">
                These beats are still editable, but nothing currently leads into
                them from the entry path.
              </p>
            </div>
          </div>
          <div className="editor-script-graph-detached-grid">
            {graph.detachedNodes.map((node) => (
              <ScriptGraphBeatCard
                key={node.beat.id}
                node={node}
                detached
                onOpen={setActiveBeatIndex}
              />
            ))}
          </div>
        </div>
      ) : null}

      <ScriptBeatModal
        open={activeBeatIndex !== null}
        node={activeNode}
        availableBeatIds={availableBeatIds}
        onClose={() => setActiveBeatIndex(null)}
        onChangeBeat={onChangeBeat}
        onDeleteBeat={onDeleteBeat}
        onMoveBeat={onMoveBeat}
      />
    </div>
  );
}

function FileModal({
  open,
  files,
  selectedPath,
  onClose,
  onSelect,
}: {
  open: boolean;
  files: EditorFileEntry[];
  selectedPath: string | null;
  onClose: () => void;
  onSelect: (relativePath: string) => void;
}) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) {
      setQuery("");
    }
  }, [open]);

  if (!open) {
    return null;
  }

  const filteredFiles = files.filter((file) => {
    const haystack =
      `${file.label} ${file.relativePath} ${file.kind}`.toLowerCase();
    return haystack.includes(query.toLowerCase());
  });

  return (
    <div
      className="editor-modal-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="editor-modal"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="editor-modal-head">
          <div>
            <div className="editor-panel-title">Files</div>
          </div>
          <Button tone="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
        <input
          className="editor-input"
          placeholder="Search files"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        <div className="editor-modal-grid">
          {FILE_KIND_ORDER.map((kind) => {
            const group = filteredFiles.filter((file) => file.kind === kind);
            if (group.length === 0) {
              return null;
            }
            return (
              <div key={kind} className="editor-modal-group">
                <div className="editor-modal-group-head">
                  <span>{formatTitle(kind)}</span>
                  <Badge
                    tone={
                      kind === "world"
                        ? "sand"
                        : kind === "unlock"
                          ? "grass"
                          : kind === "prefab"
                            ? "grass"
                            : "sky"
                    }
                  >
                    {group.length}
                  </Badge>
                </div>
                <div className="editor-modal-list">
                  {group.map((file) => (
                    <button
                      key={file.relativePath}
                      className="editor-modal-file"
                      data-active={file.relativePath === selectedPath}
                      onClick={() => onSelect(file.relativePath)}
                      type="button"
                    >
                      <strong>{file.label}</strong>
                      <small>{file.relativePath}</small>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function WorldSceneEditor({
  world,
  prefabLookup,
  assetLookup,
  assetBaseUrl,
  selectedKey,
  onSelectKey,
  zoom,
  onMovePlacement,
  onScalePlacement,
  onMoveNavigation,
  onCreatePlacement,
}: {
  world: WorldDefinition;
  prefabLookup: Map<string, PrefabDefinition>;
  assetLookup: Map<string, AssetManifestEntry>;
  assetBaseUrl: string | null;
  selectedKey: SelectionKey;
  onSelectKey: (key: SelectionKey) => void;
  zoom: number;
  onMovePlacement: (placementId: string, x: number, y: number) => void;
  onScalePlacement: (
    placementId: string,
    nextTransform: RenderTransformValues,
  ) => void;
  onMoveNavigation: (navigationId: string, x: number, y: number) => void;
  onCreatePlacement: (prefabId: string, x: number, y: number) => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const panMovedRef = useRef(false);
  const backgroundTextureUrl = resolveManagedAssetUrl(
    world.background.textureAssetKey,
    assetLookup,
    assetBaseUrl,
  );
  const backgroundTextureStyle = buildBackgroundTextureLayerStyle(
    backgroundTextureUrl,
    world.background.textureScale,
    world.width,
    world.height,
  );
  const [dragState, setDragState] = useState<
    | null
    | {
        entity: "placement" | "navigation";
        id: string;
        startPointer: { x: number; y: number };
        startValue: { x: number; y: number };
        minX: number;
        minY: number;
        maxX: number;
        maxY: number;
      }
    | {
        entity: "placement-scale";
        id: string;
        placementOrigin: { x: number; y: number };
        handleVector: { x: number; y: number };
        startMagnitude: number;
        signX: number;
        signY: number;
        rotationDeg: number;
      }
  >(null);
  const [panState, setPanState] = useState<null | {
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>(null);

  useEffect(() => {
    if (!dragState || !stageRef.current) {
      return;
    }

    const activeDrag = dragState;

    function handleMove(event: PointerEvent) {
      if (!stageRef.current) {
        return;
      }
      const point = getStagePoint(
        stageRef.current,
        event.clientX,
        event.clientY,
        world.width,
        world.height,
      );
      if (activeDrag.entity === "placement-scale") {
        const denominator =
          activeDrag.handleVector.x ** 2 + activeDrag.handleVector.y ** 2;
        if (denominator <= 0.0001) {
          return;
        }
        const pointerVector = {
          x: point.x - activeDrag.placementOrigin.x,
          y: point.y - activeDrag.placementOrigin.y,
        };
        const projectionRatio =
          (pointerVector.x * activeDrag.handleVector.x +
            pointerVector.y * activeDrag.handleVector.y) /
          denominator;
        const nextMagnitude = clamp(
          activeDrag.startMagnitude * projectionRatio,
          0.1,
          4,
        );
        onScalePlacement(activeDrag.id, {
          scaleX: activeDrag.signX * nextMagnitude,
          scaleY: activeDrag.signY * nextMagnitude,
          rotationDeg: activeDrag.rotationDeg,
        });
        return;
      }
      const nextX = clamp(
        activeDrag.startValue.x + (point.x - activeDrag.startPointer.x),
        activeDrag.minX,
        activeDrag.maxX,
      );
      const nextY = clamp(
        activeDrag.startValue.y + (point.y - activeDrag.startPointer.y),
        activeDrag.minY,
        activeDrag.maxY,
      );
      if (activeDrag.entity === "placement") {
        onMovePlacement(activeDrag.id, nextX, nextY);
      } else {
        onMoveNavigation(activeDrag.id, nextX, nextY);
      }
    }

    function handleUp() {
      setDragState(null);
    }

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [
    dragState,
    onMoveNavigation,
    onMovePlacement,
    onScalePlacement,
    world.height,
    world.width,
  ]);

  function placePrefab(prefabId: string, clientX: number, clientY: number) {
    if (!stageRef.current) {
      return;
    }
    const prefab = prefabLookup.get(prefabId) ?? null;
    const placement = createWorldPlacement(prefab, []);
    const resolvedPlacementObject = getResolvedPlacementObject(
      placement,
      prefab,
    );
    const point = getStagePoint(
      stageRef.current,
      clientX,
      clientY,
      world.width,
      world.height,
    );
    const size = placementSize(placement, prefab);
    const bounds = getPlacementBounds(
      resolvedPlacementObject,
      world.width,
      world.height,
    );
    onCreatePlacement(
      prefabId,
      clamp(point.x - Math.round(size.width / 2), bounds.minX, bounds.maxX),
      clamp(point.y - Math.round(size.height / 2), bounds.minY, bounds.maxY),
    );
  }

  return (
    <div className="editor-scene-shell">
      <div ref={viewportRef} className="editor-scene-viewport">
        <div
          className="editor-scene-sizer"
          style={{
            width: `${world.width * zoom}px`,
            height: `${world.height * zoom}px`,
          }}
        >
          <div
            ref={stageRef}
            className="editor-scene-world"
            style={{
              width: `${world.width}px`,
              height: `${world.height}px`,
              transform: `scale(${zoom})`,
              background: world.background.color,
              cursor: panState ? "grabbing" : "grab",
            }}
            onClick={() => {
              if (panMovedRef.current) {
                panMovedRef.current = false;
                return;
              }
              onSelectKey("world:root");
            }}
            onPointerDown={(event) => {
              if (
                event.target !== event.currentTarget ||
                !viewportRef.current
              ) {
                return;
              }
              panMovedRef.current = false;
              event.currentTarget.setPointerCapture(event.pointerId);
              setPanState({
                pointerId: event.pointerId,
                startX: event.clientX,
                startY: event.clientY,
                scrollLeft: viewportRef.current.scrollLeft,
                scrollTop: viewportRef.current.scrollTop,
              });
            }}
            onPointerMove={(event) => {
              if (
                !panState ||
                panState.pointerId !== event.pointerId ||
                !viewportRef.current
              ) {
                return;
              }
              const deltaX = event.clientX - panState.startX;
              const deltaY = event.clientY - panState.startY;
              if (Math.abs(deltaX) > 4 || Math.abs(deltaY) > 4) {
                panMovedRef.current = true;
              }
              viewportRef.current.scrollLeft = panState.scrollLeft - deltaX;
              viewportRef.current.scrollTop = panState.scrollTop - deltaY;
            }}
            onPointerUp={(event) => {
              if (panState?.pointerId !== event.pointerId) {
                return;
              }
              event.currentTarget.releasePointerCapture(event.pointerId);
              setPanState(null);
            }}
            onPointerCancel={() => setPanState(null)}
            onDragOver={(event) => {
              if (
                event.dataTransfer.types.includes("application/x-prefab-id")
              ) {
                event.preventDefault();
                event.dataTransfer.dropEffect = "copy";
              }
            }}
            onDrop={(event) => {
              const prefabId = event.dataTransfer.getData(
                "application/x-prefab-id",
              );
              if (!prefabId) {
                return;
              }
              event.preventDefault();
              placePrefab(prefabId, event.clientX, event.clientY);
            }}
          >
            {backgroundTextureStyle ? (
              <div
                className="editor-scene-background-texture"
                style={backgroundTextureStyle}
              />
            ) : null}

            {world.placements.map((placement) => {
              const prefab = prefabLookup.get(placement.prefabId) ?? null;
              const resolvedPlacementObject = getResolvedPlacementObject(
                placement,
                prefab,
              );
              const size = {
                width: resolvedPlacementObject.width,
                height: resolvedPlacementObject.height,
              };
              const label = objectLabel(resolvedPlacementObject);
              const hint = objectHint(resolvedPlacementObject) ?? "Object";
              const showSurfaceText = !worldObjectUsesImageSurface(
                resolvedPlacementObject,
              );
              const surfaceTransformStyle = objectSurfaceTransformStyle(
                resolvedPlacementObject,
              );
              const contentTransformStyle = objectContentTransformStyle(
                resolvedPlacementObject,
              );
              const placementBounds = getPlacementBounds(
                resolvedPlacementObject,
                world.width,
                world.height,
              );
              const placementSelectionKey = `world:placement:${placement.id}`;
              const isSelected = selectedKey === placementSelectionKey;
              const renderTransform = getWorldObjectRenderTransform(
                resolvedPlacementObject,
              );
              const footprintBounds = getWorldObjectFootprintBoundsAtPosition(
                resolvedPlacementObject,
                {
                  x: placement.x,
                  y: placement.y,
                },
              );
              const uniformScaleMagnitude = getApproximateUniformScaleMagnitude(
                resolvedPlacementObject,
              );
              const scaleHandleVector = {
                x: footprintBounds.right - placement.x,
                y: footprintBounds.bottom - placement.y,
              };
              return (
                <div key={placement.id}>
                  <button
                    aria-label={label}
                    className="editor-scene-object"
                    data-active={isSelected}
                    data-image-surface={showSurfaceText ? "false" : "true"}
                    style={{
                      left: `${placement.x}px`,
                      top: `${placement.y}px`,
                      width: `${size.width}px`,
                      height: `${size.height}px`,
                      ...prefabSurfaceStyle(prefab, assetLookup, assetBaseUrl),
                      ...surfaceTransformStyle,
                    }}
                    title={hint ? `${label} - ${hint}` : label}
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelectKey(placementSelectionKey);
                    }}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      const point = getStagePoint(
                        stageRef.current!,
                        event.clientX,
                        event.clientY,
                        world.width,
                        world.height,
                      );
                      onSelectKey(placementSelectionKey);
                      setDragState({
                        entity: "placement",
                        id: placement.id,
                        startPointer: point,
                        startValue: { x: placement.x, y: placement.y },
                        minX: placementBounds.minX,
                        minY: placementBounds.minY,
                        maxX: placementBounds.maxX,
                        maxY: placementBounds.maxY,
                      });
                    }}
                    type="button"
                  >
                    {showSurfaceText ? (
                      <div
                        style={{
                          display: "grid",
                          gap: 4,
                          justifyItems: "start",
                          ...contentTransformStyle,
                        }}
                      >
                        <strong>{label}</strong>
                        <small>{hint}</small>
                      </div>
                    ) : null}
                  </button>
                  {isSelected ? (
                    <div
                      className="editor-scene-scale-handle"
                      style={{
                        left: `${footprintBounds.right}px`,
                        top: `${footprintBounds.bottom}px`,
                      }}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        onSelectKey(placementSelectionKey);
                        setDragState({
                          entity: "placement-scale",
                          id: placement.id,
                          placementOrigin: { x: placement.x, y: placement.y },
                          handleVector: scaleHandleVector,
                          startMagnitude: uniformScaleMagnitude,
                          signX: getRenderScaleSign(renderTransform.scaleX),
                          signY: getRenderScaleSign(renderTransform.scaleY),
                          rotationDeg: renderTransform.rotationDeg,
                        });
                      }}
                      role="presentation"
                      title="Drag to scale uniformly"
                    />
                  ) : null}
                </div>
              );
            })}

            {world.navigation.map((link) => (
              <button
                key={link.id}
                className="editor-scene-link"
                data-active={selectedKey === `world:navigation:${link.id}`}
                style={{ left: `${link.x}px`, top: `${link.y}px` }}
                onClick={(event) => {
                  event.stopPropagation();
                  onSelectKey(`world:navigation:${link.id}`);
                }}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  const point = getStagePoint(
                    stageRef.current!,
                    event.clientX,
                    event.clientY,
                    world.width,
                    world.height,
                  );
                  onSelectKey(`world:navigation:${link.id}`);
                  setDragState({
                    entity: "navigation",
                    id: link.id,
                    startPointer: point,
                    startValue: { x: link.x, y: link.y },
                    minX: 0,
                    minY: 0,
                    maxX: world.width,
                    maxY: world.height,
                  });
                }}
                type="button"
              >
                {link.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function MapSceneEditor({
  map,
  selectedKey,
  onSelectKey,
  zoom,
  onZoomChange,
  onMoveNode,
}: {
  map: MapDefinition;
  selectedKey: SelectionKey;
  onSelectKey: (key: SelectionKey) => void;
  zoom: number;
  onZoomChange: (value: number) => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [dragState, setDragState] = useState<null | {
    id: string;
    startPointer: { x: number; y: number };
    startValue: { x: number; y: number };
    width: number;
    height: number;
  }>(null);
  const sceneWidth = Math.max(360, ...map.nodes.map((node) => node.x + 80));
  const sceneHeight = Math.max(240, ...map.nodes.map((node) => node.y + 80));

  useEffect(() => {
    if (!dragState || !stageRef.current) {
      return;
    }

    const activeDrag = dragState;

    function handleMove(event: PointerEvent) {
      if (!stageRef.current) {
        return;
      }
      const point = getStagePoint(
        stageRef.current,
        event.clientX,
        event.clientY,
        sceneWidth,
        sceneHeight,
      );
      const nextX = clamp(
        activeDrag.startValue.x + (point.x - activeDrag.startPointer.x),
        24,
        sceneWidth - 24,
      );
      const nextY = clamp(
        activeDrag.startValue.y + (point.y - activeDrag.startPointer.y),
        24,
        sceneHeight - 24,
      );
      onMoveNode(activeDrag.id, nextX, nextY);
    }

    function handleUp() {
      setDragState(null);
    }

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [dragState, onMoveNode, sceneHeight, sceneWidth]);

  return (
    <div className="editor-scene-shell">
      <div className="editor-scene-toolbar editor-scene-toolbar-actions-only">
        <div className="editor-scene-actions">
          <Button
            tone={selectedKey === "map:root" ? "secondary" : "ghost"}
            onClick={() => onSelectKey("map:root")}
          >
            Map settings
          </Button>
          <label className="editor-zoom">
            <span>Zoom</span>
            <input
              type="range"
              min="0.65"
              max="1.4"
              step="0.05"
              value={zoom}
              onChange={(event) =>
                onZoomChange(Number(event.currentTarget.value))
              }
            />
            <strong>{Math.round(zoom * 100)}%</strong>
          </label>
        </div>
      </div>

      <div className="editor-scene-viewport">
        <div
          className="editor-scene-sizer"
          style={{
            width: `${sceneWidth * zoom}px`,
            height: `${sceneHeight * zoom}px`,
          }}
        >
          <div
            ref={stageRef}
            className="editor-map-stage"
            style={{
              width: `${sceneWidth}px`,
              height: `${sceneHeight}px`,
              transform: `scale(${zoom})`,
            }}
            onClick={() => onSelectKey("map:root")}
          >
            {map.nodes.map((node) => (
              <button
                key={node.id}
                className="editor-map-node"
                data-active={selectedKey === `map:node:${node.id}`}
                style={{ left: `${node.x}px`, top: `${node.y}px` }}
                onClick={(event) => {
                  event.stopPropagation();
                  onSelectKey(`map:node:${node.id}`);
                }}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  const point = getStagePoint(
                    stageRef.current!,
                    event.clientX,
                    event.clientY,
                    sceneWidth,
                    sceneHeight,
                  );
                  onSelectKey(`map:node:${node.id}`);
                  setDragState({
                    id: node.id,
                    startPointer: point,
                    startValue: { x: node.x, y: node.y },
                    width: sceneWidth,
                    height: sceneHeight,
                  });
                }}
                type="button"
              >
                <strong>{node.label}</strong>
                <small>{node.worldId}</small>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function LogicTriggerEditor({
  trigger,
  unlockOptions,
  onChange,
}: {
  trigger: BehaviorTrigger;
  unlockOptions: Array<{ value: string; label: string }>;
  onChange: (trigger: BehaviorTrigger) => void;
}) {
  const effectiveUnlockOptions =
    trigger.type === "unlock_granted" &&
    !unlockOptions.some((option) => option.value === trigger.unlockDefinitionId)
      ? [
          ...unlockOptions,
          {
            value: trigger.unlockDefinitionId,
            label: trigger.unlockDefinitionId,
          },
        ]
      : unlockOptions;

  return (
    <div className="editor-stack-tight">
      <SelectField
        label="Trigger"
        value={trigger.type}
        onChange={(value) =>
          onChange(
            createBehaviorTrigger(
              value as (typeof logicTriggerTypeOptions)[number],
            ),
          )
        }
        options={logicTriggerTypeOptions.map((option) => ({
          value: option,
          label: formatTitle(option),
        }))}
      />
      {trigger.type === "tap" ? (
        <div className="editor-inline-card-copy">Uses this object.</div>
      ) : null}
      {trigger.type === "unlock_granted" ? (
        <SelectField
          label="Unlock"
          value={trigger.unlockDefinitionId}
          onChange={(value) =>
            onChange({ ...trigger, unlockDefinitionId: value })
          }
          options={effectiveUnlockOptions}
        />
      ) : null}
      {trigger.type === "item_used" ? (
        <TextField
          label="Item id"
          value={trigger.itemId ?? ""}
          hint="Blank = any item."
          onChange={(value) =>
            onChange({ ...trigger, itemId: value.trim() ? value : null })
          }
        />
      ) : null}
      {trigger.type === "state_changed" ? (
        <div className="editor-stack-tight">
          <TextField
            label="Target"
            value={trigger.targetId ?? ""}
            hint="Blank = this object."
            onChange={(value) =>
              onChange({ ...trigger, targetId: value.trim() ? value : null })
            }
          />
          <div className="editor-two-column">
            <TextField
              label="State"
              value={trigger.stateKey}
              onChange={(value) => onChange({ ...trigger, stateKey: value })}
            />
            <TextField
              label="Equals"
              value={trigger.equals}
              onChange={(value) => onChange({ ...trigger, equals: value })}
            />
          </div>
        </div>
      ) : null}
      {trigger.type === "mini_game_completed" ? (
        <TextField
          label="Mini-game id"
          value={trigger.miniGameId}
          onChange={(value) => onChange({ ...trigger, miniGameId: value })}
        />
      ) : null}
    </div>
  );
}

function LogicConditionEditor({
  condition,
  unlockOptions,
  onChange,
  onDelete,
}: {
  condition: LogicCondition;
  unlockOptions: Array<{ value: string; label: string }>;
  onChange: (condition: LogicCondition) => void;
  onDelete: () => void;
}) {
  const effectiveUnlockOptions =
    condition.type === "unlock_granted" ||
    condition.type === "unlock_not_granted"
      ? unlockOptions.some(
          (option) => option.value === condition.unlockDefinitionId,
        )
        ? unlockOptions
        : [
            ...unlockOptions,
            {
              value: condition.unlockDefinitionId,
              label: condition.unlockDefinitionId,
            },
          ]
      : unlockOptions;

  return (
    <div className="editor-inline-card">
      <div className="editor-inline-card-head">
        <div className="editor-inline-card-title">Condition</div>
        <Button tone="ghost" onClick={onDelete}>
          Remove
        </Button>
      </div>
      <SelectField
        label="Type"
        value={condition.type}
        onChange={(value) =>
          onChange(
            createLogicCondition(
              value as (typeof logicConditionTypeOptions)[number],
            ),
          )
        }
        options={logicConditionTypeOptions.map((option) => ({
          value: option,
          label: formatTitle(option),
        }))}
      />
      {condition.type === "state_equals" ? (
        <div className="editor-stack-tight">
          <TextField
            label="Target"
            value={condition.targetId ?? ""}
            hint="Blank = this object."
            onChange={(value) =>
              onChange({
                ...condition,
                targetId: value.trim() ? value : null,
              })
            }
          />
          <div className="editor-two-column">
            <TextField
              label="State"
              value={condition.stateKey}
              onChange={(value) => onChange({ ...condition, stateKey: value })}
            />
            <TextField
              label="Value"
              value={condition.value}
              onChange={(value) => onChange({ ...condition, value })}
            />
          </div>
        </div>
      ) : null}
      {condition.type === "unlock_granted" ||
      condition.type === "unlock_not_granted" ? (
        <SelectField
          label="Unlock"
          value={condition.unlockDefinitionId}
          onChange={(value) =>
            onChange({ ...condition, unlockDefinitionId: value })
          }
          options={effectiveUnlockOptions}
        />
      ) : null}
      {condition.type === "has_item" ? (
        <TextField
          label="Item id"
          value={condition.itemId}
          onChange={(value) => onChange({ ...condition, itemId: value })}
        />
      ) : null}
      {condition.type === "scope_matches" ? (
        <SelectField
          label="Scope"
          value={condition.scopeType}
          onChange={(value) =>
            onChange({
              ...condition,
              scopeType: value as (typeof scopeTypeOptions)[number],
            })
          }
          options={scopeTypeOptions.map((option) => ({
            value: option,
            label: formatTitle(option),
          }))}
        />
      ) : null}
    </div>
  );
}

function LogicActionEditor({
  action,
  onChange,
  onDelete,
}: {
  action: LogicAction;
  onChange: (action: LogicAction) => void;
  onDelete: () => void;
}) {
  return (
    <div className="editor-inline-card">
      <div className="editor-inline-card-head">
        <div className="editor-inline-card-title">Action</div>
        <Button tone="ghost" onClick={onDelete}>
          Remove
        </Button>
      </div>
      <SelectField
        label="Type"
        value={action.type}
        onChange={(value) =>
          onChange(
            createLogicAction(value as (typeof logicActionTypeOptions)[number]),
          )
        }
        options={logicActionTypeOptions.map((option) => ({
          value: option,
          label: formatTitle(option),
        }))}
      />
      {action.type === "set_state" ? (
        <div className="editor-stack-tight">
          <TextField
            label="Target"
            value={action.targetId ?? ""}
            hint="Blank = this object."
            onChange={(value) =>
              onChange({ ...action, targetId: value.trim() ? value : null })
            }
          />
          <div className="editor-two-column">
            <TextField
              label="State"
              value={action.stateKey}
              onChange={(value) => onChange({ ...action, stateKey: value })}
            />
            <TextField
              label="Value"
              value={action.value}
              onChange={(value) => onChange({ ...action, value })}
            />
          </div>
        </div>
      ) : null}
      {action.type === "toggle_state" ? (
        <div className="editor-stack-tight">
          <TextField
            label="Target"
            value={action.targetId ?? ""}
            hint="Blank = this object."
            onChange={(value) =>
              onChange({ ...action, targetId: value.trim() ? value : null })
            }
          />
          <div className="editor-two-column">
            <TextField
              label="State"
              value={action.stateKey}
              onChange={(value) => onChange({ ...action, stateKey: value })}
            />
            <TextField
              label="On value"
              value={action.onValue}
              onChange={(value) => onChange({ ...action, onValue: value })}
            />
            <TextField
              label="Off value"
              value={action.offValue}
              onChange={(value) => onChange({ ...action, offValue: value })}
            />
          </div>
        </div>
      ) : null}
      {action.type === "reveal_object" || action.type === "hide_object" ? (
        <TextField
          label="Target"
          value={action.targetId}
          onChange={(value) => onChange({ ...action, targetId: value })}
        />
      ) : null}
      {action.type === "move_object" ? (
        <div className="editor-stack-tight">
          <TextField
            label="Target"
            value={action.targetId}
            onChange={(value) => onChange({ ...action, targetId: value })}
          />
          <TextField
            label="Point key"
            value={action.pointKey ?? ""}
            onChange={(value) =>
              onChange({ ...action, pointKey: value || null })
            }
          />
          <div className="editor-two-column">
            <NullableNumberField
              label="X"
              value={action.x}
              onChange={(value) => onChange({ ...action, x: value })}
            />
            <NullableNumberField
              label="Y"
              value={action.y}
              onChange={(value) => onChange({ ...action, y: value })}
            />
          </div>
        </div>
      ) : null}
      {action.type === "open_world" ? (
        <TextField
          label="World"
          value={action.targetWorldId}
          onChange={(value) => onChange({ ...action, targetWorldId: value })}
        />
      ) : null}
      {action.type === "grant_item" ? (
        <div className="editor-two-column">
          <TextField
            label="Item id"
            value={action.itemId}
            onChange={(value) => onChange({ ...action, itemId: value })}
          />
          <TextField
            label="Label"
            value={action.label}
            onChange={(value) => onChange({ ...action, label: value })}
          />
        </div>
      ) : null}
      {action.type === "consume_item" ? (
        <TextField
          label="Item id"
          value={action.itemId}
          onChange={(value) => onChange({ ...action, itemId: value })}
        />
      ) : null}
      {action.type === "show_line" ? (
        <TextAreaField
          label="Text"
          value={action.text}
          onChange={(value) => onChange({ ...action, text: value })}
          rows={3}
        />
      ) : null}
      {action.type === "play_animation" ? (
        <TextField
          label="Animation key"
          value={action.animationKey}
          onChange={(value) => onChange({ ...action, animationKey: value })}
        />
      ) : null}
      {action.type === "play_audio" ? (
        <TextField
          label="Cue key"
          value={action.cueKey}
          onChange={(value) => onChange({ ...action, cueKey: value })}
        />
      ) : null}
      {action.type === "launch_mini_game" ? (
        <div className="editor-two-column">
          <TextField
            label="Mini-game id"
            value={action.miniGameId}
            onChange={(value) => onChange({ ...action, miniGameId: value })}
          />
          <TextField
            label="Label"
            value={action.label}
            onChange={(value) => onChange({ ...action, label: value })}
          />
        </div>
      ) : null}
    </div>
  );
}

function BehaviorFields({
  rule,
  unlockOptions,
  onChange,
}: {
  rule: BehaviorComponent;
  unlockOptions: Array<{ value: string; label: string }>;
  onChange: (rule: BehaviorComponent) => void;
}) {
  return (
    <>
      <TextField
        label="ID"
        value={rule.id}
        onChange={(value) => onChange({ ...rule, id: value })}
      />

      <LogicTriggerEditor
        trigger={rule.trigger}
        unlockOptions={unlockOptions}
        onChange={(trigger) => onChange({ ...rule, trigger })}
      />

      <div className="editor-stack-tight">
        <div className="editor-section-head">
          <div>
            <div className="editor-label">Conditions</div>
            <div className="editor-inline-card-copy">Run only if true.</div>
          </div>
          <Button
            tone="ghost"
            onClick={() =>
              onChange({
                ...rule,
                conditions: [
                  ...rule.conditions,
                  createLogicCondition("always"),
                ],
              })
            }
          >
            Add condition
          </Button>
        </div>
        {rule.conditions.map((condition, index) => (
          <LogicConditionEditor
            key={`${condition.type}-${index}`}
            condition={condition}
            unlockOptions={unlockOptions}
            onChange={(nextCondition) =>
              onChange({
                ...rule,
                conditions: rule.conditions.map((item, itemIndex) =>
                  itemIndex === index ? nextCondition : item,
                ),
              })
            }
            onDelete={() =>
              onChange({
                ...rule,
                conditions: rule.conditions.filter(
                  (_, itemIndex) => itemIndex !== index,
                ),
              })
            }
          />
        ))}
      </div>

      <div className="editor-stack-tight">
        <div className="editor-section-head">
          <div>
            <div className="editor-label">Actions</div>
            <div className="editor-inline-card-copy">Run when triggered.</div>
          </div>
          <Button
            tone="ghost"
            onClick={() =>
              onChange({
                ...rule,
                actions: [...rule.actions, createLogicAction("show_line")],
              })
            }
          >
            Add action
          </Button>
        </div>
        {rule.actions.map((action, index) => (
          <LogicActionEditor
            key={`${action.type}-${index}`}
            action={action}
            onChange={(nextAction) =>
              onChange({
                ...rule,
                actions: rule.actions.map((item, itemIndex) =>
                  itemIndex === index ? nextAction : item,
                ),
              })
            }
            onDelete={() =>
              onChange({
                ...rule,
                actions: rule.actions.filter(
                  (_, itemIndex) => itemIndex !== index,
                ),
              })
            }
          />
        ))}
      </div>
    </>
  );
}

function BehaviorEditor({
  rule,
  unlockOptions,
  onChange,
  onDelete,
}: {
  rule: BehaviorComponent;
  unlockOptions: Array<{ value: string; label: string }>;
  onChange: (rule: BehaviorComponent) => void;
  onDelete: () => void;
}) {
  return (
    <div className="editor-stack">
      <div className="editor-inline-card-head">
        <div>
          <div className="editor-inline-card-title">Behavior</div>
          <p className="editor-inline-card-copy">
            {describeTrigger(rule.trigger)}
          </p>
        </div>
        <Button tone="ghost" onClick={onDelete}>
          Delete
        </Button>
      </div>
      <BehaviorFields
        rule={rule}
        unlockOptions={unlockOptions}
        onChange={onChange}
      />
    </div>
  );
}

function CollisionComponentPreview({
  authoredCollision,
  collision,
  sprite,
  objectWidth,
  objectHeight,
  assetLookup,
  assetBaseUrl,
  onChange,
}: {
  authoredCollision: CollisionPrefabComponent;
  collision: Extract<
    ReturnType<typeof getResolvedPrefabComponents>[number],
    { type: "collision" }
  >;
  sprite: Extract<
    ReturnType<typeof getResolvedPrefabComponents>[number],
    { type: "sprite" }
  > | null;
  objectWidth: number;
  objectHeight: number;
  assetLookup: Map<string, AssetManifestEntry>;
  assetBaseUrl: string | null;
  onChange: (component: CollisionPrefabComponent) => void;
}) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [dragEdge, setDragEdge] = useState<CollisionPreviewEdge | null>(null);
  const imageUrl =
    sprite?.asset.kind === "image"
      ? resolveAssetUrl(sprite.asset, assetLookup, assetBaseUrl)
      : null;
  const spriteSurfaceStyle = sprite
    ? buildAssetSurfaceStyle(sprite.asset, assetLookup, assetBaseUrl, "#F5F3EA")
    : { backgroundColor: "#F5F3EA" };
  const collisionLeft = collision.insetLeft - collision.margin;
  const collisionTop = collision.insetTop - collision.margin;
  const collisionRight = objectWidth - collision.insetRight + collision.margin;
  const collisionBottom =
    objectHeight - collision.insetBottom + collision.margin;
  const previewMinX = Math.min(0, collisionLeft);
  const previewMinY = Math.min(0, collisionTop);
  const previewMaxX = Math.max(objectWidth, collisionRight);
  const previewMaxY = Math.max(objectHeight, collisionBottom);
  const previewWidth = Math.max(1, previewMaxX - previewMinX);
  const previewHeight = Math.max(1, previewMaxY - previewMinY);
  const previewScale = Math.min(220 / previewWidth, 180 / previewHeight, 1.75);
  const previewBoundsLeft = (collisionLeft - previewMinX) * previewScale;
  const previewBoundsTop = (collisionTop - previewMinY) * previewScale;
  const previewBoundsWidth = Math.max(
    2,
    (collisionRight - collisionLeft) * previewScale,
  );
  const previewBoundsHeight = Math.max(
    2,
    (collisionBottom - collisionTop) * previewScale,
  );
  const edgeHitSize = 12;
  const editableEdges: Record<CollisionPreviewEdge, boolean> = {
    top: !isParameterBinding(authoredCollision.insetTop),
    right: !isParameterBinding(authoredCollision.insetRight),
    bottom: !isParameterBinding(authoredCollision.insetBottom),
    left: !isParameterBinding(authoredCollision.insetLeft),
  };
  const hasReadOnlyEdges = Object.values(editableEdges).some(
    (isEditable) => !isEditable,
  );

  useEffect(() => {
    if (!dragEdge) {
      return;
    }

    function handleMove(event: PointerEvent) {
      if (!frameRef.current) {
        return;
      }

      const frameRect = frameRef.current.getBoundingClientRect();
      const localX = event.clientX - frameRect.left;
      const localY = event.clientY - frameRect.top;
      const objectX = localX / previewScale + previewMinX;
      const objectY = localY / previewScale + previewMinY;
      const minCollisionSize = 1;

      if (dragEdge === "top" && editableEdges.top) {
        const nextEdge = clamp(
          objectY,
          -collision.margin,
          collisionBottom - minCollisionSize,
        );
        onChange({
          ...authoredCollision,
          insetTop: Math.max(0, Math.round(nextEdge + collision.margin)),
        });
        return;
      }

      if (dragEdge === "right" && editableEdges.right) {
        const nextEdge = clamp(
          objectX,
          collisionLeft + minCollisionSize,
          objectWidth + collision.margin,
        );
        onChange({
          ...authoredCollision,
          insetRight: Math.max(
            0,
            Math.round(objectWidth + collision.margin - nextEdge),
          ),
        });
        return;
      }

      if (dragEdge === "bottom" && editableEdges.bottom) {
        const nextEdge = clamp(
          objectY,
          collisionTop + minCollisionSize,
          objectHeight + collision.margin,
        );
        onChange({
          ...authoredCollision,
          insetBottom: Math.max(
            0,
            Math.round(objectHeight + collision.margin - nextEdge),
          ),
        });
        return;
      }

      if (dragEdge === "left" && editableEdges.left) {
        const nextEdge = clamp(
          objectX,
          -collision.margin,
          collisionRight - minCollisionSize,
        );
        onChange({
          ...authoredCollision,
          insetLeft: Math.max(0, Math.round(nextEdge + collision.margin)),
        });
      }
    }

    function handleUp() {
      setDragEdge(null);
    }

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [
    authoredCollision,
    collision.margin,
    collisionBottom,
    collisionLeft,
    collisionRight,
    collisionTop,
    dragEdge,
    editableEdges,
    objectHeight,
    objectWidth,
    onChange,
    previewMinX,
    previewMinY,
    previewScale,
  ]);

  return (
    <div className="editor-inline-card">
      <div className="editor-inline-card-head">
        <div>
          <div className="editor-inline-card-title">Solid bounds preview</div>
          <p className="editor-inline-card-copy">
            Drag the green outline to adjust insets.
          </p>
        </div>
      </div>
      <div className="editor-collision-preview-stage">
        <div
          ref={frameRef}
          className="editor-collision-preview-frame"
          style={{
            width: `${previewWidth * previewScale}px`,
            height: `${previewHeight * previewScale}px`,
          }}
        >
          <div
            className="editor-collision-preview-sprite"
            style={{
              left: `${-previewMinX * previewScale}px`,
              top: `${-previewMinY * previewScale}px`,
              width: `${objectWidth * previewScale}px`,
              height: `${objectHeight * previewScale}px`,
              ...spriteSurfaceStyle,
            }}
          >
            {imageUrl ? (
              <img
                alt={sprite?.asset.assetKey ?? "Collision preview"}
                className="editor-collision-preview-image"
                src={imageUrl}
              />
            ) : null}
          </div>
          <div
            className="editor-collision-preview-bounds"
            style={{
              left: `${previewBoundsLeft}px`,
              top: `${previewBoundsTop}px`,
              width: `${previewBoundsWidth}px`,
              height: `${previewBoundsHeight}px`,
            }}
          />
          {(
            [
              {
                edge: "top" as const,
                label: "Adjust top inset",
                style: {
                  left: `${previewBoundsLeft}px`,
                  top: `${previewBoundsTop - edgeHitSize / 2}px`,
                  width: `${previewBoundsWidth}px`,
                  height: `${edgeHitSize}px`,
                },
              },
              {
                edge: "right" as const,
                label: "Adjust right inset",
                style: {
                  left: `${previewBoundsLeft + previewBoundsWidth - edgeHitSize / 2}px`,
                  top: `${previewBoundsTop}px`,
                  width: `${edgeHitSize}px`,
                  height: `${previewBoundsHeight}px`,
                },
              },
              {
                edge: "bottom" as const,
                label: "Adjust bottom inset",
                style: {
                  left: `${previewBoundsLeft}px`,
                  top: `${previewBoundsTop + previewBoundsHeight - edgeHitSize / 2}px`,
                  width: `${previewBoundsWidth}px`,
                  height: `${edgeHitSize}px`,
                },
              },
              {
                edge: "left" as const,
                label: "Adjust left inset",
                style: {
                  left: `${previewBoundsLeft - edgeHitSize / 2}px`,
                  top: `${previewBoundsTop}px`,
                  width: `${edgeHitSize}px`,
                  height: `${previewBoundsHeight}px`,
                },
              },
            ] satisfies Array<{
              edge: CollisionPreviewEdge;
              label: string;
              style: CSSProperties;
            }>
          ).map(({ edge, label, style }) => (
            <button
              key={edge}
              aria-label={label}
              className="editor-collision-preview-edge"
              data-edge={edge}
              disabled={!editableEdges[edge]}
              onPointerDown={(event) => {
                if (!editableEdges[edge]) {
                  return;
                }
                event.preventDefault();
                event.stopPropagation();
                setDragEdge(edge);
              }}
              style={style}
              title={
                editableEdges[edge]
                  ? label
                  : "Bound inset values can only be edited from the field below."
              }
              type="button"
            />
          ))}
        </div>
      </div>
      <div className="editor-inline-card-copy">
        Uses prefab size {formatEditorNumber(objectWidth)} x{" "}
        {formatEditorNumber(objectHeight)}.
      </div>
      {hasReadOnlyEdges ? (
        <div className="editor-inline-card-copy">
          Bound inset values stay read-only here.
        </div>
      ) : null}
    </div>
  );
}

function PrefabComponentEditor({
  component,
  parameters,
  resolvedPrefabComponents,
  prefabDefaultSize,
  unlockOptions,
  assetLookup,
  assetBaseUrl,
  managedAssets,
  onChange,
  onDelete,
}: {
  component: PrefabComponent;
  parameters: ParameterDefinition[];
  resolvedPrefabComponents: ReturnType<typeof getResolvedPrefabComponents>;
  prefabDefaultSize: { width: number; height: number };
  unlockOptions: Array<{ value: string; label: string }>;
  assetLookup: Map<string, AssetManifestEntry>;
  assetBaseUrl: string | null;
  managedAssets: ManagedAssetCatalogEntry[];
  onChange: (component: PrefabComponent) => void;
  onDelete: () => void;
}) {
  const [isExpanded, setIsExpanded] = useState(true);
  const resolvedComponent = resolveParameterBindings(
    component,
    buildParameterDefaults(parameters),
  );
  const resolvedSprite =
    resolvedComponent.type === "sprite" ? resolvedComponent : null;
  const resolvedCollision =
    resolvedComponent.type === "collision" ? resolvedComponent : null;
  const resolvedPrefabSprite =
    resolvedPrefabComponents.find(
      (
        prefabComponent,
      ): prefabComponent is (typeof resolvedPrefabComponents)[number] & {
        type: "sprite";
      } => prefabComponent.type === "sprite",
    ) ?? null;
  const componentLabel = describeComponent(component);
  const spritePreviewUrl = resolvedSprite
    ? resolveAssetUrl(resolvedSprite.asset, assetLookup, assetBaseUrl)
    : null;
  const spriteAssetEntry =
    resolvedSprite && typeof resolvedSprite.asset.assetKey === "string"
      ? (assetLookup.get(resolvedSprite.asset.assetKey) ?? null)
      : null;
  const availableImageAssets = managedAssets.filter(isManagedImageAsset);
  const availableRiveAssets = managedAssets.filter(isManagedRiveAsset);

  return (
    <div className="editor-stack editor-component-card">
      <div className="editor-component-card-head">
        <button
          type="button"
          className="editor-component-toggle"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((value) => !value)}
        >
          <span className="editor-component-toggle-text">{componentLabel}</span>
          <span className="editor-component-toggle-glyph" aria-hidden="true">
            {isExpanded ? "\u2212" : "+"}
          </span>
        </button>
        {isExpanded ? (
          <Button tone="ghost" onClick={onDelete}>
            Remove
          </Button>
        ) : null}
      </div>

      {isExpanded ? (
        <>
          <SelectField
            label="Type"
            value={component.type}
            onChange={(value) => {
              const nextComponent = createPrefabComponent(
                value as (typeof prefabComponentTypeOptions)[number],
              );
              onChange({ ...nextComponent, id: component.id });
            }}
            options={prefabComponentTypeOptions.map((option) => ({
              value: option,
              label: formatTitle(option),
            }))}
          />

          {component.type === "behavior" ? (
            <BehaviorFields
              rule={component}
              unlockOptions={unlockOptions}
              onChange={(nextComponent) => onChange(nextComponent)}
            />
          ) : null}

          {component.type === "sprite" ? (
            <div className="editor-stack-tight">
              <div className="editor-two-column">
                {component.asset.kind === "image" ? (
                  <BindableManagedAssetField
                    label="Image asset"
                    value={component.asset.assetKey}
                    onChange={(value) =>
                      onChange({
                        ...component,
                        asset: { ...component.asset, assetKey: value },
                      })
                    }
                    parameters={parameters}
                    assets={availableImageAssets}
                    hint="Select from synced repo assets or bind to an image parameter."
                    searchPlaceholder="Search synced images"
                    emptyLabel="Select an image asset"
                  />
                ) : (
                  <BindableTextField
                    label="Asset key"
                    value={component.asset.assetKey}
                    onChange={(value) =>
                      onChange({
                        ...component,
                        asset: { ...component.asset, assetKey: value },
                      })
                    }
                    parameters={parameters}
                  />
                )}
                <SelectField
                  label="Kind"
                  value={component.asset.kind}
                  onChange={(value) => {
                    const nextKind = value as "shape" | "image" | "pattern";
                    const nextColor =
                      nextKind === "image"
                        ? null
                        : component.asset.kind === "image" &&
                            component.asset.color === null
                          ? "#A2D2FF"
                          : component.asset.color;
                    onChange({
                      ...component,
                      asset: {
                        ...component.asset,
                        kind: nextKind,
                        color: nextColor,
                      },
                      text: nextKind === "image" ? null : component.text,
                    });
                  }}
                  options={[
                    { value: "shape", label: "Shape" },
                    { value: "image", label: "Image" },
                    { value: "pattern", label: "Pattern" },
                  ]}
                />
              </div>
              {component.asset.kind === "image" ? (
                <div className="editor-inline-card">
                  <div className="editor-inline-card-head">
                    <div>
                      <div className="editor-inline-card-title">Image</div>
                      <p className="editor-inline-card-copy">
                        Selected from synced repo assets.
                      </p>
                    </div>
                  </div>
                  {spritePreviewUrl ? (
                    <div className="editor-asset-preview">
                      <img
                        alt={
                          typeof resolvedSprite?.asset.assetKey === "string"
                            ? resolvedSprite.asset.assetKey
                            : "Sprite preview"
                        }
                        src={spritePreviewUrl}
                      />
                    </div>
                  ) : (
                    <div className="editor-source-note">
                      No synced image found for this key.
                    </div>
                  )}
                  <div className="editor-two-column">
                    <Field
                      label="Resolved URL"
                      hint={
                        spriteAssetEntry?.uploadedAt
                          ? `Uploaded ${new Date(spriteAssetEntry.uploadedAt).toLocaleString()}.`
                          : undefined
                      }
                    >
                      <input
                        className="editor-input"
                        readOnly
                        value={spritePreviewUrl ?? ""}
                      />
                    </Field>
                    <Field
                      label="Source file"
                      hint="Add files in the repo asset folder, then click Sync assets."
                    >
                      <input
                        className="editor-input"
                        readOnly
                        value={
                          availableImageAssets.find(
                            (asset) =>
                              typeof resolvedSprite?.asset.assetKey ===
                                "string" &&
                              asset.assetKey === resolvedSprite.asset.assetKey,
                          )?.relativePath ?? ""
                        }
                      />
                    </Field>
                  </div>
                </div>
              ) : null}
              <div className="editor-two-column">
                <BindableNumberField
                  label="Width"
                  value={component.width}
                  onChange={(value) => onChange({ ...component, width: value })}
                  parameters={parameters}
                  min={1}
                />
                <BindableNumberField
                  label="Height"
                  value={component.height}
                  onChange={(value) =>
                    onChange({ ...component, height: value })
                  }
                  parameters={parameters}
                  min={1}
                />
              </div>
              {component.asset.kind === "image" ? null : (
                <>
                  <BindableColorField
                    label="Color"
                    value={component.asset.color ?? "#A2D2FF"}
                    onChange={(value) =>
                      onChange({
                        ...component,
                        asset: { ...component.asset, color: value },
                      })
                    }
                    parameters={parameters}
                  />
                  <BindableTextField
                    label="Overlay text"
                    value={component.text}
                    onChange={(value) =>
                      onChange({ ...component, text: value })
                    }
                    parameters={parameters}
                    nullable
                  />
                </>
              )}
            </div>
          ) : null}

          {component.type === "label" ? (
            <div className="editor-two-column">
              <BindableTextField
                label="Text"
                value={component.text}
                onChange={(value) => onChange({ ...component, text: value })}
                parameters={parameters}
              />
              <BindableSelectField
                label="Tone"
                value={component.tone}
                onChange={(value) =>
                  onChange({
                    ...component,
                    tone: value,
                  })
                }
                parameters={parameters}
                options={[
                  { value: "soft", label: "Soft" },
                  { value: "highlight", label: "Highlight" },
                  { value: "warning", label: "Warning" },
                ]}
              />
            </div>
          ) : null}

          {component.type === "interaction_hotspot" ? (
            <BindableTextField
              label="Prompt"
              value={component.label}
              onChange={(value) => onChange({ ...component, label: value })}
              parameters={parameters}
            />
          ) : null}

          {component.type === "navigation_link" ? (
            <div className="editor-two-column">
              <BindableTextField
                label="World"
                value={component.targetWorldId}
                onChange={(value) =>
                  onChange({ ...component, targetWorldId: value })
                }
                parameters={parameters}
              />
              <BindableTextField
                label="Label"
                value={component.label}
                onChange={(value) => onChange({ ...component, label: value })}
                parameters={parameters}
              />
            </div>
          ) : null}

          {component.type === "rive_actor" ? (
            <div className="editor-stack-tight">
              <div className="editor-two-column">
                <BindableManagedAssetField
                  label="Rive asset"
                  value={component.assetKey}
                  onChange={(value) =>
                    onChange({ ...component, assetKey: value })
                  }
                  parameters={parameters}
                  assets={availableRiveAssets}
                  hint="Select from synced `.riv` assets or bind to an image parameter."
                  searchPlaceholder="Search synced Rive assets"
                  emptyLabel="Select a Rive asset"
                />
                <BindableTextField
                  label="Label"
                  value={component.label}
                  onChange={(value) => onChange({ ...component, label: value })}
                  parameters={parameters}
                  nullable
                />
              </div>
              <div className="editor-two-column">
                <BindableTextField
                  label="Artboard"
                  value={component.artboard}
                  onChange={(value) =>
                    onChange({ ...component, artboard: value })
                  }
                  parameters={parameters}
                  nullable
                />
                <BindableTextField
                  label="State machine"
                  value={component.stateMachine}
                  onChange={(value) =>
                    onChange({ ...component, stateMachine: value })
                  }
                  parameters={parameters}
                  nullable
                />
                <BindableTextField
                  label="Animation"
                  value={component.animation}
                  onChange={(value) =>
                    onChange({ ...component, animation: value })
                  }
                  parameters={parameters}
                  nullable
                />
              </div>
              <BindableColorField
                label="Fallback color"
                value={component.fallbackColor ?? "#9EE3D5"}
                onChange={(value) =>
                  onChange({ ...component, fallbackColor: value })
                }
                parameters={parameters}
              />
            </div>
          ) : null}

          {component.type === "movement_path" ? (
            <div className="editor-stack-tight">
              <div className="editor-section-head">
                <div className="editor-label">Points</div>
                <Button
                  tone="ghost"
                  onClick={() =>
                    onChange({
                      ...component,
                      points: [
                        ...component.points,
                        {
                          key: makeUniqueId(
                            "point",
                            component.points.map((point) => point.key),
                          ),
                          x: 0,
                          y: 0,
                          label: `Point ${component.points.length + 1}`,
                        },
                      ],
                    })
                  }
                >
                  Add point
                </Button>
              </div>
              {component.points.map((point, index) => (
                <div key={point.key} className="editor-inline-card">
                  <div className="editor-inline-card-head">
                    <div className="editor-inline-card-title">
                      Point {index + 1}
                    </div>
                    <Button
                      tone="ghost"
                      onClick={() =>
                        onChange({
                          ...component,
                          points: component.points.filter(
                            (_, pointIndex) => pointIndex !== index,
                          ),
                        })
                      }
                    >
                      Remove
                    </Button>
                  </div>
                  <div className="editor-two-column">
                    <TextField
                      label="Key"
                      value={point.key}
                      onChange={(value) =>
                        onChange({
                          ...component,
                          points: component.points.map((item, pointIndex) =>
                            pointIndex === index
                              ? { ...item, key: value }
                              : item,
                          ),
                        })
                      }
                    />
                    <BindableTextField
                      label="Label"
                      value={point.label}
                      onChange={(value) =>
                        onChange({
                          ...component,
                          points: component.points.map((item, pointIndex) =>
                            pointIndex === index
                              ? { ...item, label: value }
                              : item,
                          ),
                        })
                      }
                      parameters={parameters}
                      nullable
                    />
                  </div>
                  <div className="editor-two-column">
                    <BindableNumberField
                      label="X"
                      value={point.x}
                      onChange={(value) =>
                        onChange({
                          ...component,
                          points: component.points.map((item, pointIndex) =>
                            pointIndex === index ? { ...item, x: value } : item,
                          ),
                        })
                      }
                      parameters={parameters}
                    />
                    <BindableNumberField
                      label="Y"
                      value={point.y}
                      onChange={(value) =>
                        onChange({
                          ...component,
                          points: component.points.map((item, pointIndex) =>
                            pointIndex === index ? { ...item, y: value } : item,
                          ),
                        })
                      }
                      parameters={parameters}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {component.type === "draggable" ? (
            <div className="editor-stack-tight">
              <BindableSelectField
                label="Axis"
                value={component.axis}
                onChange={(value) => onChange({ ...component, axis: value })}
                parameters={parameters}
                options={[
                  { value: "both", label: "Both" },
                  { value: "x", label: "X only" },
                  { value: "y", label: "Y only" },
                ]}
              />
              <BindableToggleField
                label="Snap to path"
                value={component.snapToPath}
                onChange={(value) =>
                  onChange({ ...component, snapToPath: value })
                }
                parameters={parameters}
              />
              <BindableTextField
                label="Path object id"
                value={component.pathObjectId}
                onChange={(value) =>
                  onChange({ ...component, pathObjectId: value })
                }
                parameters={parameters}
                nullable
              />
            </div>
          ) : null}

          {component.type === "collision" ? (
            <div className="editor-stack-tight">
              {resolvedCollision ? (
                <CollisionComponentPreview
                  authoredCollision={component}
                  collision={resolvedCollision}
                  sprite={resolvedPrefabSprite}
                  objectWidth={prefabDefaultSize.width}
                  objectHeight={prefabDefaultSize.height}
                  assetLookup={assetLookup}
                  assetBaseUrl={assetBaseUrl}
                  onChange={(nextComponent) => onChange(nextComponent)}
                />
              ) : null}
              <div className="editor-two-column">
                <BindableNumberField
                  label="Inset top"
                  value={component.insetTop}
                  onChange={(value) =>
                    onChange({ ...component, insetTop: value })
                  }
                  parameters={parameters}
                  min={0}
                />
                <BindableNumberField
                  label="Inset right"
                  value={component.insetRight}
                  onChange={(value) =>
                    onChange({ ...component, insetRight: value })
                  }
                  parameters={parameters}
                  min={0}
                />
                <BindableNumberField
                  label="Inset bottom"
                  value={component.insetBottom}
                  onChange={(value) =>
                    onChange({ ...component, insetBottom: value })
                  }
                  parameters={parameters}
                  min={0}
                />
                <BindableNumberField
                  label="Inset left"
                  value={component.insetLeft}
                  onChange={(value) =>
                    onChange({ ...component, insetLeft: value })
                  }
                  parameters={parameters}
                  min={0}
                />
              </div>
              <BindableNumberField
                label="Margin"
                value={component.margin}
                onChange={(value) => onChange({ ...component, margin: value })}
                parameters={parameters}
                min={0}
              />
            </div>
          ) : null}

          {component.type === "state_value" ? (
            <div className="editor-two-column">
              <TextField
                label="State"
                value={component.stateKey}
                onChange={(value) =>
                  onChange({ ...component, stateKey: value })
                }
              />
              <TextField
                label="Initial"
                value={component.value}
                onChange={(value) => onChange({ ...component, value })}
              />
            </div>
          ) : null}

          {component.type === "visibility_rule" ? (
            <div className="editor-stack-tight">
              <BindableSelectField
                label="Mode"
                value={component.mode}
                onChange={(value) =>
                  onChange({
                    ...component,
                    mode: value,
                  })
                }
                parameters={parameters}
                options={[
                  { value: "show_when", label: "Show when" },
                  { value: "hide_when", label: "Hide when" },
                ]}
              />
              {component.conditions.map((condition, index) => (
                <LogicConditionEditor
                  key={`${condition.type}-${index}`}
                  condition={condition}
                  unlockOptions={unlockOptions}
                  onChange={(nextCondition) =>
                    onChange({
                      ...component,
                      conditions: component.conditions.map((item, itemIndex) =>
                        itemIndex === index ? nextCondition : item,
                      ),
                    })
                  }
                  onDelete={() =>
                    onChange({
                      ...component,
                      conditions: component.conditions.filter(
                        (_, itemIndex) => itemIndex !== index,
                      ),
                    })
                  }
                />
              ))}
              <Button
                tone="ghost"
                onClick={() =>
                  onChange({
                    ...component,
                    conditions: [
                      ...component.conditions,
                      createLogicCondition("always"),
                    ],
                  })
                }
              >
                Add condition
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function ScriptConditionEditor({
  condition,
  onChange,
  onDelete,
}: {
  condition: ScriptCondition;
  onChange: (condition: ScriptCondition) => void;
  onDelete: () => void;
}) {
  return (
    <div className="editor-inline-card">
      <div className="editor-inline-card-head">
        <div className="editor-inline-card-title">Condition</div>
        <Button tone="ghost" onClick={onDelete}>
          Remove
        </Button>
      </div>
      <SelectField
        label="Type"
        value={condition.type}
        onChange={(value) =>
          onChange(
            createScriptCondition(
              value as (typeof scriptConditionTypeOptions)[number],
            ),
          )
        }
        options={scriptConditionTypeOptions.map((option) => ({
          value: option,
          label: formatTitle(option),
        }))}
      />
      {condition.type === "prefab_id_is" ? (
        <TextField
          label="Prefab ID"
          value={condition.prefabId}
          onChange={(value) => onChange({ ...condition, prefabId: value })}
        />
      ) : null}
      {condition.type === "world_id_is" ? (
        <TextField
          label="World ID"
          value={condition.worldId}
          onChange={(value) => onChange({ ...condition, worldId: value })}
        />
      ) : null}
    </div>
  );
}

function ScriptBeatEditor({
  beat,
  availableBeatIds,
  onChange,
  onDelete,
}: {
  beat: ScriptBeat;
  availableBeatIds: string[];
  onChange: (beat: ScriptBeat) => void;
  onDelete: () => void;
}) {
  const beatType = getScriptBeatTypeKey(beat);
  const nextBeatOptions = [
    { value: "", label: "End run" },
    ...availableBeatIds
      .filter((candidateId) => candidateId !== beat.id)
      .map((candidateId) => ({
        value: candidateId,
        label: candidateId,
      })),
  ];

  return (
    <div className="editor-stack">
      <div className="editor-inline-card-head">
        <div>
          <div className="editor-inline-card-title">
            {SCRIPT_BEAT_TYPE_META[beatType].label}
          </div>
          <p className="editor-inline-card-copy">
            {SCRIPT_BEAT_TYPE_META[beatType].description}
          </p>
        </div>
        <Button tone="ghost" onClick={onDelete}>
          Remove
        </Button>
      </div>

      <div className="editor-two-column">
        <TextField
          label="Beat ID"
          value={beat.id}
          onChange={(value) => onChange({ ...beat, id: value })}
        />
        <SelectField
          label="Type"
          value={beatType}
          onChange={(value) =>
            onChange(convertScriptBeatType(beat, value as ScriptBeatType))
          }
          options={scriptBeatTypeOptions.map((option) => ({
            value: option,
            label: SCRIPT_BEAT_TYPE_META[option].label,
          }))}
        />
      </div>

      {beat.type === "line" ? (
        <div className="editor-two-column">
          <TextAreaField
            label="Text"
            value={beat.text}
            onChange={(value) => onChange({ ...beat, text: value })}
            rows={3}
          />
          <SelectField
            label="Next beat"
            value={beat.nextBeatId ?? ""}
            onChange={(value) =>
              onChange({ ...beat, nextBeatId: value || null })
            }
            options={nextBeatOptions}
          />
        </div>
      ) : null}

      {beat.type === "ai_line" ? (
        <div className="editor-stack-tight">
          <div className="editor-two-column">
            <TextAreaField
              label="Prompt recipe"
              value={beat.prompt}
              onChange={(value) => onChange({ ...beat, prompt: value })}
              rows={3}
            />
            <SelectField
              label="Next beat"
              value={beat.nextBeatId ?? ""}
              onChange={(value) =>
                onChange({ ...beat, nextBeatId: value || null })
              }
              options={nextBeatOptions}
            />
          </div>
          <div className="editor-two-column">
            <TextAreaField
              label="Fallback text"
              value={beat.fallbackText ?? ""}
              onChange={(value) =>
                onChange({ ...beat, fallbackText: value || null })
              }
              rows={2}
            />
            <ToggleField
              label="Skip on failure"
              value={beat.skipOnFailure}
              onChange={(value) => onChange({ ...beat, skipOnFailure: value })}
            />
          </div>
        </div>
      ) : null}

      {beat.type === "branch" ? (
        <div className="editor-stack-tight">
          <div className="editor-section-head">
            <div className="editor-label">Routes</div>
            {beat.mode === "condition" ? (
              <Button
                tone="ghost"
                onClick={() =>
                  onChange({
                    ...beat,
                    routes: [
                      ...beat.routes,
                      {
                        id: makeUniqueId(
                          "route",
                          beat.routes.map((route) => route.id),
                        ),
                        condition: createScriptCondition("always"),
                        nextBeatId:
                          availableBeatIds.find(
                            (candidateId) => candidateId !== beat.id,
                          ) ?? beat.id,
                      },
                    ],
                  })
                }
              >
                Add route
              </Button>
            ) : (
              <Button
                tone="ghost"
                onClick={() =>
                  onChange({
                    ...beat,
                    routes: [
                      ...beat.routes,
                      {
                        id: makeUniqueId(
                          "route",
                          beat.routes.map((route) => route.id),
                        ),
                        weight: 1,
                        nextBeatId:
                          availableBeatIds.find(
                            (candidateId) => candidateId !== beat.id,
                          ) ?? beat.id,
                      },
                    ],
                  })
                }
              >
                Add route
              </Button>
            )}
          </div>

          {beat.mode === "condition"
            ? beat.routes.map((route, routeIndex) => (
                <div
                  key={`${route.id}-${routeIndex}`}
                  className="editor-inline-card"
                >
                  <div className="editor-inline-card-head">
                    <div className="editor-inline-card-title">
                      Route {routeIndex + 1}
                    </div>
                    <Button
                      tone="ghost"
                      onClick={() =>
                        onChange({
                          ...beat,
                          routes: beat.routes.filter(
                            (_, index) => index !== routeIndex,
                          ),
                        })
                      }
                    >
                      Remove
                    </Button>
                  </div>

                  <div className="editor-two-column">
                    <TextField
                      label="Route ID"
                      value={route.id}
                      onChange={(value) =>
                        onChange({
                          ...beat,
                          routes: beat.routes.map((item, index) =>
                            index === routeIndex
                              ? { ...item, id: value }
                              : item,
                          ),
                        })
                      }
                    />
                    <SelectField
                      label="Next beat"
                      value={route.nextBeatId}
                      onChange={(value) =>
                        onChange({
                          ...beat,
                          routes: beat.routes.map((item, index) =>
                            index === routeIndex
                              ? { ...item, nextBeatId: value }
                              : item,
                          ),
                        })
                      }
                      options={availableBeatIds
                        .filter((candidateId) => candidateId !== beat.id)
                        .map((candidateId) => ({
                          value: candidateId,
                          label: candidateId,
                        }))}
                    />
                  </div>

                  <ScriptConditionEditor
                    condition={route.condition}
                    onChange={(condition) =>
                      onChange({
                        ...beat,
                        routes: beat.routes.map((item, index) =>
                          index === routeIndex ? { ...item, condition } : item,
                        ),
                      })
                    }
                    onDelete={() =>
                      onChange({
                        ...beat,
                        routes: beat.routes.map((item, index) =>
                          index === routeIndex
                            ? {
                                ...item,
                                condition: createScriptCondition("always"),
                              }
                            : item,
                        ),
                      })
                    }
                  />
                </div>
              ))
            : beat.routes.map((route, routeIndex) => (
                <div
                  key={`${route.id}-${routeIndex}`}
                  className="editor-inline-card"
                >
                  <div className="editor-inline-card-head">
                    <div className="editor-inline-card-title">
                      Route {routeIndex + 1}
                    </div>
                    <Button
                      tone="ghost"
                      onClick={() =>
                        onChange({
                          ...beat,
                          routes: beat.routes.filter(
                            (_, index) => index !== routeIndex,
                          ),
                        })
                      }
                    >
                      Remove
                    </Button>
                  </div>

                  <div className="editor-two-column">
                    <TextField
                      label="Route ID"
                      value={route.id}
                      onChange={(value) =>
                        onChange({
                          ...beat,
                          routes: beat.routes.map((item, index) =>
                            index === routeIndex
                              ? { ...item, id: value }
                              : item,
                          ),
                        })
                      }
                    />
                    <SelectField
                      label="Next beat"
                      value={route.nextBeatId}
                      onChange={(value) =>
                        onChange({
                          ...beat,
                          routes: beat.routes.map((item, index) =>
                            index === routeIndex
                              ? { ...item, nextBeatId: value }
                              : item,
                          ),
                        })
                      }
                      options={availableBeatIds
                        .filter((candidateId) => candidateId !== beat.id)
                        .map((candidateId) => ({
                          value: candidateId,
                          label: candidateId,
                        }))}
                    />
                  </div>

                  <NumberField
                    label="Weight"
                    value={route.weight}
                    min={1}
                    onChange={(value) =>
                      onChange({
                        ...beat,
                        routes: beat.routes.map((item, index) =>
                          index === routeIndex
                            ? { ...item, weight: value }
                            : item,
                        ),
                      })
                    }
                  />
                </div>
              ))}
        </div>
      ) : null}
    </div>
  );
}

function selectionExists(
  kind: EditorFileKind,
  document: EditorDocument,
  selection: SelectionKey,
) {
  switch (kind) {
    case "world": {
      const world = document as WorldDefinition;
      if (selection === "world:root") {
        return true;
      }
      if (selection.startsWith("world:placement:")) {
        return world.placements.some(
          (placement) =>
            placement.id === selection.replace("world:placement:", ""),
        );
      }
      if (selection.startsWith("world:navigation:")) {
        return world.navigation.some(
          (item) => item.id === selection.replace("world:navigation:", ""),
        );
      }
      return false;
    }
    case "map": {
      const map = document as MapDefinition;
      return (
        selection === "map:root" ||
        map.nodes.some((node) => `map:node:${node.id}` === selection)
      );
    }
    case "prefab": {
      const prefab = document as PrefabDefinition;
      if (selection === "prefab:root") {
        return true;
      }
      if (selection.startsWith("prefab:component:")) {
        return (
          Number(selection.replace("prefab:component:", "")) <
          prefab.components.length
        );
      }
      if (selection.startsWith("prefab:parameter:")) {
        return (
          Number(selection.replace("prefab:parameter:", "")) <
          prefab.parameters.length
        );
      }
      return false;
    }
    case "unlock": {
      const unlockCatalog = document as UnlockCatalogDocument;
      return (
        selection === "unlock:root" ||
        unlockCatalog.unlocks.some(
          (unlock) => `unlock:item:${unlock.id}` === selection,
        )
      );
    }
    case "script": {
      return selection === "script:root";
    }
    default:
      return true;
  }
}

function defaultMapNodePosition(index: number) {
  const columns = 3;
  const column = index % columns;
  const row = Math.floor(index / columns);
  return {
    x: 140 + column * 240,
    y: 120 + row * 180,
  };
}

function syncMapNodesToWorlds(
  map: MapDefinition,
  worlds: CompiledWorldManifest[],
) {
  const mapWorlds = worlds.filter((world) => world.mapId === map.id);
  const mapWorldById = new Map(mapWorlds.map((world) => [world.id, world]));
  const seenWorldIds = new Set<string>();
  const usedNodeIds = new Set<string>();
  const nextNodes: MapDefinition["nodes"] = [];

  for (const node of map.nodes) {
    const world = mapWorldById.get(node.worldId);
    if (!world || seenWorldIds.has(node.worldId)) {
      continue;
    }
    seenWorldIds.add(node.worldId);
    usedNodeIds.add(node.id);
    nextNodes.push({
      ...node,
      worldId: world.id,
      label: node.label.trim() ? node.label : world.name,
      scopeType: world.scopeType,
    });
  }

  for (const world of mapWorlds) {
    if (seenWorldIds.has(world.id)) {
      continue;
    }
    const nextNode = createMapNode(
      Array.from(usedNodeIds),
      world.id,
      world.name,
    );
    const position = defaultMapNodePosition(nextNodes.length);
    usedNodeIds.add(nextNode.id);
    nextNodes.push({
      ...nextNode,
      ...position,
      scopeType: world.scopeType,
    });
  }

  return {
    ...map,
    nodes: nextNodes,
  };
}

type MainEditorTab = "worldPrefab" | "unlock" | "map" | "character" | "script";

type SaveResult = {
  ok: boolean;
  error?: string;
};

type EditorDocumentSlot<K extends EditorFileKind> = {
  selectedPath: string | null;
  setSelectedPath: (value: string | null) => void;
  currentFile: EditorFilePayload | null;
  draftDocument: EditorDocumentByKind[K] | null;
  draftSource: string;
  sourceError: string | null;
  error: string | null;
  isLoading: boolean;
  dirty: boolean;
  commitDocument: (
    nextDocument: EditorDocumentByKind[K],
    nextStatus?: string,
  ) => void;
  applySourceChange: (nextSource: string) => void;
  save: () => Promise<SaveResult>;
};

function useEditorDocumentSlot<K extends EditorFileKind>(
  kind: K,
): EditorDocumentSlot<K> {
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [currentFile, setCurrentFile] = useState<EditorFilePayload | null>(
    null,
  );
  const [draftDocument, setDraftDocument] = useState<
    EditorDocumentByKind[K] | null
  >(null);
  const [draftSource, setDraftSource] = useState("");
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!selectedPath) {
      setCurrentFile(null);
      setDraftDocument(null);
      setDraftSource("");
      setSourceError(null);
      setError(null);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setError(null);

    void (async () => {
      try {
        const payload = await fetchJson<EditorFilePayload>(
          `/api/content?path=${encodeURIComponent(selectedPath)}`,
        );
        if (payload.file.kind !== kind) {
          throw new Error(
            `Expected a ${kind} file but received ${payload.file.kind}.`,
          );
        }
        if (cancelled) {
          return;
        }

        setCurrentFile(payload);
        setDraftSource(payload.source);

        try {
          const parsed = parseEditorDocument(
            kind,
            payload.source,
          ) as EditorDocumentByKind[K];
          setDraftDocument(parsed);
          setSourceError(null);
        } catch (parseError) {
          setDraftDocument(null);
          setSourceError(
            parseError instanceof Error
              ? parseError.message
              : "Could not parse file.",
          );
        }
      } catch (loadError) {
        if (cancelled) {
          return;
        }
        setCurrentFile(null);
        setDraftDocument(null);
        setDraftSource("");
        setSourceError(null);
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not open the file.",
        );
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [kind, selectedPath]);

  function commitDocument(
    nextDocument: EditorDocumentByKind[K],
    _nextStatus?: string,
  ) {
    setDraftDocument(nextDocument);
    setDraftSource(serializeEditorDocument(kind, nextDocument));
    setSourceError(null);
    setError(null);
  }

  function applySourceChange(nextSource: string) {
    setDraftSource(nextSource);
    try {
      const parsed = parseEditorDocument(
        kind,
        nextSource,
      ) as EditorDocumentByKind[K];
      setDraftDocument(parsed);
      setSourceError(null);
      setError(null);
    } catch (parseError) {
      setSourceError(
        parseError instanceof Error
          ? parseError.message
          : "Could not parse source.",
      );
    }
  }

  async function save() {
    if (!currentFile || draftSource === currentFile.source) {
      return { ok: true };
    }

    if (sourceError) {
      setError(sourceError);
      return { ok: false, error: sourceError };
    }

    try {
      const payload = await fetchJson<EditorFilePayload>("/api/content", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          path: currentFile.file.relativePath,
          source: draftSource,
        }),
      });
      if (payload.file.kind !== kind) {
        throw new Error(
          `Expected a ${kind} file but received ${payload.file.kind}.`,
        );
      }

      setCurrentFile(payload);
      setDraftSource(payload.source);
      try {
        const parsed = parseEditorDocument(
          kind,
          payload.source,
        ) as EditorDocumentByKind[K];
        setDraftDocument(parsed);
        setSourceError(null);
      } catch (parseError) {
        setDraftDocument(null);
        setSourceError(
          parseError instanceof Error
            ? parseError.message
            : "Could not parse file.",
        );
      }
      setError(null);
      return { ok: true };
    } catch (saveError) {
      const message =
        saveError instanceof Error
          ? saveError.message
          : "Could not save the file.";
      setError(message);
      return { ok: false, error: message };
    }
  }

  return {
    selectedPath,
    setSelectedPath,
    currentFile,
    draftDocument,
    draftSource,
    sourceError,
    error,
    isLoading,
    dirty: currentFile ? draftSource !== currentFile.source : false,
    commitDocument,
    applySourceChange,
    save,
  };
}

function PrefabParameterEditor({
  parameter,
  onChange,
  onDelete,
}: {
  parameter: ParameterDefinition;
  onChange: (parameter: ParameterDefinition) => void;
  onDelete: () => void;
}) {
  const enumOptions = parameter.options.length
    ? parameter.options
    : [{ value: "option_1", label: "Option 1" }];

  return (
    <div className="editor-inline-card">
      <div className="editor-inline-card-head">
        <div>
          <div className="editor-inline-card-title">{parameter.label}</div>
          <p className="editor-inline-card-copy">Editable per instance.</p>
        </div>
        <Button tone="ghost" onClick={onDelete}>
          Remove
        </Button>
      </div>
      <div className="editor-two-column">
        <TextField
          label="Key"
          value={parameter.key}
          onChange={(value) => onChange({ ...parameter, key: value })}
        />
        <TextField
          label="Label"
          value={parameter.label}
          onChange={(value) => onChange({ ...parameter, label: value })}
        />
      </div>
      <SelectField
        label="Type"
        value={parameter.valueType}
        onChange={(value) => {
          const nextType = value as ParameterDefinition["valueType"];
          onChange({
            ...parameter,
            valueType: nextType,
            options: nextType === "enum" ? enumOptions : [],
            defaultValue:
              nextType === "toggle"
                ? Boolean(parameter.defaultValue)
                : nextType === "number"
                  ? typeof parameter.defaultValue === "number"
                    ? parameter.defaultValue
                    : 0
                  : nextType === "enum"
                    ? (enumOptions[0]?.value ?? "option_1")
                    : String(parameter.defaultValue),
          });
        }}
        options={[
          { value: "text", label: "Text" },
          { value: "number", label: "Number" },
          { value: "image", label: "Image" },
          { value: "enum", label: "Enum" },
          { value: "toggle", label: "Toggle" },
        ]}
      />
      {parameter.valueType === "toggle" ? (
        <ToggleField
          label="Default"
          value={Boolean(parameter.defaultValue)}
          onChange={(value) => onChange({ ...parameter, defaultValue: value })}
        />
      ) : parameter.valueType === "number" ? (
        <NumberField
          label="Default"
          value={
            typeof parameter.defaultValue === "number"
              ? parameter.defaultValue
              : 0
          }
          onChange={(value) => onChange({ ...parameter, defaultValue: value })}
        />
      ) : parameter.valueType === "enum" ? (
        <div className="editor-stack-tight">
          <div className="editor-section-head">
            <div className="editor-label">Enum options</div>
            <Button
              tone="ghost"
              onClick={() =>
                onChange({
                  ...parameter,
                  options: [
                    ...enumOptions,
                    {
                      value: makeUniqueId(
                        "option",
                        enumOptions.map((option) => option.value),
                      ),
                      label: `Option ${enumOptions.length + 1}`,
                    },
                  ],
                })
              }
            >
              Add option
            </Button>
          </div>
          {enumOptions.map((option, index) => (
            <div key={option.value} className="editor-inline-card">
              <div className="editor-inline-card-head">
                <div className="editor-inline-card-title">
                  Option {index + 1}
                </div>
                <Button
                  tone="ghost"
                  onClick={() => {
                    const nextOptions = enumOptions.filter(
                      (_, optionIndex) => optionIndex !== index,
                    );
                    onChange({
                      ...parameter,
                      options: nextOptions,
                      defaultValue:
                        parameter.defaultValue === option.value
                          ? (nextOptions[0]?.value ?? "")
                          : parameter.defaultValue,
                    });
                  }}
                >
                  Remove
                </Button>
              </div>
              <div className="editor-two-column">
                <TextField
                  label="Value"
                  value={option.value}
                  onChange={(value) =>
                    onChange({
                      ...parameter,
                      options: enumOptions.map((item, optionIndex) =>
                        optionIndex === index ? { ...item, value } : item,
                      ),
                      defaultValue:
                        parameter.defaultValue === option.value
                          ? value
                          : parameter.defaultValue,
                    })
                  }
                />
                <TextField
                  label="Label"
                  value={option.label}
                  onChange={(value) =>
                    onChange({
                      ...parameter,
                      options: enumOptions.map((item, optionIndex) =>
                        optionIndex === index
                          ? { ...item, label: value }
                          : item,
                      ),
                    })
                  }
                />
              </div>
            </div>
          ))}
          <SelectField
            label="Default"
            value={String(parameter.defaultValue)}
            onChange={(value) =>
              onChange({ ...parameter, defaultValue: value })
            }
            options={enumOptions.map((option) => ({
              value: option.value,
              label: option.label,
            }))}
          />
        </div>
      ) : (
        <TextField
          label="Default"
          value={String(parameter.defaultValue)}
          onChange={(value) => onChange({ ...parameter, defaultValue: value })}
        />
      )}
      <ToggleField
        label="Parent edit"
        value={parameter.exposeToParents}
        onChange={(value) => onChange({ ...parameter, exposeToParents: value })}
      />
      <SelectField
        label="Scope"
        value={parameter.ownerScopeType}
        onChange={(value) =>
          onChange({
            ...parameter,
            ownerScopeType: value as (typeof scopeTypeOptions)[number],
          })
        }
        options={scopeTypeOptions.map((option) => ({
          value: option,
          label: formatTitle(option),
        }))}
      />
    </div>
  );
}

export function EditorShell() {
  const tabLayoutRef = useRef<HTMLDivElement | null>(null);
  const worldPrefabStackRef = useRef<HTMLDivElement | null>(null);
  const [files, setFiles] = useState<EditorFileEntry[]>([]);
  const [compiled, setCompiled] = useState<CompiledContentBundle>({
    compiledAt: null,
    maps: [],
    prefabs: [],
    worlds: [],
    unlocks: [],
    characters: [],
    scripts: [],
  });
  const [assets, setAssets] = useState<AssetManifestEntry[]>([]);
  const [managedAssets, setManagedAssets] = useState<
    ManagedAssetCatalogEntry[]
  >([]);
  const [assetBaseUrl, setAssetBaseUrl] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<MainEditorTab>("worldPrefab");
  const [fileModalOpen, setFileModalOpen] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [worldPrefabSelection, setWorldPrefabSelection] =
    useState<SelectionKey>("world:root");
  const [mapSelection, setMapSelection] = useState<SelectionKey>("map:root");
  const [unlockSelection, setUnlockSelection] =
    useState<SelectionKey>("unlock:root");
  const [scriptSelection, setScriptSelection] =
    useState<SelectionKey>("script:root");
  const [sceneZoom, setSceneZoom] = useState(0.72);
  const [mapZoom, setMapZoom] = useState(1);
  const [inspectorWidth, setInspectorWidth] = useState(360);
  const [worldStageRatio, setWorldStageRatio] = useState(0.6);
  const [columnResizeState, setColumnResizeState] = useState<null | {
    startX: number;
    startWidth: number;
    containerWidth: number;
  }>(null);
  const [rowResizeState, setRowResizeState] = useState<null | {
    startY: number;
    startRatio: number;
    availableHeight: number;
  }>(null);
  const [previewUnlockDraft, setPreviewUnlockDraft] = useState("");
  const [previewResetSeed, setPreviewResetSeed] = useState(0);
  const [assetSyncPending, setAssetSyncPending] = useState(false);
  const [prefabFileMutationPending, setPrefabFileMutationPending] =
    useState(false);
  const [prefabTagDraft, setPrefabTagDraft] = useState("");
  const [selectedPrefabTag, setSelectedPrefabTag] = useState<string | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  const worldSlot = useEditorDocumentSlot("world");
  const prefabSlot = useEditorDocumentSlot("prefab");
  const mapSlot = useEditorDocumentSlot("map");
  const unlockSlot = useEditorDocumentSlot("unlock");
  const characterSlot = useEditorDocumentSlot("character");
  const scriptSlot = useEditorDocumentSlot("script");

  async function refreshContentIndex() {
    const payload = await fetchJson<ContentIndexResponse>("/api/content");
    setFiles(payload.files);
    setCompiled(payload.compiled);
    setAssets(payload.assets);
    setManagedAssets(payload.managedAssets);
    setAssetBaseUrl(payload.assetBaseUrl);
  }

  useEffect(() => {
    void (async () => {
      try {
        await refreshContentIndex();
        setError(null);
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load the editor.",
        );
      }
    })();
  }, []);

  useEffect(() => {
    if (!columnResizeState) {
      return;
    }

    const activeResize = columnResizeState;
    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    function handleMove(event: PointerEvent) {
      const maxWidth = Math.min(
        MAX_INSPECTOR_WIDTH,
        Math.max(
          MIN_INSPECTOR_WIDTH,
          Math.round(activeResize.containerWidth * 0.52),
        ),
      );
      const nextWidth = clamp(
        Math.round(
          activeResize.startWidth - (event.clientX - activeResize.startX),
        ),
        MIN_INSPECTOR_WIDTH,
        maxWidth,
      );
      setInspectorWidth(nextWidth);
    }

    function handleUp() {
      setColumnResizeState(null);
    }

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [columnResizeState]);

  useEffect(() => {
    if (!rowResizeState) {
      return;
    }

    const activeResize = rowResizeState;
    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";

    function handleMove(event: PointerEvent) {
      const nextRatio = clamp(
        activeResize.startRatio +
          (event.clientY - activeResize.startY) /
            Math.max(1, activeResize.availableHeight),
        MIN_STAGE_RATIO,
        MAX_STAGE_RATIO,
      );
      setWorldStageRatio(nextRatio);
    }

    function handleUp() {
      setRowResizeState(null);
    }

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [rowResizeState]);

  const worldFiles = useMemo(
    () => files.filter((file) => file.kind === "world"),
    [files],
  );
  const unlockFiles = useMemo(
    () => files.filter((file) => file.kind === "unlock"),
    [files],
  );
  const prefabFiles = useMemo(
    () => files.filter((file) => file.kind === "prefab"),
    [files],
  );
  const mapFiles = useMemo(
    () => files.filter((file) => file.kind === "map"),
    [files],
  );
  const scriptFiles = useMemo(
    () => files.filter((file) => file.kind === "script"),
    [files],
  );
  const characterFiles = useMemo(
    () => files.filter((file) => file.kind === "character"),
    [files],
  );

  useEffect(() => {
    if (!worldSlot.selectedPath && worldFiles[0]) {
      worldSlot.setSelectedPath(worldFiles[0].relativePath);
    }
    if (!prefabSlot.selectedPath && prefabFiles[0]) {
      prefabSlot.setSelectedPath(prefabFiles[0].relativePath);
    }
    if (!mapSlot.selectedPath && mapFiles[0]) {
      mapSlot.setSelectedPath(mapFiles[0].relativePath);
    }
    if (!unlockSlot.selectedPath && unlockFiles[0]) {
      unlockSlot.setSelectedPath(unlockFiles[0].relativePath);
    }
    if (!characterSlot.selectedPath && characterFiles[0]) {
      characterSlot.setSelectedPath(characterFiles[0].relativePath);
    }
    if (!scriptSlot.selectedPath && scriptFiles[0]) {
      scriptSlot.setSelectedPath(scriptFiles[0].relativePath);
    }
  }, [
    characterFiles,
    characterSlot,
    mapFiles,
    mapSlot,
    unlockFiles,
    unlockSlot,
    prefabFiles,
    prefabSlot,
    scriptFiles,
    scriptSlot,
    worldFiles,
    worldSlot,
  ]);

  const worldDocument = worldSlot.draftDocument;
  const prefabDocument = prefabSlot.draftDocument;
  const mapDocument = mapSlot.draftDocument;
  const unlockDocument = unlockSlot.draftDocument;
  const characterDocument = characterSlot.draftDocument;
  const scriptDocument = scriptSlot.draftDocument;
  const selectedPrefabDocument =
    prefabDocument &&
    prefabSlot.currentFile?.file.relativePath === prefabSlot.selectedPath
      ? prefabDocument
      : null;

  const assetLookup = useMemo(
    () => new Map(assets.map((asset) => [asset.assetKey, asset])),
    [assets],
  );
  const prefabPathById = useMemo(() => {
    const lookup = new Map<string, string>();
    for (const file of prefabFiles) {
      const basename = file.relativePath.replace(/^prefabs\//, "");
      const prefabId = basename.replace(/\.prefab\.jsonc$/, "");
      for (const candidate of new Set([
        prefabId,
        prefabId.replaceAll("-", "_"),
        prefabId.replaceAll("_", "-"),
      ])) {
        lookup.set(candidate, file.relativePath);
      }
    }
    if (selectedPrefabDocument && prefabSlot.selectedPath) {
      lookup.set(selectedPrefabDocument.id, prefabSlot.selectedPath);
    }
    return lookup;
  }, [prefabFiles, prefabSlot.selectedPath, selectedPrefabDocument]);
  const prefabLookup = useMemo(() => {
    const lookup = new Map(
      compiled.prefabs
        .filter((prefab) => prefabPathById.has(prefab.id))
        .map((prefab) => [prefab.id, prefab]),
    );
    if (selectedPrefabDocument) {
      lookup.set(selectedPrefabDocument.id, selectedPrefabDocument);
    }
    return lookup;
  }, [compiled.prefabs, prefabPathById, selectedPrefabDocument]);
  const prefabLibrary = useMemo(
    () =>
      Array.from(prefabLookup.values()).sort((left, right) =>
        left.name.localeCompare(right.name),
      ),
    [prefabLookup],
  );
  const prefabTagOptions = useMemo(
    () =>
      Array.from(
        new Set(prefabLibrary.flatMap((prefab) => getPrefabTags(prefab))),
      ).sort((left, right) => left.localeCompare(right)),
    [prefabLibrary],
  );
  const visiblePrefabLibrary = useMemo(
    () =>
      selectedPrefabTag
        ? prefabLibrary.filter((prefab) =>
            getPrefabTags(prefab).includes(selectedPrefabTag),
          )
        : prefabLibrary,
    [prefabLibrary, selectedPrefabTag],
  );
  const compiledWorld = worldDocument
    ? (compiled.worlds.find((item) => item.id === worldDocument.id) ?? null)
    : null;
  const previewUnlockedIds = useMemo(
    () => parseCommaList(previewUnlockDraft),
    [previewUnlockDraft],
  );
  const previewKeyValue = `${compiledWorld?.id ?? "none"}:${previewUnlockDraft}:${previewResetSeed}`;
  const unlockLookup = useMemo(() => {
    const lookup = new Map(
      compiled.unlocks.map((unlock) => [unlock.id, unlock]),
    );
    for (const unlock of unlockDocument?.unlocks ?? []) {
      lookup.set(unlock.id, unlock);
    }
    return lookup;
  }, [compiled.unlocks, unlockDocument]);
  const unlockOptions = useMemo(
    () =>
      Array.from(unlockLookup.values())
        .sort((left, right) => left.name.localeCompare(right.name))
        .map((unlock) => ({
          value: unlock.id,
          label: `${unlock.name} (${unlock.id})`,
        })),
    [unlockLookup],
  );
  const worldOptions = useMemo(() => {
    const lookup = new Map(
      compiled.worlds.map((world) => [
        world.id,
        { value: world.id, label: world.name },
      ]),
    );
    if (worldDocument) {
      lookup.set(worldDocument.id, {
        value: worldDocument.id,
        label: worldDocument.name,
      });
    }
    return Array.from(lookup.values()).sort((left, right) =>
      left.label.localeCompare(right.label),
    );
  }, [compiled.worlds, worldDocument]);
  const worldObjectsById = useMemo(() => {
    const lookup = new Map<string, Array<{ value: string; label: string }>>();

    for (const world of compiled.worlds) {
      lookup.set(
        world.id,
        world.objects
          .map((object) => ({
            value: object.id,
            label: objectLabel(object),
          }))
          .sort((left, right) => left.label.localeCompare(right.label)),
      );
    }

    if (worldDocument) {
      lookup.set(
        worldDocument.id,
        worldDocument.placements
          .map((placement) => ({
            value: placement.id,
            label: placement.id,
          }))
          .sort((left, right) => left.label.localeCompare(right.label)),
      );
    }

    return lookup;
  }, [compiled.worlds, worldDocument]);
  useEffect(() => {
    setPrefabTagDraft("");
  }, [prefabSlot.selectedPath]);

  useEffect(() => {
    if (selectedPrefabTag && !prefabTagOptions.includes(selectedPrefabTag)) {
      setSelectedPrefabTag(null);
    }
  }, [prefabTagOptions, selectedPrefabTag]);

  useEffect(() => {
    if (
      worldDocument &&
      worldPrefabSelection.startsWith("world:") &&
      !selectionExists("world", worldDocument, worldPrefabSelection)
    ) {
      setWorldPrefabSelection("world:root");
    }
  }, [worldDocument, worldPrefabSelection]);

  useEffect(() => {
    if (worldPrefabSelection.startsWith("prefab:") && !prefabSlot.isLoading) {
      if (!prefabDocument) {
        setWorldPrefabSelection(worldDocument ? "world:root" : "prefab:root");
      }
    }
  }, [
    prefabDocument,
    prefabSlot.isLoading,
    worldDocument,
    worldPrefabSelection,
  ]);

  useEffect(() => {
    if (mapDocument && !selectionExists("map", mapDocument, mapSelection)) {
      setMapSelection("map:root");
    }
  }, [mapDocument, mapSelection]);

  useEffect(() => {
    if (
      unlockDocument &&
      !selectionExists("unlock", unlockDocument, unlockSelection)
    ) {
      setUnlockSelection("unlock:root");
    }
  }, [unlockDocument, unlockSelection]);

  useEffect(() => {
    if (
      scriptDocument &&
      !selectionExists("script", scriptDocument, scriptSelection)
    ) {
      setScriptSelection("script:root");
    }
  }, [scriptDocument, scriptSelection]);

  useEffect(() => {
    if (!mapDocument) {
      return;
    }
    const normalizedMap = syncMapNodesToWorlds(mapDocument, compiled.worlds);
    if (
      serializeEditorDocument("map", normalizedMap) ===
      serializeEditorDocument("map", mapDocument)
    ) {
      return;
    }
    mapSlot.commitDocument(normalizedMap, "Synced map worlds.");
  }, [compiled.compiledAt, compiled.worlds, mapDocument, mapSlot]);

  function updateWorld(
    updater: (world: WorldDefinition) => WorldDefinition,
    nextStatus?: string,
  ) {
    if (!worldDocument) {
      return;
    }
    worldSlot.commitDocument(updater(worldDocument), nextStatus);
  }

  function updatePrefab(
    updater: (prefab: PrefabDefinition) => PrefabDefinition,
    nextStatus?: string,
  ) {
    if (!prefabDocument) {
      return;
    }
    prefabSlot.commitDocument(updater(prefabDocument), nextStatus);
  }

  function addPrefabTag() {
    const nextTag = normalizePrefabTag(prefabTagDraft);
    if (!nextTag || !prefabDocument) {
      return;
    }

    updatePrefab((prefab) => ({
      ...prefab,
      tags: sanitizePrefabTags([...(prefab.tags ?? []), nextTag]),
    }));
    setPrefabTagDraft("");
  }

  function removePrefabTag(tagToRemove: string) {
    updatePrefab((prefab) => ({
      ...prefab,
      tags: getPrefabTags(prefab).filter((tag) => tag !== tagToRemove),
    }));
  }

  function updateMap(
    updater: (map: MapDefinition) => MapDefinition,
    nextStatus?: string,
  ) {
    if (!mapDocument) {
      return;
    }
    mapSlot.commitDocument(updater(mapDocument), nextStatus);
  }

  function updateUnlockCatalog(
    updater: (unlockCatalog: UnlockCatalogDocument) => UnlockCatalogDocument,
    nextStatus?: string,
  ) {
    if (!unlockDocument) {
      return;
    }
    unlockSlot.commitDocument(updater(unlockDocument), nextStatus);
  }

  function updateScript(
    updater: (
      scriptDocument: MainCharacterScriptDefinition,
    ) => MainCharacterScriptDefinition,
    nextStatus?: string,
  ) {
    if (!scriptDocument) {
      return;
    }
    scriptSlot.commitDocument(updater(scriptDocument), nextStatus);
  }

  function updateCharacter(
    updater: (character: CharacterDefinition) => CharacterDefinition,
    nextStatus?: string,
  ) {
    if (!characterDocument) {
      return;
    }
    characterSlot.commitDocument(updater(characterDocument), nextStatus);
  }

  function confirmSlotSwitch(label: string, dirty: boolean) {
    if (!dirty) {
      return true;
    }
    return window.confirm(`Discard unsaved changes in ${label}?`);
  }

  function selectWorldPath(nextPath: string) {
    if (nextPath === worldSlot.selectedPath) {
      return;
    }
    if (
      !confirmSlotSwitch(
        worldSlot.currentFile?.file.label ?? "this world",
        worldSlot.dirty,
      )
    ) {
      return;
    }
    worldSlot.setSelectedPath(nextPath);
    setWorldPrefabSelection("world:root");
    setActiveTab("worldPrefab");
  }

  function selectPrefabPath(nextPath: string) {
    if (nextPath === prefabSlot.selectedPath) {
      setWorldPrefabSelection("prefab:root");
      setActiveTab("worldPrefab");
      return;
    }
    if (
      !confirmSlotSwitch(
        prefabSlot.currentFile?.file.label ?? "this prefab",
        prefabSlot.dirty,
      )
    ) {
      return;
    }
    prefabSlot.setSelectedPath(nextPath);
    setWorldPrefabSelection("prefab:root");
    setActiveTab("worldPrefab");
  }

  function selectMapPath(nextPath: string) {
    if (nextPath === mapSlot.selectedPath) {
      return;
    }
    if (
      !confirmSlotSwitch(
        mapSlot.currentFile?.file.label ?? "this map",
        mapSlot.dirty,
      )
    ) {
      return;
    }
    mapSlot.setSelectedPath(nextPath);
    setMapSelection("map:root");
    setActiveTab("map");
  }

  function selectUnlockPath(nextPath: string) {
    if (nextPath === unlockSlot.selectedPath) {
      setActiveTab("unlock");
      return;
    }
    if (
      !confirmSlotSwitch(
        unlockSlot.currentFile?.file.label ?? "this unlock catalog",
        unlockSlot.dirty,
      )
    ) {
      return;
    }
    unlockSlot.setSelectedPath(nextPath);
    setUnlockSelection("unlock:root");
    setActiveTab("unlock");
  }

  function selectCharacterPath(nextPath: string) {
    if (nextPath === characterSlot.selectedPath) {
      setActiveTab("character");
      return;
    }
    if (
      !confirmSlotSwitch(
        characterSlot.currentFile?.file.label ?? "this character",
        characterSlot.dirty,
      )
    ) {
      return;
    }
    characterSlot.setSelectedPath(nextPath);
    setActiveTab("character");
  }

  function selectScriptPath(nextPath: string) {
    if (nextPath === scriptSlot.selectedPath) {
      setActiveTab("script");
      return;
    }
    if (
      !confirmSlotSwitch(
        scriptSlot.currentFile?.file.label ?? "this script",
        scriptSlot.dirty,
      )
    ) {
      return;
    }
    scriptSlot.setSelectedPath(nextPath);
    setScriptSelection("script:root");
    setActiveTab("script");
  }

  async function createPrefabFile() {
    if (
      !confirmSlotSwitch(
        prefabSlot.currentFile?.file.label ?? "this prefab",
        prefabSlot.dirty,
      )
    ) {
      return;
    }

    setError(null);
    setPrefabFileMutationPending(true);

    try {
      const existingPrefabIds = Array.from(
        new Set([
          ...prefabLibrary.map((prefab) => prefab.id),
          ...prefabFiles.map((file) =>
            file.relativePath
              .replace(/^prefabs\//, "")
              .replace(/\.prefab\.jsonc$/, "")
              .replaceAll("-", "_"),
          ),
        ]),
      );
      const nextPrefab = createPrefabDefinition(existingPrefabIds);
      const payload = await fetchJson<EditorFilePayload>("/api/content", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          path: `prefabs/${nextPrefab.id.replaceAll("_", "-")}.prefab.jsonc`,
          source: serializeEditorDocument("prefab", nextPrefab),
        }),
      });
      if (payload.file.kind !== "prefab") {
        throw new Error(
          `Expected a prefab file but received ${payload.file.kind}.`,
        );
      }

      prefabSlot.setSelectedPath(payload.file.relativePath);
      setSelectedPrefabTag(null);
      setWorldPrefabSelection("prefab:root");
      setActiveTab("worldPrefab");
      await refreshContentIndex();
      setError(null);
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Could not create the prefab file.",
      );
    } finally {
      setPrefabFileMutationPending(false);
    }
  }

  async function deleteSelectedPrefabFile() {
    const selectedPath = prefabSlot.selectedPath;
    if (!selectedPath) {
      return;
    }

    const label =
      prefabSlot.currentFile?.file.label ??
      prefabDocument?.name ??
      "this prefab";
    const confirmed = window.confirm(
      `Delete ${label}? This removes the prefab file from the repo.${prefabSlot.dirty ? " Unsaved changes will be lost." : ""} Worlds that still reference it will fail to compile until updated.`,
    );
    if (!confirmed) {
      return;
    }

    setError(null);
    setPrefabFileMutationPending(true);

    const nextPrefabPath =
      prefabFiles.find((file) => file.relativePath !== selectedPath)
        ?.relativePath ?? null;

    try {
      await fetchJson<{ ok: true }>("/api/content", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          path: selectedPath,
        }),
      });

      prefabSlot.setSelectedPath(nextPrefabPath);
      setWorldPrefabSelection(
        nextPrefabPath
          ? "prefab:root"
          : worldDocument
            ? "world:root"
            : "prefab:root",
      );
      await refreshContentIndex();
      setError(null);
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Could not delete the prefab file.",
      );
    } finally {
      setPrefabFileMutationPending(false);
    }
  }

  function attemptSelectFile(nextPath: string) {
    const file = files.find((entry) => entry.relativePath === nextPath);
    if (!file) {
      return;
    }
    switch (file.kind) {
      case "world":
        selectWorldPath(nextPath);
        break;
      case "unlock":
        selectUnlockPath(nextPath);
        break;
      case "prefab":
        selectPrefabPath(nextPath);
        break;
      case "map":
        selectMapPath(nextPath);
        break;
      case "character":
        selectCharacterPath(nextPath);
        break;
      case "script":
        selectScriptPath(nextPath);
        break;
    }
    window.requestAnimationFrame(() => setFileModalOpen(false));
  }

  async function syncAssets() {
    setError(null);
    setAssetSyncPending(true);
    try {
      const payload = await fetchJson<AssetSyncResponse>("/api/assets-sync", {
        method: "POST",
      });
      setAssets(payload.assets);
      setManagedAssets(payload.managedAssets);
      setAssetBaseUrl(payload.assetBaseUrl);
    } catch (syncError) {
      setError(
        syncError instanceof Error
          ? syncError.message
          : "Could not sync assets.",
      );
    } finally {
      setAssetSyncPending(false);
    }
  }

  const allSlots = [
    worldSlot,
    unlockSlot,
    prefabSlot,
    mapSlot,
    characterSlot,
    scriptSlot,
  ] as const;
  const hasDirtyDocuments = allSlots.some((slot) => slot.dirty);
  const hasBlockingDirtySourceError = allSlots.some(
    (slot) => slot.dirty && Boolean(slot.sourceError),
  );

  async function saveAllDirtyDocuments() {
    setError(null);
    for (const slot of allSlots) {
      if (!slot.dirty) {
        continue;
      }
      const result = await slot.save();
      if (!result.ok) {
        setError(result.error ?? "Could not save the current document.");
        return false;
      }
    }
    return true;
  }

  async function compileContent() {
    setError(null);
    const saved = await saveAllDirtyDocuments();
    if (!saved) {
      return;
    }
    try {
      const payload = await fetchJson<{ compiled: CompiledContentBundle }>(
        "/api/compile",
        {
          method: "POST",
        },
      );
      startTransition(() => {
        setCompiled(payload.compiled);
        setPreviewResetSeed((current) => current + 1);
      });
    } catch (compileError) {
      setError(
        compileError instanceof Error
          ? compileError.message
          : "Could not compile content.",
      );
    }
  }

  const activeSourceSlot =
    activeTab === "worldPrefab"
      ? worldPrefabSelection.startsWith("prefab:")
        ? prefabSlot
        : worldSlot
      : activeTab === "unlock"
        ? unlockSlot
        : activeTab === "map"
          ? mapSlot
          : activeTab === "character"
            ? characterSlot
            : scriptSlot;
  const deferredSource = useDeferredValue(activeSourceSlot.draftSource);
  const debugSourcePreview = useMemo(() => {
    try {
      return JSON.stringify(parse(deferredSource), null, 2);
    } catch {
      return null;
    }
  }, [deferredSource]);
  const errorMessages = [
    error,
    ...allSlots.map((slot) => slot.error),
    ...allSlots
      .filter((slot) => slot.dirty && slot.sourceError)
      .map((slot) => `Source error: ${slot.sourceError}`),
  ].filter(
    (message, index, array): message is string =>
      Boolean(message) && array.indexOf(message) === index,
  );

  const debugSourcePanel = showDebug ? (
    <Panel title="Debug source" subtitle="Raw JSONC.">
      {activeSourceSlot.currentFile ? (
        <div className="editor-stack">
          <textarea
            className="editor-source"
            spellCheck={false}
            value={activeSourceSlot.draftSource}
            onChange={(event) =>
              activeSourceSlot.applySourceChange(event.currentTarget.value)
            }
          />
          <div className="editor-source-note">
            Structured edits reserialize this file. Save stays blocked until the
            source parses again.
          </div>
        </div>
      ) : (
        <EmptyState title="No file open" body="Open a file." />
      )}
    </Panel>
  ) : null;

  const debugMetaPanel = showDebug ? (
    <Panel title="Debug" subtitle="Compile counts and a raw preview.">
      <div className="editor-stack">
        <div className="editor-summary-grid">
          <SummaryTile label="Worlds" value={String(compiled.worlds.length)} />
          <SummaryTile label="Maps" value={String(compiled.maps.length)} />
          <SummaryTile
            label="Unlocks"
            value={String(compiled.unlocks.length)}
          />
          <SummaryTile
            label="Characters"
            value={String(compiled.characters.length)}
          />
          <SummaryTile
            label="Prefabs"
            value={String(compiled.prefabs.length)}
          />
          <SummaryTile
            label="Script packs"
            value={String(compiled.scripts.length)}
          />
        </div>
        <div className="editor-stack-tight">
          <div className="editor-label">Preview</div>
          <pre className="editor-json-preview">
            {debugSourcePreview
              ? debugSourcePreview.slice(0, 900)
              : "Source is not valid JSONC yet."}
          </pre>
        </div>
      </div>
    </Panel>
  ) : null;

  function startInspectorResize(event: React.PointerEvent<HTMLDivElement>) {
    if (!tabLayoutRef.current) {
      return;
    }
    event.preventDefault();
    setColumnResizeState({
      startX: event.clientX,
      startWidth: inspectorWidth,
      containerWidth: tabLayoutRef.current.getBoundingClientRect().width,
    });
  }

  function startWorldStageResize(event: React.PointerEvent<HTMLDivElement>) {
    if (!worldPrefabStackRef.current) {
      return;
    }
    event.preventDefault();
    setRowResizeState({
      startY: event.clientY,
      startRatio: worldStageRatio,
      availableHeight:
        worldPrefabStackRef.current.getBoundingClientRect().height -
        EDITOR_SPLITTER_SIZE,
    });
  }

  const tabLayoutStyle = {
    "--editor-inspector-width": `${inspectorWidth}px`,
  } as CSSProperties;

  const worldPrefabStackStyle = {
    "--editor-world-stage-size": `calc((100% - var(--editor-splitter-size)) * ${worldStageRatio})`,
    "--editor-prefab-library-size": `calc((100% - var(--editor-splitter-size)) * ${1 - worldStageRatio})`,
  } as CSSProperties;

  const worldStageControls =
    worldFiles.length > 0 || worldDocument ? (
      <div className="editor-stage-panel-controls">
        {worldFiles.length > 0 ? (
          <select
            aria-label="World file"
            className="editor-select editor-inline-select editor-inline-select-compact"
            value={worldSlot.selectedPath ?? ""}
            onChange={(event) => selectWorldPath(event.currentTarget.value)}
          >
            {worldFiles.map((file) => (
              <option key={file.relativePath} value={file.relativePath}>
                {file.label}
              </option>
            ))}
          </select>
        ) : null}
        {worldDocument ? (
          <label className="editor-zoom editor-zoom-compact">
            <input
              aria-label="World stage zoom"
              type="range"
              min="0.45"
              max="1.2"
              step="0.05"
              value={sceneZoom}
              onChange={(event) =>
                setSceneZoom(Number(event.currentTarget.value))
              }
            />
            <strong>{Math.round(sceneZoom * 100)}%</strong>
          </label>
        ) : null}
      </div>
    ) : null;
  const canDeleteSelectedPrefabFile =
    worldPrefabSelection.startsWith("prefab:") &&
    Boolean(prefabSlot.selectedPath);
  const prefabLibraryActions = (
    <>
      <Button
        tone="ghost"
        onClick={() => void createPrefabFile()}
        disabled={prefabFileMutationPending}
      >
        New prefab
      </Button>
      <Button
        tone="ghost"
        onClick={() => void deleteSelectedPrefabFile()}
        disabled={!canDeleteSelectedPrefabFile || prefabFileMutationPending}
      >
        Delete prefab
      </Button>
    </>
  );

  const worldPrefabInspector = (() => {
    if (worldPrefabSelection.startsWith("prefab:")) {
      if (!prefabDocument) {
        return (
          <Panel
            title="Prefab"
            className="editor-panel-fill editor-panel-scroll"
          >
            <EmptyState
              title={
                prefabSlot.isLoading ? "Loading prefab" : "No prefab selected"
              }
              body="Pick one from the library."
            />
          </Panel>
        );
      }

      const prefabTags = getPrefabTags(prefabDocument);
      const resolvedPrefabComponents =
        getResolvedPrefabComponents(prefabDocument);

      return (
        <Panel
          title={prefabDocument.name || prefabDocument.id || "Prefab"}
          subtitle="Prefab"
          className="editor-panel-fill editor-panel-scroll"
        >
          <div className="editor-stack">
            <div className="editor-two-column">
              <TextField
                label="ID"
                value={prefabDocument.id}
                onChange={(value) =>
                  updatePrefab((prefab) => ({ ...prefab, id: value }))
                }
              />
              <TextField
                label="Name"
                value={prefabDocument.name}
                onChange={(value) =>
                  updatePrefab((prefab) => ({ ...prefab, name: value }))
                }
              />
            </div>
            <div className="editor-two-column">
              <NumberField
                label="Width"
                value={prefabDocument.defaultWidth}
                min={1}
                onChange={(value) =>
                  updatePrefab((prefab) => ({ ...prefab, defaultWidth: value }))
                }
              />
              <NumberField
                label="Height"
                value={prefabDocument.defaultHeight}
                min={1}
                onChange={(value) =>
                  updatePrefab((prefab) => ({
                    ...prefab,
                    defaultHeight: value,
                  }))
                }
              />
            </div>
            <div className="editor-stack-tight editor-inspector-section">
              <div className="editor-section-head editor-inspector-section-head">
                <div>
                  <div className="editor-label editor-inspector-section-title">
                    Tags
                  </div>
                  <div className="editor-inline-card-copy">
                    Library filters for authoring only.
                  </div>
                </div>
              </div>
              <div className="editor-prefab-tag-toolbar">
                <input
                  className="editor-input"
                  value={prefabTagDraft}
                  onChange={(event) =>
                    setPrefabTagDraft(event.currentTarget.value)
                  }
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") {
                      return;
                    }
                    event.preventDefault();
                    addPrefabTag();
                  }}
                  placeholder="Add tag"
                />
                <Button
                  tone="ghost"
                  onClick={addPrefabTag}
                  disabled={!normalizePrefabTag(prefabTagDraft)}
                >
                  Add tag
                </Button>
              </div>
              {prefabTags.length > 0 ? (
                <div className="editor-prefab-tag-list">
                  {prefabTags.map((tag) => (
                    <button
                      key={tag}
                      className="editor-tag"
                      onClick={() => removePrefabTag(tag)}
                      type="button"
                    >
                      {tag}
                      <span aria-hidden="true">x</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="editor-inline-card">
                  <div className="editor-inline-card-title">No tags yet</div>
                </div>
              )}
            </div>
            <div className="editor-stack-tight editor-inspector-section">
              <div className="editor-section-head editor-inspector-section-head">
                <div>
                  <div className="editor-label editor-inspector-section-title">
                    Parameters
                  </div>
                  <div className="editor-inline-card-copy">
                    Per-instance values.
                  </div>
                </div>
                <Button
                  tone="ghost"
                  onClick={() => {
                    const nextParameter = createParameterDefinition(
                      prefabDocument.parameters.map(
                        (parameter) => parameter.key,
                      ),
                    );
                    updatePrefab((prefab) => ({
                      ...prefab,
                      parameters: [...prefab.parameters, nextParameter],
                    }));
                  }}
                >
                  Add parameter
                </Button>
              </div>
              {prefabDocument.parameters.length === 0 ? (
                <div className="editor-inline-card">
                  <div className="editor-inline-card-title">No parameters</div>
                </div>
              ) : (
                prefabDocument.parameters.map((parameter, index) => (
                  <PrefabParameterEditor
                    key={`${parameter.key}-${index}`}
                    parameter={parameter}
                    onChange={(nextParameter) =>
                      updatePrefab((prefab) => ({
                        ...prefab,
                        parameters: prefab.parameters.map((item, itemIndex) =>
                          itemIndex === index ? nextParameter : item,
                        ),
                      }))
                    }
                    onDelete={() =>
                      updatePrefab((prefab) => ({
                        ...prefab,
                        parameters: prefab.parameters.filter(
                          (_, itemIndex) => itemIndex !== index,
                        ),
                      }))
                    }
                  />
                ))
              )}
            </div>

            <div className="editor-stack-tight editor-inspector-section">
              <div className="editor-section-head editor-inspector-section-head">
                <div>
                  <div className="editor-label editor-inspector-section-title">
                    Components
                  </div>
                  <div className="editor-inline-card-copy">Prefab stack.</div>
                </div>
                <Button
                  tone="ghost"
                  onClick={() =>
                    updatePrefab((prefab) => ({
                      ...prefab,
                      components: [
                        ...prefab.components,
                        createPrefabComponent(
                          "sprite",
                          prefab.components.map((component) => component.id),
                        ),
                      ],
                    }))
                  }
                >
                  Add component
                </Button>
              </div>
              {prefabDocument.components.length === 0 ? (
                <div className="editor-inline-card">
                  <div className="editor-inline-card-title">No components</div>
                </div>
              ) : (
                prefabDocument.components.map((component, index) => (
                  <PrefabComponentEditor
                    key={component.id}
                    component={component}
                    parameters={prefabDocument.parameters}
                    resolvedPrefabComponents={resolvedPrefabComponents}
                    prefabDefaultSize={{
                      width: prefabDocument.defaultWidth,
                      height: prefabDocument.defaultHeight,
                    }}
                    unlockOptions={unlockOptions}
                    assetLookup={assetLookup}
                    assetBaseUrl={assetBaseUrl}
                    managedAssets={managedAssets}
                    onChange={(nextComponent) =>
                      updatePrefab((prefab) => ({
                        ...prefab,
                        components: prefab.components.map((item, itemIndex) =>
                          itemIndex === index ? nextComponent : item,
                        ),
                      }))
                    }
                    onDelete={() =>
                      updatePrefab((prefab) => ({
                        ...prefab,
                        components: prefab.components.filter(
                          (_, itemIndex) => itemIndex !== index,
                        ),
                      }))
                    }
                  />
                ))
              )}
            </div>

            <div className="editor-stack-tight editor-inspector-section">
              <div className="editor-section-head editor-inspector-section-head">
                <div>
                  <div className="editor-label editor-inspector-section-title">
                    Character interaction
                  </div>
                  <div className="editor-inline-card-copy">
                    Optional `prefab_interaction` script for the main character.
                  </div>
                </div>
                {prefabDocument.interactionScript ? (
                  <Button
                    tone="ghost"
                    onClick={() =>
                      updatePrefab((prefab) => ({
                        ...prefab,
                        interactionScript: null,
                      }))
                    }
                  >
                    Remove script
                  </Button>
                ) : (
                  <Button
                    tone="ghost"
                    onClick={() =>
                      updatePrefab((prefab) => ({
                        ...prefab,
                        interactionScript: {
                          entryBeatId: "interaction_intro",
                          beats: [
                            {
                              id: "interaction_intro",
                              type: "line",
                              text: "{{characterName}} notices the {{prefabId}}.",
                              nextBeatId: null,
                            },
                          ],
                        },
                      }))
                    }
                  >
                    Add script
                  </Button>
                )}
              </div>

              {!prefabDocument.interactionScript ? (
                <div className="editor-inline-card">
                  <div className="editor-inline-card-title">
                    No interaction script
                  </div>
                </div>
              ) : (
                <>
                  <SelectField
                    label="Entry beat"
                    value={prefabDocument.interactionScript.entryBeatId}
                    onChange={(value) =>
                      updatePrefab((prefab) => ({
                        ...prefab,
                        interactionScript: prefab.interactionScript
                          ? {
                              ...prefab.interactionScript,
                              entryBeatId: value,
                            }
                          : null,
                      }))
                    }
                    options={prefabDocument.interactionScript.beats.map(
                      (beat) => ({
                        value: beat.id,
                        label: beat.id,
                      }),
                    )}
                  />

                  <div className="editor-stack-tight">
                    <div className="editor-label">Add beat</div>
                    <div className="editor-chip-grid">
                      {scriptBeatTypeOptions.map((beatType) => (
                        <button
                          key={beatType}
                          className="editor-tag"
                          onClick={() =>
                            updatePrefab((prefab) => ({
                              ...prefab,
                              interactionScript: prefab.interactionScript
                                ? {
                                    ...prefab.interactionScript,
                                    beats: [
                                      ...prefab.interactionScript.beats,
                                      ...createScriptBeatInsertions(
                                        beatType,
                                        prefab.interactionScript.beats.map(
                                          (beat) => beat.id,
                                        ),
                                      ),
                                    ],
                                  }
                                : null,
                            }))
                          }
                          type="button"
                        >
                          {SCRIPT_BEAT_TYPE_META[beatType].label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <ScriptGraphEditor
                    script={prefabDocument.interactionScript}
                    title="Interaction flow"
                    copy="Edit the prefab interaction directly in the graph so every split stays visible."
                    onChangeBeat={(beatIndex, nextBeat) =>
                      updatePrefab((prefab) => {
                        if (!prefab.interactionScript) {
                          return prefab;
                        }
                        const previousBeat =
                          prefab.interactionScript.beats[beatIndex];
                        if (!previousBeat) {
                          return prefab;
                        }
                        const nextInteractionScript =
                          renamePrefabInteractionBeatReferences(
                            {
                              ...prefab.interactionScript,
                              beats: prefab.interactionScript.beats.map(
                                (item, itemIndex) =>
                                  itemIndex === beatIndex ? nextBeat : item,
                              ),
                            },
                            previousBeat.id,
                            nextBeat.id,
                          );
                        return {
                          ...prefab,
                          interactionScript: nextInteractionScript,
                        };
                      })
                    }
                    onDeleteBeat={(beatIndex) =>
                      updatePrefab((prefab) => ({
                        ...prefab,
                        interactionScript: prefab.interactionScript
                          ? {
                              ...prefab.interactionScript,
                              beats: prefab.interactionScript.beats.filter(
                                (_, itemIndex) => itemIndex !== beatIndex,
                              ),
                            }
                          : null,
                      }))
                    }
                    onMoveBeat={(beatIndex, direction) =>
                      updatePrefab((prefab) => {
                        if (!prefab.interactionScript) {
                          return prefab;
                        }
                        const nextIndex = beatIndex + direction;
                        if (
                          nextIndex < 0 ||
                          nextIndex >= prefab.interactionScript.beats.length
                        ) {
                          return prefab;
                        }
                        const nextBeats = [...prefab.interactionScript.beats];
                        [nextBeats[beatIndex], nextBeats[nextIndex]] = [
                          nextBeats[nextIndex],
                          nextBeats[beatIndex],
                        ];
                        return {
                          ...prefab,
                          interactionScript: {
                            ...prefab.interactionScript,
                            beats: nextBeats,
                          },
                        };
                      })
                    }
                  />
                </>
              )}
            </div>
          </div>
        </Panel>
      );
    }

    if (!worldDocument) {
      return (
        <Panel title="World" className="editor-panel-fill editor-panel-scroll">
          <EmptyState title="No world selected" body="Open a world file." />
        </Panel>
      );
    }

    if (worldPrefabSelection === "world:root") {
      return (
        <Panel
          title={worldDocument.name || worldDocument.id || "World"}
          subtitle="World"
          className="editor-panel-fill editor-panel-scroll"
        >
          <div className="editor-stack">
            <div className="editor-two-column">
              <TextField
                label="ID"
                value={worldDocument.id}
                onChange={(value) =>
                  updateWorld((world) => ({ ...world, id: value }))
                }
              />
              <TextField
                label="Map"
                value={worldDocument.mapId}
                onChange={(value) =>
                  updateWorld((world) => ({ ...world, mapId: value }))
                }
              />
            </div>
            <div className="editor-two-column">
              <TextField
                label="Name"
                value={worldDocument.name}
                onChange={(value) =>
                  updateWorld((world) => ({ ...world, name: value }))
                }
              />
              <SelectField
                label="Scope"
                value={worldDocument.scopeType}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    scopeType: value as (typeof scopeTypeOptions)[number],
                  }))
                }
                options={scopeTypeOptions.map((option) => ({
                  value: option,
                  label: formatTitle(option),
                }))}
              />
            </div>
            <div className="editor-two-column">
              <NumberField
                label="Width"
                value={worldDocument.width}
                min={240}
                onChange={(value) =>
                  updateWorld((world) => ({ ...world, width: value }))
                }
              />
              <NumberField
                label="Height"
                value={worldDocument.height}
                min={240}
                onChange={(value) =>
                  updateWorld((world) => ({ ...world, height: value }))
                }
              />
            </div>
            <TextField
              label="Entry tag"
              value={worldDocument.entryMessageTag}
              onChange={(value) =>
                updateWorld((world) => ({ ...world, entryMessageTag: value }))
              }
            />
            <div className="editor-two-column">
              <ColorField
                label="Background"
                value={worldDocument.background.color}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    background: { ...world.background, color: value },
                  }))
                }
              />
              <ColorField
                label="Accent"
                value={worldDocument.background.accentColor}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    background: { ...world.background, accentColor: value },
                  }))
                }
              />
            </div>
            <NullableManagedAssetField
              label="Texture"
              value={worldDocument.background.textureAssetKey}
              onChange={(value) =>
                updateWorld((world) => ({
                  ...world,
                  background: {
                    ...world.background,
                    textureAssetKey: value,
                  },
                }))
              }
              assets={managedAssets.filter(isManagedImageAsset)}
              hint="Repeats across the whole scene."
              searchPlaceholder="Search synced images"
              emptyLabel="No background texture"
            />
            <NumberField
              label="Texture scale"
              value={worldDocument.background.textureScale}
              min={0.1}
              step={0.1}
              onChange={(value) =>
                updateWorld((world) => ({
                  ...world,
                  background: {
                    ...world.background,
                    textureScale: value,
                  },
                }))
              }
            />
          </div>
        </Panel>
      );
    }

    if (worldPrefabSelection.startsWith("world:placement:")) {
      const placementId = worldPrefabSelection.replace("world:placement:", "");
      const placement =
        worldDocument.placements.find((item) => item.id === placementId) ??
        null;
      if (!placement) {
        return null;
      }
      const prefab = prefabLookup.get(placement.prefabId) ?? null;
      const selectedPlacementId = placement.id;
      const placementIndex = worldDocument.placements.findIndex(
        (item) => item.id === placement.id,
      );
      const placementCount = worldDocument.placements.length;
      const parameters = prefab?.parameters ?? [];
      const prefabPath = prefab
        ? (prefabPathById.get(prefab.id) ?? null)
        : null;
      const resolvedPrefabComponents = getResolvedPrefabComponents(
        prefab,
        placement.parameterValues,
      );
      const resolvedPlacementObject = getResolvedPlacementObject(
        placement,
        prefab,
      );
      const navigationLink = getWorldObjectNavigationLinkComponent(
        resolvedPlacementObject,
      );
      const resolvedPrefabNavigationLink = resolvedPrefabComponents.find(
        (component) => component.type === "navigation_link",
      );
      const baseNavigationLink =
        prefab?.components.find(
          (
            component,
          ): component is Extract<
            PrefabDefinition["components"][number],
            { type: "navigation_link" }
          > => component.type === "navigation_link",
        ) ?? null;
      const baseLabelComponent =
        prefab?.components.find(
          (
            component,
          ): component is Extract<
            PrefabDefinition["components"][number],
            { type: "label" }
          > => component.type === "label",
        ) ?? null;
      const labelOverrideComponent = baseLabelComponent
        ? placement.components.find(
            (component) =>
              component.id === baseLabelComponent.id &&
              component.type === "label",
          )
        : placement.components.find((component) => component.type === "label");
      const inheritedLabel = (() => {
        const baseLabel = resolvedPrefabComponents.find(
          (component) => component.type === "label",
        );
        return baseLabel?.type === "label"
          ? baseLabel.text
          : (prefab?.name ?? placement.id);
      })();
      const targetWorldOptions = navigationLink
        ? [
            {
              value: "",
              label: baseNavigationLink
                ? `Use prefab target (${resolvedPrefabNavigationLink?.type === "navigation_link" ? resolvedPrefabNavigationLink.targetWorldId : navigationLink.targetWorldId})`
                : "Clear target",
            },
            ...worldOptions,
          ]
        : worldOptions;
      const placementBehaviorComponents = placement.components.filter(
        (
          component,
        ): component is Extract<
          WorldPlacement["components"][number],
          { type: "behavior" }
        > => component.type === "behavior",
      );
      const placementRenderTransform = getWorldObjectRenderTransform(
        resolvedPlacementObject,
      );
      const inheritedRenderTransform = getResolvedPrefabRenderTransform(
        prefab,
        placement.parameterValues,
      );
      const renderTransformOverride = getRenderTransformComponent(
        placement.components,
      );
      const canMovePlacementBackward = placementIndex > 0;
      const canMovePlacementForward =
        placementIndex >= 0 && placementIndex < placementCount - 1;

      function reorderSelectedPlacement(targetIndex: number) {
        updateWorld((world) => {
          const currentIndex = world.placements.findIndex(
            (item) => item.id === selectedPlacementId,
          );
          if (currentIndex === -1) {
            return world;
          }

          const nextIndex = clamp(targetIndex, 0, world.placements.length - 1);
          if (currentIndex === nextIndex) {
            return world;
          }

          return {
            ...world,
            placements: moveArrayItem(
              world.placements,
              currentIndex,
              nextIndex,
            ),
          };
        });
      }

      return (
        <Panel
          title={placementLabel(placement, prefab)}
          subtitle="Instance"
          className="editor-panel-fill editor-panel-scroll"
        >
          <div className="editor-stack">
            <div className="editor-inline-card">
              <div className="editor-inline-card-head">
                <div>
                  <div className="editor-inline-card-title">
                    {prefab?.name ?? placement.prefabId}
                  </div>
                  <p className="editor-inline-card-copy">Instance overrides.</p>
                </div>
                {prefabPath ? (
                  <Button
                    tone="ghost"
                    onClick={() => selectPrefabPath(prefabPath)}
                  >
                    Open prefab
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="editor-inline-actions">
              <Button
                tone="ghost"
                onClick={() => {
                  const duplicateId = makeUniqueId(
                    placement.id,
                    worldDocument.placements.map((item) => item.id),
                  );
                  updateWorld((world) => ({
                    ...world,
                    placements: [
                      ...world.placements,
                      {
                        ...placement,
                        id: duplicateId,
                        x: placement.x + 40,
                        y: placement.y + 40,
                      },
                    ],
                  }));
                  setWorldPrefabSelection(`world:placement:${duplicateId}`);
                }}
              >
                Duplicate
              </Button>
              <Button
                tone="ghost"
                onClick={() => {
                  updateWorld((world) => ({
                    ...world,
                    placements: world.placements.filter(
                      (item) => item.id !== placement.id,
                    ),
                  }));
                  setWorldPrefabSelection("world:root");
                }}
              >
                Delete
              </Button>
            </div>

            <div className="editor-inline-card">
              <div className="editor-inline-card-head">
                <div>
                  <div className="editor-inline-card-title">Order</div>
                  <p className="editor-inline-card-copy">
                    Later items draw on top in the stage and runtime.
                  </p>
                </div>
                <div className="editor-inline-card-copy">
                  {placementIndex + 1} of {placementCount}
                </div>
              </div>
              <div className="editor-pill-row">
                <Button
                  tone="ghost"
                  onClick={() => reorderSelectedPlacement(0)}
                  disabled={!canMovePlacementBackward}
                >
                  Send to back
                </Button>
                <Button
                  tone="ghost"
                  onClick={() => reorderSelectedPlacement(placementIndex - 1)}
                  disabled={!canMovePlacementBackward}
                >
                  Backward
                </Button>
                <Button
                  tone="ghost"
                  onClick={() => reorderSelectedPlacement(placementIndex + 1)}
                  disabled={!canMovePlacementForward}
                >
                  Forward
                </Button>
                <Button
                  tone="ghost"
                  onClick={() => reorderSelectedPlacement(placementCount - 1)}
                  disabled={!canMovePlacementForward}
                >
                  Bring to front
                </Button>
              </div>
            </div>

            <div className="editor-two-column">
              <TextField
                label="ID"
                value={placement.id}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    placements: world.placements.map((item) =>
                      item.id === placement.id ? { ...item, id: value } : item,
                    ),
                  }))
                }
              />
              <SelectField
                label="Prefab"
                value={placement.prefabId}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    placements: world.placements.map((item) =>
                      item.id === placement.id
                        ? { ...item, prefabId: value }
                        : item,
                    ),
                  }))
                }
                options={prefabLibrary.map((prefabItem) => ({
                  value: prefabItem.id,
                  label: prefabItem.name,
                }))}
              />
            </div>
            <div className="editor-two-column">
              <NumberField
                label="X"
                value={placement.x}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    placements: world.placements.map((item) =>
                      item.id === placement.id ? { ...item, x: value } : item,
                    ),
                  }))
                }
              />
              <NumberField
                label="Y"
                value={placement.y}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    placements: world.placements.map((item) =>
                      item.id === placement.id ? { ...item, y: value } : item,
                    ),
                  }))
                }
              />
            </div>
            <div className="editor-two-column">
              <NullableNumberField
                label="Width"
                value={placement.width}
                placeholder={String(prefab?.defaultWidth ?? "")}
                hint={
                  placement.width === null
                    ? prefab
                      ? `Blank uses ${prefab.defaultWidth}.`
                      : "Only override when needed."
                    : "Instance only."
                }
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    placements: world.placements.map((item) =>
                      item.id === placement.id
                        ? {
                            ...item,
                            width:
                              value !== null && value === prefab?.defaultWidth
                                ? null
                                : value,
                          }
                        : item,
                    ),
                  }))
                }
              />
              <NullableNumberField
                label="Height"
                value={placement.height}
                placeholder={String(prefab?.defaultHeight ?? "")}
                hint={
                  placement.height === null
                    ? prefab
                      ? `Blank uses ${prefab.defaultHeight}.`
                      : "Only override when needed."
                    : "Instance only."
                }
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    placements: world.placements.map((item) =>
                      item.id === placement.id
                        ? {
                            ...item,
                            height:
                              value !== null && value === prefab?.defaultHeight
                                ? null
                                : value,
                          }
                        : item,
                    ),
                  }))
                }
              />
            </div>
            <div className="editor-inline-card">
              <div className="editor-inline-card-head">
                <div>
                  <div className="editor-inline-card-title">Transform</div>
                  <p className="editor-inline-card-copy">Instance only.</p>
                </div>
                {renderTransformOverride ? (
                  <Button
                    tone="ghost"
                    onClick={() =>
                      updateWorld((world) => ({
                        ...world,
                        placements: world.placements.map((item) =>
                          item.id === placement.id
                            ? removePlacementComponentById(
                                item,
                                renderTransformOverride.id,
                              )
                            : item,
                        ),
                      }))
                    }
                  >
                    Reset
                  </Button>
                ) : null}
              </div>
              <div className="editor-two-column">
                <NumberField
                  label="Scale X"
                  value={placementRenderTransform.scaleX}
                  min={-4}
                  max={4}
                  step={0.1}
                  hint="Negative flips horizontally."
                  onChange={(value) =>
                    updateWorld((world) => ({
                      ...world,
                      placements: world.placements.map((item) =>
                        item.id === placement.id
                          ? upsertPlacementRenderTransform(item, prefab, {
                              ...placementRenderTransform,
                              scaleX: clampEditorRenderScale(
                                value,
                                placementRenderTransform.scaleX,
                              ),
                            })
                          : item,
                      ),
                    }))
                  }
                />
                <NumberField
                  label="Scale Y"
                  value={placementRenderTransform.scaleY}
                  min={-4}
                  max={4}
                  step={0.1}
                  hint={`Final size ${formatEditorNumber(resolvedPlacementObject.width)} x ${formatEditorNumber(resolvedPlacementObject.height)}. Negative flips vertically.`}
                  onChange={(value) =>
                    updateWorld((world) => ({
                      ...world,
                      placements: world.placements.map((item) =>
                        item.id === placement.id
                          ? upsertPlacementRenderTransform(item, prefab, {
                              ...placementRenderTransform,
                              scaleY: clampEditorRenderScale(
                                value,
                                placementRenderTransform.scaleY,
                              ),
                            })
                          : item,
                      ),
                    }))
                  }
                />
              </div>
              <NumberField
                label="Rotation"
                value={placementRenderTransform.rotationDeg}
                min={-180}
                max={180}
                step={1}
                hint={`Inherited ${formatEditorNumber(inheritedRenderTransform.scaleX)} x ${formatEditorNumber(inheritedRenderTransform.scaleY)} at ${formatEditorNumber(inheritedRenderTransform.rotationDeg)}deg.`}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    placements: world.placements.map((item) =>
                      item.id === placement.id
                        ? upsertPlacementRenderTransform(item, prefab, {
                            ...placementRenderTransform,
                            rotationDeg: normalizeRotationDeg(value),
                          })
                        : item,
                    ),
                  }))
                }
              />
            </div>
            <TextField
              label="Text"
              value={
                labelOverrideComponent?.type === "label"
                  ? String(labelOverrideComponent.text)
                  : ""
              }
              hint={`Blank uses: ${inheritedLabel}.`}
              placeholder={inheritedLabel}
              onChange={(value) =>
                updateWorld((world) => ({
                  ...world,
                  placements: world.placements.map((item) =>
                    item.id === placement.id
                      ? (() => {
                          if (!value.trim() || value === inheritedLabel) {
                            return labelOverrideComponent
                              ? removePlacementComponentById(
                                  item,
                                  labelOverrideComponent.id,
                                )
                              : item;
                          }

                          const template = baseLabelComponent
                            ? baseLabelComponent
                            : (createPrefabComponent(
                                "label",
                                item.components.map(
                                  (component) => component.id,
                                ),
                              ) as Extract<PrefabComponent, { type: "label" }>);

                          return upsertPlacementComponent(item, {
                            ...template,
                            id: template.id,
                            text: value,
                          });
                        })()
                      : item,
                  ),
                }))
              }
            />
            {navigationLink ? (
              <SelectField
                label="World"
                value={
                  baseNavigationLink
                    ? navigationLink.targetWorldId ===
                      (resolvedPrefabNavigationLink?.type === "navigation_link"
                        ? resolvedPrefabNavigationLink.targetWorldId
                        : navigationLink.targetWorldId)
                      ? ""
                      : navigationLink.targetWorldId
                    : navigationLink.targetWorldId
                }
                hint="Only change this when this placed door or link should go somewhere different from the prefab."
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    placements: world.placements.map((item) =>
                      item.id === placement.id
                        ? (() => {
                            if (
                              baseNavigationLink &&
                              (!value ||
                                value ===
                                  (resolvedPrefabNavigationLink?.type ===
                                  "navigation_link"
                                    ? resolvedPrefabNavigationLink.targetWorldId
                                    : ""))
                            ) {
                              return removePlacementComponentById(
                                item,
                                baseNavigationLink.id,
                              );
                            }
                            if (!value && !baseNavigationLink) {
                              return removePlacementComponentById(
                                item,
                                navigationLink.id,
                              );
                            }

                            const template =
                              baseNavigationLink?.type === "navigation_link"
                                ? baseNavigationLink
                                : navigationLink;
                            return upsertPlacementComponent(item, {
                              ...template,
                              targetWorldId: value,
                            });
                          })()
                        : item,
                    ),
                  }))
                }
                options={targetWorldOptions}
              />
            ) : null}
            <div className="editor-stack-tight">
              <div className="editor-section-head">
                <div>
                  <div className="editor-label">Behaviors</div>
                  <div className="editor-inline-card-copy">Instance only.</div>
                </div>
                <Button
                  tone="ghost"
                  onClick={() => {
                    const nextBehavior = createBehaviorComponent(
                      placement.components.map((component) => component.id),
                    );
                    updateWorld((world) => ({
                      ...world,
                      placements: world.placements.map((item) =>
                        item.id === selectedPlacementId
                          ? {
                              ...item,
                              components: [...item.components, nextBehavior],
                            }
                          : item,
                      ),
                    }));
                  }}
                >
                  Add behavior
                </Button>
              </div>
              {placementBehaviorComponents.length === 0 ? (
                <div className="editor-inline-card">
                  <div className="editor-inline-card-title">No behaviors</div>
                </div>
              ) : (
                placementBehaviorComponents.map((component, componentIndex) => (
                  <div
                    key={`${component.id}-${componentIndex}`}
                    className="editor-inline-card"
                  >
                    <BehaviorEditor
                      rule={component}
                      unlockOptions={unlockOptions}
                      onChange={(nextComponent) =>
                        updateWorld((world) => ({
                          ...world,
                          placements: world.placements.map((item) =>
                            item.id === placement.id
                              ? {
                                  ...item,
                                  components: item.components.map(
                                    (currentComponent) =>
                                      currentComponent.id === component.id
                                        ? nextComponent
                                        : currentComponent,
                                  ),
                                }
                              : item,
                          ),
                        }))
                      }
                      onDelete={() =>
                        updateWorld((world) => ({
                          ...world,
                          placements: world.placements.map((item) =>
                            item.id === placement.id
                              ? {
                                  ...item,
                                  components: item.components.filter(
                                    (currentComponent) =>
                                      currentComponent.id !== component.id,
                                  ),
                                }
                              : item,
                          ),
                        }))
                      }
                    />
                  </div>
                ))
              )}
            </div>

            {parameters.length > 0 ? (
              <div className="editor-stack-tight">
                <div className="editor-label">Parameters</div>
                {parameters.map((parameter) => {
                  const parameterValue =
                    placement.parameterValues[parameter.key] ??
                    parameter.defaultValue;

                  function updateParameterValue(nextValue: ParameterValue) {
                    updateWorld((world) => ({
                      ...world,
                      placements: world.placements.map((item) =>
                        item.id === selectedPlacementId
                          ? {
                              ...item,
                              parameterValues: (() => {
                                const nextValues = {
                                  ...item.parameterValues,
                                };
                                if (nextValue === parameter.defaultValue) {
                                  delete nextValues[parameter.key];
                                } else {
                                  nextValues[parameter.key] = nextValue;
                                }
                                return nextValues;
                              })(),
                            }
                          : item,
                      ),
                    }));
                  }

                  if (parameter.valueType === "toggle") {
                    return (
                      <ToggleField
                        key={parameter.key}
                        label={parameter.label}
                        value={Boolean(parameterValue)}
                        onChange={updateParameterValue}
                      />
                    );
                  }

                  if (parameter.valueType === "number") {
                    return (
                      <NumberField
                        key={parameter.key}
                        label={parameter.label}
                        value={
                          typeof parameterValue === "number"
                            ? parameterValue
                            : 0
                        }
                        onChange={updateParameterValue}
                      />
                    );
                  }

                  if (parameter.valueType === "enum") {
                    return (
                      <SelectField
                        key={parameter.key}
                        label={parameter.label}
                        value={String(parameterValue)}
                        onChange={updateParameterValue}
                        options={parameter.options.map((option) => ({
                          value: option.value,
                          label: option.label,
                        }))}
                      />
                    );
                  }

                  if (parameter.valueType === "image") {
                    return (
                      <ManagedAssetField
                        key={parameter.key}
                        label={parameter.label}
                        value={String(parameterValue)}
                        onChange={updateParameterValue}
                        assets={managedAssets.filter(isManagedImageAsset)}
                        hint="Select a synced asset key."
                        searchPlaceholder="Search synced images"
                        emptyLabel="Select an image asset"
                      />
                    );
                  }

                  return (
                    <TextField
                      key={parameter.key}
                      label={parameter.label}
                      value={String(parameterValue)}
                      onChange={updateParameterValue}
                    />
                  );
                })}
              </div>
            ) : null}
          </div>
        </Panel>
      );
    }

    if (worldPrefabSelection.startsWith("world:navigation:")) {
      const navigationId = worldPrefabSelection.replace(
        "world:navigation:",
        "",
      );
      const navigation =
        worldDocument.navigation.find((item) => item.id === navigationId) ??
        null;
      if (!navigation) {
        return null;
      }
      return (
        <Panel
          title={navigation.label || navigation.id || "Link"}
          subtitle="Link"
          className="editor-panel-fill editor-panel-scroll"
        >
          <div className="editor-stack">
            <div className="editor-inline-actions">
              <Button
                tone="ghost"
                onClick={() => {
                  updateWorld((world) => ({
                    ...world,
                    navigation: world.navigation.filter(
                      (item) => item.id !== navigation.id,
                    ),
                  }));
                  setWorldPrefabSelection("world:root");
                }}
              >
                Delete
              </Button>
            </div>
            <div className="editor-two-column">
              <TextField
                label="ID"
                value={navigation.id}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    navigation: world.navigation.map((item) =>
                      item.id === navigation.id ? { ...item, id: value } : item,
                    ),
                  }))
                }
              />
              <TextField
                label="Label"
                value={navigation.label}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    navigation: world.navigation.map((item) =>
                      item.id === navigation.id
                        ? { ...item, label: value }
                        : item,
                    ),
                  }))
                }
              />
            </div>
            <SelectField
              label="World"
              value={navigation.targetWorldId}
              onChange={(value) =>
                updateWorld((world) => ({
                  ...world,
                  navigation: world.navigation.map((item) =>
                    item.id === navigation.id
                      ? { ...item, targetWorldId: value }
                      : item,
                  ),
                }))
              }
              options={worldOptions}
            />
            <div className="editor-two-column">
              <NumberField
                label="X"
                value={navigation.x}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    navigation: world.navigation.map((item) =>
                      item.id === navigation.id ? { ...item, x: value } : item,
                    ),
                  }))
                }
              />
              <NumberField
                label="Y"
                value={navigation.y}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    navigation: world.navigation.map((item) =>
                      item.id === navigation.id ? { ...item, y: value } : item,
                    ),
                  }))
                }
              />
            </div>
          </div>
        </Panel>
      );
    }

    return null;
  })();

  const mapInspector = (() => {
    if (!mapDocument) {
      return (
        <Panel title="Map" className="editor-panel-fill editor-panel-scroll">
          <EmptyState title="No map selected" body="Open a map file." />
        </Panel>
      );
    }

    if (mapSelection === "map:root") {
      return (
        <Panel
          title={mapDocument.name || mapDocument.id || "Map"}
          subtitle="Map"
          className="editor-panel-fill editor-panel-scroll"
        >
          <div className="editor-stack">
            <div className="editor-two-column">
              <TextField
                label="ID"
                value={mapDocument.id}
                onChange={(value) =>
                  updateMap((map) => ({ ...map, id: value }))
                }
              />
              <TextField
                label="Name"
                value={mapDocument.name}
                onChange={(value) =>
                  updateMap((map) => ({ ...map, name: value }))
                }
              />
            </div>
            <div className="editor-two-column">
              <SelectField
                label="Child start"
                value={mapDocument.initialWorldByScope.child}
                onChange={(value) =>
                  updateMap((map) => ({
                    ...map,
                    initialWorldByScope: {
                      ...map.initialWorldByScope,
                      child: value,
                    },
                  }))
                }
                options={worldOptions}
              />
              <SelectField
                label="Shared start"
                value={mapDocument.initialWorldByScope.family_shared}
                onChange={(value) =>
                  updateMap((map) => ({
                    ...map,
                    initialWorldByScope: {
                      ...map.initialWorldByScope,
                      family_shared: value,
                    },
                  }))
                }
                options={worldOptions}
              />
            </div>
          </div>
        </Panel>
      );
    }

    const nodeId = mapSelection.replace("map:node:", "");
    const node = mapDocument.nodes.find((item) => item.id === nodeId) ?? null;
    if (!node) {
      return null;
    }
    const nodeWorld =
      compiled.worlds.find((item) => item.id === node.worldId) ?? null;
    return (
      <Panel
        title={nodeWorld?.name ?? node.label}
        subtitle="Node"
        className="editor-panel-fill editor-panel-scroll"
      >
        <div className="editor-stack">
          <div className="editor-two-column">
            <Field label="World">
              <div className="editor-input editor-readonly-value">
                {nodeWorld?.name ?? node.label}
              </div>
            </Field>
            <Field label="ID">
              <div className="editor-input editor-readonly-value">
                {node.worldId}
              </div>
            </Field>
          </div>
          <div className="editor-two-column">
            <TextField
              label="Label"
              value={node.label}
              onChange={(value) =>
                updateMap((map) => ({
                  ...map,
                  nodes: map.nodes.map((item) =>
                    item.id === node.id ? { ...item, label: value } : item,
                  ),
                }))
              }
            />
            <Field label="Scope">
              <div className="editor-input editor-readonly-value">
                {formatTitle(nodeWorld?.scopeType ?? node.scopeType)}
              </div>
            </Field>
          </div>
          <div className="editor-two-column">
            <NumberField
              label="X"
              value={node.x}
              onChange={(value) =>
                updateMap((map) => ({
                  ...map,
                  nodes: map.nodes.map((item) =>
                    item.id === node.id ? { ...item, x: value } : item,
                  ),
                }))
              }
            />
            <NumberField
              label="Y"
              value={node.y}
              onChange={(value) =>
                updateMap((map) => ({
                  ...map,
                  nodes: map.nodes.map((item) =>
                    item.id === node.id ? { ...item, y: value } : item,
                  ),
                }))
              }
            />
          </div>
        </div>
      </Panel>
    );
  })();

  const unlockInspector = (() => {
    if (!unlockDocument) {
      return (
        <Panel
          title="Unlocks"
          className="editor-panel-fill editor-panel-scroll"
        >
          <EmptyState title="No unlock catalog" body="Open an unlock file." />
        </Panel>
      );
    }

    if (unlockSelection === "unlock:root") {
      const activeCount = unlockDocument.unlocks.filter(
        (unlock) => unlock.status === "active",
      ).length;
      const retiredCount = unlockDocument.unlocks.length - activeCount;
      return (
        <Panel
          title={unlockSlot.currentFile?.file.label ?? "Unlocks"}
          subtitle="Catalog"
          className="editor-panel-fill editor-panel-scroll"
        >
          <div className="editor-stack">
            <div className="editor-summary-grid">
              <SummaryTile
                label="Unlocks"
                value={String(unlockDocument.unlocks.length)}
              />
              <SummaryTile label="Active" value={String(activeCount)} />
              <SummaryTile label="Retired" value={String(retiredCount)} />
            </div>
            <div className="editor-inline-card">
              <div className="editor-inline-card-title">Authoring notes</div>
              <div className="editor-inline-card-copy">
                Unlocks are permanent progression facts. Each one should point
                at the world objects it unlocks and stay stable over time.
              </div>
            </div>
          </div>
        </Panel>
      );
    }

    const unlockId = unlockSelection.replace("unlock:item:", "");
    const unlock =
      unlockDocument.unlocks.find((entry) => entry.id === unlockId) ?? null;
    if (!unlock) {
      return null;
    }

    const targetObjects = worldObjectsById.get(unlock.worldId) ?? [];
    const prerequisiteOptions = unlockDocument.unlocks
      .filter((candidate) => candidate.id !== unlock.id)
      .map((candidate) => ({
        value: candidate.id,
        label: candidate.name,
      }))
      .sort((left, right) => left.label.localeCompare(right.label));

    return (
      <Panel
        title={unlock.name || unlock.id || "Unlock"}
        subtitle="Unlock"
        className="editor-panel-fill editor-panel-scroll"
      >
        <div className="editor-stack">
          <div className="editor-inline-actions">
            <Button
              tone="ghost"
              onClick={() => {
                const duplicateId = makeUniqueId(
                  unlock.id,
                  unlockDocument.unlocks.map((entry) => entry.id),
                );
                updateUnlockCatalog((catalog) => ({
                  ...catalog,
                  unlocks: [
                    ...catalog.unlocks,
                    {
                      ...unlock,
                      id: duplicateId,
                      name: `${unlock.name} Copy`,
                    },
                  ],
                }));
                setUnlockSelection(`unlock:item:${duplicateId}`);
              }}
            >
              Duplicate
            </Button>
            <Button
              tone="ghost"
              onClick={() => {
                updateUnlockCatalog((catalog) => ({
                  ...catalog,
                  unlocks: catalog.unlocks.filter(
                    (entry) => entry.id !== unlock.id,
                  ),
                }));
                setUnlockSelection("unlock:root");
              }}
            >
              Delete
            </Button>
          </div>

          <div className="editor-two-column">
            <TextField
              label="ID"
              value={unlock.id}
              onChange={(value) => {
                updateUnlockCatalog((catalog) => ({
                  ...catalog,
                  unlocks: catalog.unlocks.map((entry) =>
                    entry.id === unlock.id ? { ...entry, id: value } : entry,
                  ),
                }));
                setUnlockSelection(`unlock:item:${value}`);
              }}
            />
            <TextField
              label="Name"
              value={unlock.name}
              onChange={(value) =>
                updateUnlockCatalog((catalog) => ({
                  ...catalog,
                  unlocks: catalog.unlocks.map((entry) =>
                    entry.id === unlock.id ? { ...entry, name: value } : entry,
                  ),
                }))
              }
            />
          </div>

          <SelectField
            label="Scope"
            value={unlock.ownerScopeType}
            onChange={(value) =>
              updateUnlockCatalog((catalog) => ({
                ...catalog,
                unlocks: catalog.unlocks.map((entry) =>
                  entry.id === unlock.id
                    ? {
                        ...entry,
                        ownerScopeType:
                          value as (typeof scopeTypeOptions)[number],
                      }
                    : entry,
                ),
              }))
            }
            options={scopeTypeOptions.map((option) => ({
              value: option,
              label: formatTitle(option),
            }))}
          />

          <div className="editor-two-column">
            <TextField
              label="Theme"
              value={unlock.theme}
              onChange={(value) =>
                updateUnlockCatalog((catalog) => ({
                  ...catalog,
                  unlocks: catalog.unlocks.map((entry) =>
                    entry.id === unlock.id ? { ...entry, theme: value } : entry,
                  ),
                }))
              }
            />
            <SelectField
              label="Status"
              value={unlock.status}
              onChange={(value) =>
                updateUnlockCatalog((catalog) => ({
                  ...catalog,
                  unlocks: catalog.unlocks.map((entry) =>
                    entry.id === unlock.id
                      ? {
                          ...entry,
                          status: value as (typeof unlockStatusOptions)[number],
                        }
                      : entry,
                  ),
                }))
              }
              options={unlockStatusOptions.map((option) => ({
                value: option,
                label: formatTitle(option),
              }))}
            />
          </div>

          <div className="editor-two-column">
            <NumberField
              label="Sort order"
              value={unlock.sortOrder}
              min={0}
              onChange={(value) =>
                updateUnlockCatalog((catalog) => ({
                  ...catalog,
                  unlocks: catalog.unlocks.map((entry) =>
                    entry.id === unlock.id
                      ? { ...entry, sortOrder: value }
                      : entry,
                  ),
                }))
              }
            />
            <SelectField
              label="World"
              value={unlock.worldId}
              onChange={(value) =>
                updateUnlockCatalog((catalog) => ({
                  ...catalog,
                  unlocks: catalog.unlocks.map((entry) =>
                    entry.id === unlock.id
                      ? { ...entry, worldId: value, objectIds: [] }
                      : entry,
                  ),
                }))
              }
              options={worldOptions}
            />
          </div>

          <TextField
            label="Object ids"
            value={unlock.objectIds.join(", ")}
            onChange={(value) =>
              updateUnlockCatalog((catalog) => ({
                ...catalog,
                unlocks: catalog.unlocks.map((entry) =>
                  entry.id === unlock.id
                    ? { ...entry, objectIds: parseUniqueCommaList(value) }
                    : entry,
                ),
              }))
            }
            hint="One unlock can target several authored objects."
          />
          {targetObjects.length > 0 ? (
            <div className="editor-stack-tight">
              <div className="editor-label">Target objects</div>
              <div className="editor-chip-grid">
                {targetObjects.map((object) => (
                  <button
                    key={object.value}
                    className="editor-tag"
                    data-active={unlock.objectIds.includes(object.value)}
                    onClick={() =>
                      updateUnlockCatalog((catalog) => ({
                        ...catalog,
                        unlocks: catalog.unlocks.map((entry) =>
                          entry.id === unlock.id
                            ? {
                                ...entry,
                                objectIds: toggleStringListValue(
                                  entry.objectIds,
                                  object.value,
                                ),
                              }
                            : entry,
                        ),
                      }))
                    }
                    type="button"
                  >
                    {object.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <TextField
            label="Requires unlock ids"
            value={unlock.requiresUnlockIds.join(", ")}
            onChange={(value) =>
              updateUnlockCatalog((catalog) => ({
                ...catalog,
                unlocks: catalog.unlocks.map((entry) =>
                  entry.id === unlock.id
                    ? {
                        ...entry,
                        requiresUnlockIds: parseUniqueCommaList(value),
                      }
                    : entry,
                ),
              }))
            }
            hint="Leave blank unless this reward should wait for another one."
          />
          {prerequisiteOptions.length > 0 ? (
            <div className="editor-stack-tight">
              <div className="editor-label">Prerequisites</div>
              <div className="editor-chip-grid">
                {prerequisiteOptions.map((option) => (
                  <button
                    key={option.value}
                    className="editor-tag"
                    data-active={unlock.requiresUnlockIds.includes(
                      option.value,
                    )}
                    onClick={() =>
                      updateUnlockCatalog((catalog) => ({
                        ...catalog,
                        unlocks: catalog.unlocks.map((entry) =>
                          entry.id === unlock.id
                            ? {
                                ...entry,
                                requiresUnlockIds: toggleStringListValue(
                                  entry.requiresUnlockIds,
                                  option.value,
                                ),
                              }
                            : entry,
                        ),
                      }))
                    }
                    type="button"
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <TextField
            label="Narrative copy"
            value={unlock.narrativeCopy}
            onChange={(value) =>
              updateUnlockCatalog((catalog) => ({
                ...catalog,
                unlocks: catalog.unlocks.map((entry) =>
                  entry.id === unlock.id
                    ? { ...entry, narrativeCopy: value }
                    : entry,
                ),
              }))
            }
          />
        </div>
      </Panel>
    );
  })();

  const characterInspector = (() => {
    if (!characterDocument) {
      return (
        <Panel
          title="Character"
          className="editor-panel-fill editor-panel-scroll"
        >
          <EmptyState title="No character selected" body="Open a character." />
        </Panel>
      );
    }

    const worldAssetUrl = resolveManagedAssetUrl(
      characterDocument.visuals.worldAssetKey,
      assetLookup,
      assetBaseUrl,
    );
    const portraitAssetUrl = resolveManagedAssetUrl(
      characterDocument.visuals.portraitAssetKey,
      assetLookup,
      assetBaseUrl,
    );

    return (
      <Panel
        title={characterDocument.name || characterDocument.id || "Character"}
        subtitle="Primary character"
        className="editor-panel-fill editor-panel-scroll"
      >
        <div className="editor-stack">
          <div className="editor-two-column">
            <TextField
              label="ID"
              value={characterDocument.id}
              onChange={(value) =>
                updateCharacter((character) => ({
                  ...character,
                  id: value,
                }))
              }
            />
            <TextField
              label="Name"
              value={characterDocument.name}
              onChange={(value) =>
                updateCharacter((character) => ({
                  ...character,
                  name: value,
                  scriptVariables:
                    "characterName" in character.scriptVariables
                      ? {
                          ...character.scriptVariables,
                          characterName: value,
                        }
                      : character.scriptVariables,
                }))
              }
            />
          </div>

          <TextAreaField
            label="Description"
            value={characterDocument.description}
            onChange={(value) =>
              updateCharacter((character) => ({
                ...character,
                description: value,
              }))
            }
            rows={3}
          />

          <div className="editor-two-column">
            <SelectField
              label="Motion preset"
              value={characterDocument.motion.preset}
              onChange={(value) =>
                updateCharacter((character) => ({
                  ...character,
                  motion: {
                    ...character.motion,
                    preset:
                      value as (typeof characterMotionPresetOptions)[number],
                  },
                }))
              }
              options={characterMotionPresetOptions.map((option) => ({
                value: option,
                label: formatTitle(option),
              }))}
            />
            <SelectField
              label="Bubble tone"
              value={characterDocument.ui.speechBubbleTone}
              onChange={(value) =>
                updateCharacter((character) => ({
                  ...character,
                  ui: {
                    ...character.ui,
                    speechBubbleTone:
                      value as (typeof characterSpeechBubbleToneOptions)[number],
                  },
                }))
              }
              options={characterSpeechBubbleToneOptions.map((option) => ({
                value: option,
                label: formatTitle(option),
              }))}
            />
          </div>

          <div className="editor-two-column">
            <SelectField
              label="Kind"
              value={characterDocument.kind}
              onChange={() => undefined}
              options={[{ value: "primary", label: "Primary" }]}
              hint="Main kid-facing character."
            />
            <NumberField
              label="Scale"
              value={characterDocument.visuals.scale}
              onChange={(value) =>
                updateCharacter((character) => ({
                  ...character,
                  visuals: {
                    ...character.visuals,
                    scale: clamp(value, 0.5, 2),
                  },
                }))
              }
              min={0.5}
              max={2}
              step={0.05}
            />
          </div>

          <ManagedAssetField
            label="World asset"
            value={characterDocument.visuals.worldAssetKey ?? ""}
            onChange={(value) =>
              updateCharacter((character) => ({
                ...character,
                visuals: {
                  ...character.visuals,
                  worldAssetKey: value || null,
                },
              }))
            }
            assets={managedAssets.filter(isManagedImageAsset)}
            searchPlaceholder="Search world asset"
            emptyLabel="Pick a world asset"
          />
          <ManagedAssetField
            label="Portrait asset"
            value={characterDocument.visuals.portraitAssetKey ?? ""}
            onChange={(value) =>
              updateCharacter((character) => ({
                ...character,
                visuals: {
                  ...character.visuals,
                  portraitAssetKey: value || null,
                },
              }))
            }
            assets={managedAssets.filter(isManagedImageAsset)}
            searchPlaceholder="Search portrait asset"
            emptyLabel="Pick a portrait asset"
          />
          <ManagedAssetField
            label="Map icon asset"
            value={characterDocument.visuals.mapIconAssetKey ?? ""}
            onChange={(value) =>
              updateCharacter((character) => ({
                ...character,
                visuals: {
                  ...character.visuals,
                  mapIconAssetKey: value || null,
                },
              }))
            }
            assets={managedAssets.filter(isManagedImageAsset)}
            searchPlaceholder="Search map icon asset"
            emptyLabel="Pick a map icon"
          />

          <div className="editor-two-column">
            <ColorField
              label="Accent color"
              value={characterDocument.visuals.accentColor}
              onChange={(value) =>
                updateCharacter((character) => ({
                  ...character,
                  visuals: {
                    ...character.visuals,
                    accentColor: value,
                  },
                }))
              }
            />
            <ColorField
              label="Core color"
              value={characterDocument.visuals.coreColor}
              onChange={(value) =>
                updateCharacter((character) => ({
                  ...character,
                  visuals: {
                    ...character.visuals,
                    coreColor: value,
                  },
                }))
              }
            />
          </div>

          <div className="editor-two-column">
            <ColorField
              label="Shadow color"
              value={characterDocument.visuals.shadowColor}
              onChange={(value) =>
                updateCharacter((character) => ({
                  ...character,
                  visuals: {
                    ...character.visuals,
                    shadowColor: value,
                  },
                }))
              }
            />
            <ColorField
              label="Nameplate color"
              value={characterDocument.visuals.nameplateColor}
              onChange={(value) =>
                updateCharacter((character) => ({
                  ...character,
                  visuals: {
                    ...character.visuals,
                    nameplateColor: value,
                  },
                }))
              }
            />
          </div>

          <div className="editor-inline-card">
            <div className="editor-inline-card-title">Quick preview</div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
              }}
            >
              <div
                style={{
                  width: 92,
                  height: 92,
                  borderRadius: 999,
                  border: `4px solid ${characterDocument.visuals.accentColor}`,
                  background:
                    characterDocument.visuals.worldAssetKey && worldAssetUrl
                      ? `${characterDocument.visuals.coreColor} url("${worldAssetUrl}") center / cover`
                      : characterDocument.visuals.coreColor,
                  boxShadow: `0 12px 24px ${characterDocument.visuals.shadowColor}`,
                }}
              />
              <div className="editor-stack-tight" style={{ flex: 1 }}>
                <div className="editor-inline-card-copy">
                  {characterDocument.description || "No description yet."}
                </div>
                <div className="editor-pill-row">
                  <span className="editor-pill">
                    {formatTitle(characterDocument.motion.preset)}
                  </span>
                  <span className="editor-pill">
                    {formatTitle(characterDocument.ui.speechBubbleTone)}
                  </span>
                  {portraitAssetUrl ? (
                    <span className="editor-pill">Portrait ready</span>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      </Panel>
    );
  })();

  const scriptInspector = (() => {
    if (!scriptDocument) {
      return (
        <Panel title="Script" className="editor-panel-fill editor-panel-scroll">
          <EmptyState title="No script selected" body="Open a script file." />
        </Panel>
      );
    }

    return (
      <Panel
        title={scriptDocument.id || "Script"}
        subtitle="Occasion script"
        className="editor-panel-fill editor-panel-scroll"
      >
        <div className="editor-stack">
          <div className="editor-two-column">
            <SummaryTile
              label="Occasion"
              value={formatTitle(scriptDocument.occasion)}
            />
            <SummaryTile
              label="Beats"
              value={String(scriptDocument.beats.length)}
            />
          </div>
          <div className="editor-inline-card">
            <div className="editor-inline-card-title">Entry beat</div>
            <div className="editor-pill-row">
              <span className="editor-pill">
                {scriptDocument.entryBeatId || "not set"}
              </span>
            </div>
          </div>
          <div className="editor-inline-card">
            <div className="editor-inline-card-title">Scope</div>
            <p className="editor-inline-card-copy">
              This file only runs for <code>{scriptDocument.occasion}</code>.
              Prefab interaction scripts stay inside each prefab file.
            </p>
          </div>
          <div className="editor-inline-card">
            <div className="editor-inline-card-title">Variables</div>
            <p className="editor-inline-card-copy">
              All text-bearing fields support variables. Common tokens are
              shared across line text, AI prompts, and fallbacks.
            </p>
            <div className="editor-chip-grid">
              {[
                "{{childName}}",
                "{{characterName}}",
                "{{activeQuestCount}}",
                "{{latestActionName}}",
                "{{totalPointsToday}}",
                "{{pointsBreakdownToday}}",
                "{{recentUnlockName}}",
                "{{worldId}}",
                "{{prefabId}}",
              ].map((token) => (
                <span key={token} className="editor-pill">
                  {token}
                </span>
              ))}
            </div>
          </div>
        </div>
      </Panel>
    );
  })();

  const worldPrefabWorkspace = (
    <>
      <div className="editor-world-prefab-column">
        <div
          ref={worldPrefabStackRef}
          className="editor-world-prefab-stack"
          style={worldPrefabStackStyle}
        >
          <Panel className="editor-panel-fill" actions={worldStageControls}>
            {worldDocument ? (
              <WorldSceneEditor
                world={worldDocument}
                prefabLookup={prefabLookup}
                assetLookup={assetLookup}
                assetBaseUrl={assetBaseUrl}
                selectedKey={worldPrefabSelection}
                onSelectKey={setWorldPrefabSelection}
                zoom={sceneZoom}
                onMovePlacement={(placementId, x, y) =>
                  updateWorld((world) => ({
                    ...world,
                    placements: world.placements.map((placement) =>
                      placement.id === placementId
                        ? { ...placement, x, y }
                        : placement,
                    ),
                  }))
                }
                onScalePlacement={(placementId, nextTransform) =>
                  updateWorld((world) => ({
                    ...world,
                    placements: world.placements.map((placement) =>
                      placement.id === placementId
                        ? upsertPlacementRenderTransform(
                            placement,
                            prefabLookup.get(placement.prefabId) ?? null,
                            nextTransform,
                          )
                        : placement,
                    ),
                  }))
                }
                onMoveNavigation={(navigationId, x, y) =>
                  updateWorld((world) => ({
                    ...world,
                    navigation: world.navigation.map((item) =>
                      item.id === navigationId ? { ...item, x, y } : item,
                    ),
                  }))
                }
                onCreatePlacement={(prefabId, x, y) => {
                  const prefab = prefabLookup.get(prefabId) ?? null;
                  const nextPlacement = createWorldPlacement(
                    prefab,
                    worldDocument.placements.map((placement) => placement.id),
                  );
                  updateWorld((world) => ({
                    ...world,
                    placements: [
                      ...world.placements,
                      {
                        ...nextPlacement,
                        prefabId,
                        x,
                        y,
                      },
                    ],
                  }));
                  setWorldPrefabSelection(
                    `world:placement:${nextPlacement.id}`,
                  );
                }}
              />
            ) : (
              <EmptyState title="No world file" body="Open a world file." />
            )}
          </Panel>

          <div
            aria-label="Resize stage and prefab library"
            aria-orientation="horizontal"
            className="editor-splitter editor-splitter-horizontal"
            data-active={Boolean(rowResizeState)}
            onPointerDown={startWorldStageResize}
            role="separator"
          />

          <Panel
            title="Prefabs"
            subtitle="Drag onto the stage."
            actions={prefabLibraryActions}
            className="editor-panel-fill editor-panel-scroll"
          >
            {prefabLibrary.length > 0 ? (
              <div className="editor-stack">
                {prefabTagOptions.length > 0 ? (
                  <div className="editor-prefab-library-filters">
                    <button
                      className="editor-tag"
                      data-active={selectedPrefabTag === null}
                      onClick={() => setSelectedPrefabTag(null)}
                      type="button"
                    >
                      All
                    </button>
                    {prefabTagOptions.map((tag) => (
                      <button
                        key={tag}
                        className="editor-tag"
                        data-active={selectedPrefabTag === tag}
                        onClick={() => setSelectedPrefabTag(tag)}
                        type="button"
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                ) : null}
                {visiblePrefabLibrary.length > 0 ? (
                  <div className="editor-prefab-library">
                    {visiblePrefabLibrary.map((prefab) => {
                      const prefabPath = prefabPathById.get(prefab.id) ?? null;
                      const prefabTags = getPrefabTags(prefab);
                      return (
                        <button
                          key={prefab.id}
                          className="editor-prefab-library-card"
                          data-active={
                            worldPrefabSelection.startsWith("prefab:") &&
                            selectedPrefabDocument?.id === prefab.id
                          }
                          draggable
                          onDragStart={(event) => {
                            event.dataTransfer.effectAllowed = "copy";
                            event.dataTransfer.setData(
                              "application/x-prefab-id",
                              prefab.id,
                            );
                          }}
                          onClick={() => {
                            if (!prefabPath) {
                              setError(
                                `Could not find the authored file for ${prefab.name}.`,
                              );
                              return;
                            }
                            selectPrefabPath(prefabPath);
                          }}
                          type="button"
                        >
                          <div
                            className="editor-prefab-library-card-preview"
                            style={prefabSurfaceStyle(
                              prefab,
                              assetLookup,
                              assetBaseUrl,
                            )}
                          />
                          <strong className="editor-prefab-library-card-name">
                            {prefab.name}
                          </strong>
                          {prefabTags.length > 0 ? (
                            <div className="editor-prefab-library-card-tags">
                              {prefabTags.slice(0, 3).map((tag) => (
                                <span
                                  key={`${prefab.id}-${tag}`}
                                  className="editor-prefab-library-card-tag"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyState
                    title="No prefabs for this tag"
                    body="Pick another tag or switch back to all."
                  />
                )}
              </div>
            ) : (
              <EmptyState title="No prefabs yet" body="Create a prefab file." />
            )}
          </Panel>
        </div>

        {showDebug ? (
          <Panel
            title="Runtime"
            subtitle={
              compiledWorld
                ? `${compiledWorld.name} • ${compiledWorld.objects.length} compiled objects`
                : "Compile to refresh."
            }
          >
            <div className="editor-stack">
              <div className="editor-two-column">
                <TextField
                  label="Unlocks"
                  value={previewUnlockDraft}
                  onChange={setPreviewUnlockDraft}
                  placeholder="unlock_demo_statue, unlock_garden_lantern"
                />
                <Field label="Preview controls">
                  <div className="editor-pill-row">
                    <Button
                      tone="ghost"
                      onClick={() =>
                        setPreviewResetSeed((current) => current + 1)
                      }
                    >
                      Reset preview
                    </Button>
                    <Button tone="ghost" onClick={() => void compileContent()}>
                      Recompile
                    </Button>
                  </div>
                </Field>
              </div>
              <WorldRuntimePreview
                world={compiledWorld}
                previewUnlockedIds={previewUnlockedIds}
                previewKeyValue={previewKeyValue}
                assetLookup={assetLookup}
                assetBaseUrl={assetBaseUrl}
              />
            </div>
          </Panel>
        ) : null}
      </div>

      <div
        aria-label="Resize inspector"
        aria-orientation="vertical"
        className="editor-splitter editor-splitter-vertical"
        data-active={Boolean(columnResizeState)}
        onPointerDown={startInspectorResize}
        role="separator"
      />

      <aside className="editor-inspector editor-inspector-scroll">
        {worldPrefabInspector}
        {debugMetaPanel}
      </aside>
    </>
  );

  const unlockWorkspace = (
    <>
      <main className="editor-workspace">
        <div className="editor-subtabs">
          <label className="editor-toolbar-select">
            <select
              className="editor-select editor-inline-select"
              value={unlockSlot.selectedPath ?? ""}
              onChange={(event) => selectUnlockPath(event.currentTarget.value)}
            >
              {unlockFiles.map((file) => (
                <option key={file.relativePath} value={file.relativePath}>
                  {file.label}
                </option>
              ))}
            </select>
          </label>
          <Button
            tone="ghost"
            onClick={() => {
              if (!unlockDocument) {
                return;
              }
              const baseUnlock = createUnlockDefinition(
                unlockDocument.unlocks.map((unlock) => unlock.id),
              );
              const defaultWorldId =
                worldOptions[0]?.value ?? baseUnlock.worldId;
              const defaultObjectId =
                worldObjectsById.get(defaultWorldId)?.[0]?.value ??
                baseUnlock.objectIds[0] ??
                "object_id";
              const nextUnlock = {
                ...baseUnlock,
                worldId: defaultWorldId,
                objectIds: [defaultObjectId],
              };
              updateUnlockCatalog((catalog) => ({
                ...catalog,
                unlocks: [...catalog.unlocks, nextUnlock],
              }));
              setUnlockSelection(`unlock:item:${nextUnlock.id}`);
            }}
          >
            Add unlock
          </Button>
        </div>
        {unlockDocument ? (
          <Panel
            title="Unlocks"
            subtitle="Permanent progression facts."
            className="editor-panel-fill editor-panel-scroll"
          >
            <div className="editor-stack">
              <div className="editor-summary-grid">
                <SummaryTile
                  label="Total"
                  value={String(unlockDocument.unlocks.length)}
                />
                <SummaryTile
                  label="Active"
                  value={String(
                    unlockDocument.unlocks.filter(
                      (unlock) => unlock.status === "active",
                    ).length,
                  )}
                />
                <SummaryTile
                  label="Retired"
                  value={String(
                    unlockDocument.unlocks.filter(
                      (unlock) => unlock.status === "retired",
                    ).length,
                  )}
                />
              </div>
              <div className="editor-stack">
                {[...unlockDocument.unlocks]
                  .sort((left, right) => {
                    if (left.sortOrder !== right.sortOrder) {
                      return left.sortOrder - right.sortOrder;
                    }
                    return left.name.localeCompare(right.name);
                  })
                  .map((unlock) => (
                    <button
                      key={unlock.id}
                      className="editor-inline-card"
                      data-active={
                        unlockSelection === `unlock:item:${unlock.id}`
                      }
                      onClick={() =>
                        setUnlockSelection(`unlock:item:${unlock.id}`)
                      }
                      type="button"
                    >
                      <div className="editor-inline-card-head">
                        <div>
                          <div className="editor-inline-card-title">
                            {unlock.name}
                          </div>
                          <div className="editor-inline-card-copy">
                            {unlock.id}
                          </div>
                        </div>
                        <Badge
                          tone={unlock.status === "active" ? "grass" : "sand"}
                        >
                          {formatTitle(unlock.status)}
                        </Badge>
                      </div>
                      <div className="editor-pill-row">
                        <span className="editor-pill">
                          {formatTitle(unlock.ownerScopeType)}
                        </span>
                        <span className="editor-pill">{unlock.worldId}</span>
                        <span className="editor-pill">
                          {unlock.objectIds.length} object
                          {unlock.objectIds.length === 1 ? "" : "s"}
                        </span>
                      </div>
                    </button>
                  ))}
              </div>
            </div>
          </Panel>
        ) : (
          <EmptyState title="No unlock file" body="Open an unlock file." />
        )}
        {debugSourcePanel}
      </main>
      <div
        aria-label="Resize inspector"
        aria-orientation="vertical"
        className="editor-splitter editor-splitter-vertical"
        data-active={Boolean(columnResizeState)}
        onPointerDown={startInspectorResize}
        role="separator"
      />
      <aside className="editor-inspector editor-inspector-scroll">
        {unlockInspector}
        {debugMetaPanel}
      </aside>
    </>
  );

  const mapWorkspace = (
    <>
      <main className="editor-workspace">
        <Panel
          title="Map"
          className="editor-panel-fill"
          actions={
            mapFiles.length > 0 ? (
              <label className="editor-toolbar-select">
                <select
                  className="editor-select editor-inline-select"
                  value={mapSlot.selectedPath ?? ""}
                  onChange={(event) => selectMapPath(event.currentTarget.value)}
                >
                  {mapFiles.map((file) => (
                    <option key={file.relativePath} value={file.relativePath}>
                      {file.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null
          }
        >
          {mapDocument ? (
            <MapSceneEditor
              map={mapDocument}
              selectedKey={mapSelection}
              onSelectKey={setMapSelection}
              zoom={mapZoom}
              onZoomChange={setMapZoom}
              onMoveNode={(nodeId, x, y) =>
                updateMap((map) => ({
                  ...map,
                  nodes: map.nodes.map((node) =>
                    node.id === nodeId ? { ...node, x, y } : node,
                  ),
                }))
              }
            />
          ) : (
            <EmptyState title="No map file" body="Open a map file." />
          )}
        </Panel>
        {debugSourcePanel}
      </main>
      <div
        aria-label="Resize inspector"
        aria-orientation="vertical"
        className="editor-splitter editor-splitter-vertical"
        data-active={Boolean(columnResizeState)}
        onPointerDown={startInspectorResize}
        role="separator"
      />
      <aside className="editor-inspector editor-inspector-scroll">
        {mapInspector}
        {debugMetaPanel}
      </aside>
    </>
  );

  const characterWorkspacePanel = (() => {
    if (!characterDocument) {
      return (
        <Panel
          title="Character"
          className="editor-panel-fill editor-panel-scroll"
        >
          <EmptyState title="No character file" body="Open a character." />
        </Panel>
      );
    }

    const worldAssetUrl = resolveManagedAssetUrl(
      characterDocument.visuals.worldAssetKey,
      assetLookup,
      assetBaseUrl,
    );
    const mapIconUrl = resolveManagedAssetUrl(
      characterDocument.visuals.mapIconAssetKey,
      assetLookup,
      assetBaseUrl,
    );
    const scriptVariables = Object.entries(characterDocument.scriptVariables);

    return (
      <Panel
        title={characterDocument.name}
        subtitle="Character definition"
        className="editor-panel-fill editor-panel-scroll"
      >
        <div className="editor-stack">
          <div className="editor-two-column">
            <div className="editor-inline-card">
              <div className="editor-inline-card-title">World look</div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 18,
                }}
              >
                <div
                  style={{
                    width: 120,
                    height: 120,
                    borderRadius: 999,
                    border: `5px solid ${characterDocument.visuals.accentColor}`,
                    background:
                      characterDocument.visuals.worldAssetKey && worldAssetUrl
                        ? `${characterDocument.visuals.coreColor} url("${worldAssetUrl}") center / cover`
                        : characterDocument.visuals.coreColor,
                    boxShadow: `0 14px 28px ${characterDocument.visuals.shadowColor}`,
                    flexShrink: 0,
                  }}
                />
                <div className="editor-stack-tight">
                  <div className="editor-inline-card-copy">
                    {characterDocument.description || "No description yet."}
                  </div>
                  <div className="editor-pill-row">
                    <span className="editor-pill">
                      Accent {characterDocument.visuals.accentColor}
                    </span>
                    <span className="editor-pill">
                      Core {characterDocument.visuals.coreColor}
                    </span>
                    <span className="editor-pill">
                      Scale {characterDocument.visuals.scale.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="editor-inline-card">
              <div className="editor-inline-card-title">UI + map</div>
              <div className="editor-stack-tight">
                <div className="editor-pill-row">
                  <span
                    className="editor-pill"
                    style={{
                      background: characterDocument.visuals.nameplateColor,
                      color: "#0c1117",
                      borderColor: characterDocument.visuals.nameplateColor,
                    }}
                  >
                    Nameplate
                  </span>
                  <span className="editor-pill">
                    Bubble {formatTitle(characterDocument.ui.speechBubbleTone)}
                  </span>
                </div>
                <div className="editor-inline-card-copy">
                  Map icon:{" "}
                  {characterDocument.visuals.mapIconAssetKey ?? "No map icon"}
                </div>
                {mapIconUrl ? (
                  <div
                    style={{
                      width: 72,
                      height: 72,
                      borderRadius: 20,
                      background: `${characterDocument.visuals.coreColor} url("${mapIconUrl}") center / cover`,
                      border: `2px solid ${characterDocument.visuals.accentColor}`,
                    }}
                  />
                ) : null}
              </div>
            </div>
          </div>

          <div className="editor-section-head">
            <div>
              <div className="editor-panel-kicker">Script variables</div>
              <div className="editor-inline-card-copy">
                Character-specific values for the future script system.
              </div>
            </div>
            <Button
              tone="ghost"
              onClick={() =>
                updateCharacter((character) => ({
                  ...character,
                  scriptVariables: {
                    ...character.scriptVariables,
                    [makeUniqueId(
                      "variable",
                      Object.keys(character.scriptVariables),
                    )]: "",
                  },
                }))
              }
            >
              Add variable
            </Button>
          </div>

          {scriptVariables.length === 0 ? (
            <EmptyState title="No variables yet" body="Add one to start." />
          ) : (
            <div className="editor-stack">
              {scriptVariables.map(([key, value]) => (
                <div key={key} className="editor-inline-card">
                  <div className="editor-section-head">
                    <div className="editor-inline-card-title">{key}</div>
                    <Button
                      tone="ghost"
                      onClick={() =>
                        updateCharacter((character) => {
                          const nextVariables = {
                            ...character.scriptVariables,
                          };
                          delete nextVariables[key];
                          return {
                            ...character,
                            scriptVariables: nextVariables,
                          };
                        })
                      }
                    >
                      Delete
                    </Button>
                  </div>
                  <div className="editor-two-column">
                    <TextField
                      label="Key"
                      value={key}
                      onChange={(nextKey) =>
                        updateCharacter((character) => {
                          const nextVariables = {
                            ...character.scriptVariables,
                          };
                          const variableValue = nextVariables[key] ?? "";
                          delete nextVariables[key];
                          const resolvedKey =
                            !nextKey.trim() || nextKey === key
                              ? key
                              : makeUniqueId(
                                  nextKey,
                                  Object.keys(nextVariables),
                                );
                          nextVariables[resolvedKey] = variableValue;
                          return {
                            ...character,
                            scriptVariables: nextVariables,
                          };
                        })
                      }
                    />
                    <TextField
                      label="Value"
                      value={value}
                      onChange={(nextValue) =>
                        updateCharacter((character) => ({
                          ...character,
                          scriptVariables: {
                            ...character.scriptVariables,
                            [key]: nextValue,
                          },
                        }))
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Panel>
    );
  })();

  const characterWorkspace = (
    <>
      <main className="editor-workspace">
        <div className="editor-subtabs">
          <label className="editor-toolbar-select">
            <select
              className="editor-select editor-inline-select"
              value={characterSlot.selectedPath ?? ""}
              onChange={(event) =>
                selectCharacterPath(event.currentTarget.value)
              }
            >
              {characterFiles.map((file) => (
                <option key={file.relativePath} value={file.relativePath}>
                  {file.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {characterWorkspacePanel}
        {debugSourcePanel}
      </main>
      <div
        aria-label="Resize inspector"
        aria-orientation="vertical"
        className="editor-splitter editor-splitter-vertical"
        data-active={Boolean(columnResizeState)}
        onPointerDown={startInspectorResize}
        role="separator"
      />
      <aside className="editor-inspector editor-inspector-scroll">
        {characterInspector}
        {debugMetaPanel}
      </aside>
    </>
  );

  const scriptWorkspacePanel = (() => {
    if (!scriptDocument) {
      return (
        <Panel title="Script" className="editor-panel-fill editor-panel-scroll">
          <EmptyState title="No script file" body="Open a script file." />
        </Panel>
      );
    }

    return (
      <Panel
        title={scriptDocument.id || "Script"}
        subtitle="Main character script"
        className="editor-panel-fill editor-panel-scroll"
      >
        <div className="editor-stack">
          <div className="editor-two-column">
            <TextField
              label="Script ID"
              value={scriptDocument.id}
              onChange={(value) =>
                updateScript((script) => ({
                  ...script,
                  id: value,
                }))
              }
            />
            <SelectField
              label="Occasion"
              value={scriptDocument.occasion}
              onChange={(value) =>
                updateScript((script) => ({
                  ...script,
                  occasion: value as MainCharacterScriptDefinition["occasion"],
                }))
              }
              options={scriptOccasionOptions.map((occasion) => ({
                value: occasion,
                label: formatTitle(occasion),
              }))}
            />
          </div>

          <div className="editor-two-column">
            <SelectField
              label="Entry beat"
              value={scriptDocument.entryBeatId}
              onChange={(value) =>
                updateScript((script) => ({
                  ...script,
                  entryBeatId: value,
                }))
              }
              options={scriptDocument.beats.map((beat) => ({
                value: beat.id,
                label: beat.id,
              }))}
            />
            <SummaryTile
              label="Beats"
              value={String(scriptDocument.beats.length)}
            />
          </div>

          <div className="editor-inline-card">
            <div className="editor-inline-card-title">Occasion scope</div>
            <p className="editor-inline-card-copy">
              This file runs only for <code>{scriptDocument.occasion}</code>.
              Prefab interaction scripts live inside each prefab file.
            </p>
          </div>

          <div className="editor-stack-tight">
            <div className="editor-label">Add beat</div>
            <div className="editor-chip-grid">
              {scriptBeatTypeOptions.map((beatType) => (
                <button
                  key={beatType}
                  className="editor-tag"
                  onClick={() => {
                    const nextBeats = createScriptBeatInsertions(
                      beatType,
                      scriptDocument.beats.map((beat) => beat.id),
                    );
                    updateScript((script) => ({
                      ...script,
                      beats: [...script.beats, ...nextBeats],
                    }));
                  }}
                  type="button"
                >
                  {SCRIPT_BEAT_TYPE_META[beatType].label}
                </button>
              ))}
            </div>
          </div>

          <ScriptGraphEditor
            script={scriptDocument}
            onChangeBeat={(beatIndex, nextBeat) =>
              updateScript((script) => {
                const previousBeat = script.beats[beatIndex];
                if (!previousBeat) {
                  return script;
                }
                const updatedBeats = script.beats.map((item, itemIndex) =>
                  itemIndex === beatIndex ? nextBeat : item,
                );
                const nextScript = {
                  ...script,
                  beats: updatedBeats,
                };
                return renameScriptBeatReferences(
                  nextScript,
                  previousBeat.id,
                  nextBeat.id,
                );
              })
            }
            onDeleteBeat={(beatIndex) =>
              updateScript((script) => ({
                ...script,
                beats: script.beats.filter(
                  (_, itemIndex) => itemIndex !== beatIndex,
                ),
              }))
            }
            onMoveBeat={(beatIndex, direction) =>
              updateScript((script) => {
                const nextIndex = beatIndex + direction;
                if (nextIndex < 0 || nextIndex >= script.beats.length) {
                  return script;
                }
                const nextBeats = [...script.beats];
                [nextBeats[beatIndex], nextBeats[nextIndex]] = [
                  nextBeats[nextIndex],
                  nextBeats[beatIndex],
                ];
                return {
                  ...script,
                  beats: nextBeats,
                };
              })
            }
          />
        </div>
      </Panel>
    );
  })();

  const scriptWorkspace = (
    <>
      <main className="editor-workspace">
        <div className="editor-subtabs">
          <label className="editor-toolbar-select">
            <select
              className="editor-select editor-inline-select"
              value={scriptSlot.selectedPath ?? ""}
              onChange={(event) => selectScriptPath(event.currentTarget.value)}
            >
              {scriptFiles.map((file) => (
                <option key={file.relativePath} value={file.relativePath}>
                  {file.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {scriptWorkspacePanel}
        {debugSourcePanel}
      </main>
      <div
        aria-label="Resize inspector"
        aria-orientation="vertical"
        className="editor-splitter editor-splitter-vertical"
        data-active={Boolean(columnResizeState)}
        onPointerDown={startInspectorResize}
        role="separator"
      />
      <aside className="editor-inspector editor-inspector-scroll">
        {scriptInspector}
        {debugMetaPanel}
      </aside>
    </>
  );

  return (
    <div className="editor-app-shell">
      <FileModal
        open={fileModalOpen}
        files={files}
        selectedPath={
          activeTab === "worldPrefab"
            ? worldPrefabSelection.startsWith("prefab:")
              ? prefabSlot.selectedPath
              : worldSlot.selectedPath
            : activeTab === "unlock"
              ? unlockSlot.selectedPath
              : activeTab === "map"
                ? mapSlot.selectedPath
                : activeTab === "character"
                  ? characterSlot.selectedPath
                  : scriptSlot.selectedPath
        }
        onClose={() => setFileModalOpen(false)}
        onSelect={attemptSelectFile}
      />

      <header className="editor-chrome">
        <div className="editor-top-tabs">
          <button
            className="editor-tab-button"
            data-active={activeTab === "worldPrefab"}
            onClick={() => setActiveTab("worldPrefab")}
            type="button"
          >
            World
          </button>
          <button
            className="editor-tab-button"
            data-active={activeTab === "map"}
            onClick={() => setActiveTab("map")}
            type="button"
          >
            Map
          </button>
          <button
            className="editor-tab-button"
            data-active={activeTab === "unlock"}
            onClick={() => setActiveTab("unlock")}
            type="button"
          >
            Unlocks
          </button>
          <button
            className="editor-tab-button"
            data-active={activeTab === "character"}
            onClick={() => setActiveTab("character")}
            type="button"
          >
            Character
          </button>
          <button
            className="editor-tab-button"
            data-active={activeTab === "script"}
            onClick={() => setActiveTab("script")}
            type="button"
          >
            Scripts
          </button>
        </div>
        <div className="editor-chrome-actions">
          <Button
            onClick={() => setFileModalOpen(true)}
            style={EDITOR_CHROME_UTILITY_BUTTON_STYLE}
          >
            Files
          </Button>
          <Button
            tone={hasDirtyDocuments ? "secondary" : "ghost"}
            onClick={() => void saveAllDirtyDocuments()}
            style={
              hasDirtyDocuments
                ? EDITOR_CHROME_ACTIVE_BUTTON_STYLE
                : EDITOR_CHROME_UTILITY_BUTTON_STYLE
            }
            disabled={
              isPending || hasBlockingDirtySourceError || !hasDirtyDocuments
            }
          >
            {hasDirtyDocuments ? "Save all" : "Saved"}
          </Button>
          <Button
            tone="ghost"
            style={EDITOR_CHROME_UTILITY_BUTTON_STYLE}
            onClick={() => void compileContent()}
            disabled={isPending || hasBlockingDirtySourceError}
          >
            Compile
          </Button>
          <Button
            tone="ghost"
            style={EDITOR_CHROME_UTILITY_BUTTON_STYLE}
            onClick={() => void syncAssets()}
            disabled={assetSyncPending}
          >
            {assetSyncPending ? "Syncing assets..." : "Sync assets"}
          </Button>
          <Button
            tone={showDebug ? "secondary" : "ghost"}
            style={
              showDebug
                ? EDITOR_CHROME_ACTIVE_BUTTON_STYLE
                : EDITOR_CHROME_UTILITY_BUTTON_STYLE
            }
            onClick={() => setShowDebug((current) => !current)}
          >
            {showDebug ? "Hide debug" : "Debug"}
          </Button>
        </div>
      </header>

      {errorMessages.length > 0 ? (
        <div className="editor-error-banner" role="status">
          {errorMessages.map((message) => (
            <span key={message} className="editor-error-copy">
              {message}
            </span>
          ))}
        </div>
      ) : null}

      <div
        ref={tabLayoutRef}
        className={cn(
          "editor-tab-layout",
          activeTab === "worldPrefab" && "editor-world-prefab-layout",
        )}
        style={tabLayoutStyle}
      >
        {activeTab === "worldPrefab" ? worldPrefabWorkspace : null}
        {activeTab === "unlock" ? unlockWorkspace : null}
        {activeTab === "map" ? mapWorkspace : null}
        {activeTab === "character" ? characterWorkspace : null}
        {activeTab === "script" ? scriptWorkspace : null}
      </div>
    </div>
  );
}
