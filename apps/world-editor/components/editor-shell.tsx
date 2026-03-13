"use client";

import { parse } from "jsonc-parser";
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type CSSProperties,
  type ReactNode,
} from "react";

import {
  applyParameterOverrides,
  buildParameterDefaults,
  getWorldObjectInteractionHint,
  getWorldObjectLabel,
  getWorldObjectNavigationLinkComponent,
  mergePrefabComponents,
  isParameterBinding,
  materializeCompiledWorldObject,
  resolveParameterBindings,
  worldObjectHasRenderableSurface,
  type AssetManifestEntry,
  type AssetRef,
  type BehaviorTrigger,
  type CompiledWorldManifest,
  type LogicAction,
  type LogicCondition,
  type MapDefinition,
  type ParameterBinding,
  type ParameterValue,
  type PrefabDefinition,
  type ScriptPackDefinition,
  type WorldDefinition,
} from "@repo/game-world-schema";
import { unlockDefinitions } from "@repo/game-world-content";
import {
  closeMiniGame,
  createInitialWorldState,
  getVisibleObjects,
  runEnterWorldInteraction,
  runItemUseInteraction,
  runMiniGameCompletedInteraction,
  runTapInteraction,
  runUnlockGrantedInteraction,
  type WorldRuntimeState,
} from "@repo/game-world-runtime";
import { Badge, Button } from "@repo/ui-web";

import {
  createLogicAction,
  createLogicCondition,
  createLogicRule,
  createMapNode,
  createPrefabComponent,
  createScriptBlock,
  createScriptCondition,
  createParameterDefinition,
  createWorldPlacement,
  formatTitle,
  logicActionTypeOptions,
  logicConditionTypeOptions,
  logicTriggerTypeOptions,
  liveValueOptions,
  makeUniqueId,
  parseEditorDocument,
  prefabComponentTypeOptions,
  scopeTypeOptions,
  scriptBlockTypeOptions,
  scriptConditionTypeOptions,
  serializeEditorDocument,
  type EditorDocument,
  type EditorDocumentByKind,
  type PrefabComponent,
  type ScriptBlock,
  type ScriptCondition,
  type ParameterDefinition,
  type WorldPlacement,
} from "../lib/editor-document";
import type {
  AssetUploadResponse,
  CompiledContentBundle,
  ContentIndexResponse,
  EditorFileEntry,
  EditorFileKind,
  EditorFilePayload,
} from "../lib/editor-types";

const FILE_KIND_ORDER: EditorFileKind[] = [
  "world",
  "map",
  "prefab",
  "scriptPack",
];

type BehaviorComponent = Extract<PrefabComponent, { type: "behavior" }>;

type SelectionKey = string;
type ScriptBlockType = (typeof scriptBlockTypeOptions)[number];

const SCRIPT_BLOCK_TYPE_META: Record<
  ScriptBlockType,
  {
    label: string;
    description: string;
  }
> = {
  literal_pool: {
    label: "Line pool",
    description:
      "Pick one of several authored lines. Good for gentle variation without changing the meaning.",
  },
  template_line: {
    label: "Template sentence",
    description:
      "One fixed sentence with placeholders like {{unlockName}} dropped into named spots.",
  },
  live_stat_block: {
    label: "Dynamic sentence",
    description:
      "Build one sentence from fixed text plus live values like points, quest count, or names.",
  },
  llm_block: {
    label: "AI line",
    description:
      "Ask the model for one short, warm line using the prompt hint below.",
  },
};

const SCRIPT_TEMPLATE_TOKENS = [
  "{{childName}}",
  "{{activeQuestCount}}",
  "{{recentPoints}}",
  "{{unlockName}}",
] as const;

const EDITOR_CHROME_UTILITY_BUTTON_STYLE: CSSProperties = {
  background: "rgba(255, 255, 255, 0.12)",
  color: "rgba(255, 255, 255, 0.96)",
  border: "1px solid rgba(255, 255, 255, 0.18)",
  boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.08)",
};

const EDITOR_CHROME_ACTIVE_BUTTON_STYLE: CSSProperties = {
  background: "#F0BA62",
  color: "#17212B",
  border: "1px solid transparent",
  boxShadow: "0 10px 22px rgba(240, 186, 98, 0.28)",
};

const EDITOR_SPLITTER_SIZE = 10;
const MIN_INSPECTOR_WIDTH = 280;
const MAX_INSPECTOR_WIDTH = 560;
const MIN_STAGE_RATIO = 0.35;
const MAX_STAGE_RATIO = 0.8;

const stringParameterTypes = ["text", "enum"] as const;
const imageParameterTypes = ["image"] as const;
const numberParameterTypes = ["number"] as const;
const toggleParameterTypes = ["toggle"] as const;
type ParameterValueType = ParameterDefinition["valueType"];

function convertScriptBlockType(
  block: ScriptBlock,
  nextType: ScriptBlockType,
): ScriptBlock {
  if (block.type === nextType) {
    return block;
  }

  const nextBlock = createScriptBlock(nextType, []);
  return {
    ...nextBlock,
    id: block.id,
    conditions: block.conditions,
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

function createTintedCardStyle(seed: string): CSSProperties {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) | 0;
  }

  const hue = Math.abs(hash) % 360;

  return {
    "--editor-component-card-bg": `hsla(${hue}, 78%, 95%, 0.96)`,
    "--editor-component-card-bg-strong": `hsla(${hue}, 82%, 92%, 0.96)`,
    "--editor-component-card-line": `hsla(${hue}, 36%, 68%, 0.44)`,
    "--editor-component-card-shadow": `hsla(${hue}, 35%, 48%, 0.08)`,
  } as CSSProperties;
}

function getCompatibleParameters(
  parameters: ParameterDefinition[],
  allowedTypes: readonly ParameterValueType[],
) {
  return parameters.filter((parameter) =>
    allowedTypes.includes(parameter.valueType),
  );
}

function createParameterBinding(parameter: ParameterDefinition): ParameterBinding {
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
    components: mergePrefabComponents(prefab?.components ?? [], placement.components),
    states: prefab?.defaultStates ?? {},
    parameterValues: getResolvedPrefabParameterValues(
      prefab,
      placement.parameterValues,
    ),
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
  return {
    width: placement.width ?? prefab?.defaultWidth ?? 120,
    height: placement.height ?? prefab?.defaultHeight ?? 120,
  };
}

function resolveAssetColor(
  asset: AssetRef | null | undefined,
  assetLookup: Map<string, AssetManifestEntry>,
  fallbackColor: string,
) {
  if (!asset) {
    return fallbackColor;
  }
  return (
    (typeof asset.color === "string" ? asset.color : null) ??
    assetLookup.get(asset.assetKey)?.color ??
    fallbackColor
  );
}

function resolveAssetPublicUrl(
  asset: AssetRef | null | undefined,
  assetLookup: Map<string, AssetManifestEntry>,
) {
  if (!asset) {
    return null;
  }
  return (
    (typeof asset.publicUrl === "string" ? asset.publicUrl : null) ??
    assetLookup.get(asset.assetKey)?.publicUrl ??
    null
  );
}

function buildAssetSurfaceStyle(
  asset: AssetRef | null | undefined,
  assetLookup: Map<string, AssetManifestEntry>,
  fallbackColor: string,
): CSSProperties {
  const backgroundColor = resolveAssetColor(asset, assetLookup, fallbackColor);
  const publicUrl = resolveAssetPublicUrl(asset, assetLookup);

  if (!publicUrl) {
    return { background: backgroundColor };
  }

  return {
    backgroundColor,
    backgroundImage: `linear-gradient(180deg, rgba(18, 29, 40, 0.08), rgba(18, 29, 40, 0.24)), url("${publicUrl}")`,
    backgroundPosition: "center",
    backgroundSize: "cover",
  };
}

function getPrefabSpriteAsset(prefab: PrefabDefinition | null) {
  const resolvedComponents = getResolvedPrefabComponents(prefab);
  const sprite = resolvedComponents.find((component) => component.type === "sprite");
  return sprite?.type === "sprite" ? sprite.asset : null;
}

function prefabColor(
  prefab: PrefabDefinition | null,
  assetLookup: Map<string, AssetManifestEntry>,
) {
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
) {
  const fallbackColor = prefabColor(prefab, assetLookup);
  return buildAssetSurfaceStyle(
    getPrefabSpriteAsset(prefab),
    assetLookup,
    fallbackColor,
  );
}

function placementLabel(
  placement: WorldPlacement,
  prefab: PrefabDefinition | null,
) {
  return getWorldObjectLabel(getResolvedPlacementObject(placement, prefab));
}

function placementHint(
  placement: WorldPlacement,
  prefab: PrefabDefinition | null,
) {
  return (
    getWorldObjectInteractionHint(getResolvedPlacementObject(placement, prefab)) ??
    "Object"
  );
}

function getWorldObjectSpriteAsset(
  worldObject:
    | CompiledWorldManifest["objects"][number]
    | ReturnType<typeof materializeCompiledWorldObject>,
) {
  const resolvedObject = materializeCompiledWorldObject(worldObject);
  const sprite = resolvedObject.components.find((component) => component.type === "sprite");
  return sprite?.type === "sprite" ? sprite.asset : null;
}

function objectColor(
  worldObject:
    | CompiledWorldManifest["objects"][number]
    | ReturnType<typeof materializeCompiledWorldObject>,
  assetLookup: Map<string, AssetManifestEntry>,
) {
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
) {
  const fallbackColor = objectColor(worldObject, assetLookup);
  return buildAssetSurfaceStyle(
    getWorldObjectSpriteAsset(worldObject),
    assetLookup,
    fallbackColor,
  );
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
      return `${trigger.stateKey} = ${trigger.equals}`;
    case "mini_game_completed":
      return `Mini ${trigger.miniGameId} done`;
  }
}

function describeComponent(component: PrefabComponent) {
  switch (component.type) {
    case "sprite":
      return `${component.asset.assetKey} • ${describeEditableValue(component.width)}x${describeEditableValue(component.height)}`;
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
    case "visibility_rule":
      return `${describeEditableValue(component.mode)} • ${component.conditions.length} rules`;
    case "unlock_binding":
      return describeEditableValue(component.unlockDefinitionId);
    case "behavior":
      return `${describeTrigger(component.trigger)} • ${component.actions.length} actions`;
  }
}

function describeScriptBlock(block: ScriptBlock) {
  switch (block.type) {
    case "literal_pool":
      return `${SCRIPT_BLOCK_TYPE_META[block.type].label} • ${block.lines.length} lines`;
    case "template_line":
      return `${SCRIPT_BLOCK_TYPE_META[block.type].label} • ${block.template}`;
    case "live_stat_block":
      return `${SCRIPT_BLOCK_TYPE_META[block.type].label} • ${block.parts.length} parts`;
    case "llm_block":
      return `${SCRIPT_BLOCK_TYPE_META[block.type].label} • ${block.promptHint}`;
  }
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="editor-empty-state">
      <strong>{title}</strong>
      <p>{body}</p>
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
}: {
  world: CompiledWorldManifest | null;
  previewUnlockedIds: string[];
  previewKeyValue: string;
  assetLookup: Map<string, AssetManifestEntry>;
}) {
  const [state, setState] = useState<WorldRuntimeState | null>(
    world ? buildPreviewState(world, previewUnlockedIds) : null,
  );
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [collectedStars, setCollectedStars] = useState<string[]>([]);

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

  if (!world || !state) {
    return (
      <EmptyState
        title="No runtime preview yet"
        body="Compile the current world to play through it here."
      />
    );
  }

  const visibleObjects = getVisibleObjects(world, state, previewUnlockedIds);
  const renderedObjects = visibleObjects.filter(objectHasRenderableSurface);
  const miniGameStars = state.activeMiniGame
    ? Array.from(
        {
          length:
            typeof state.activeMiniGame.payload.starCount === "number" &&
            Number.isFinite(state.activeMiniGame.payload.starCount)
              ? Math.max(
                  1,
                  Math.min(
                    8,
                    Math.floor(state.activeMiniGame.payload.starCount),
                  ),
                )
              : 3,
        },
        (_, index) => `${state.activeMiniGame!.miniGameId}-${index + 1}`,
      )
    : ["star-1", "star-2", "star-3"];
  const miniGameDone = collectedStars.length === miniGameStars.length;

  return (
    <div className="editor-runtime-stack">
      <div
        className="editor-runtime-stage"
        style={{ background: world.background.groundColor }}
      >
        <div
          className="editor-runtime-sky"
          style={{ background: world.background.skyColor }}
        />

        <div className="editor-runtime-hud">
          <div className="editor-pill-row">
            <span className="editor-pill">
              {world.scopeType === "child" ? "Child world" : "Shared world"}
            </span>
            {state.lastAnimation ? (
              <span className="editor-pill">
                Anim: {state.lastAnimation.animationKey}
              </span>
            ) : null}
            {state.lastAudioCue ? (
              <span className="editor-pill">
                Audio: {state.lastAudioCue.cueKey}
              </span>
            ) : null}
            {selectedItemId ? (
              <span className="editor-pill">Using: {selectedItemId}</span>
            ) : null}
          </div>
        </div>

        {renderedObjects.map((worldObject) => {
          const position = state.positions[worldObject.id] ?? {
            x: worldObject.x,
            y: worldObject.y,
          };
          const hint = objectHint(worldObject);
          return (
            <button
              key={worldObject.id}
              className="editor-runtime-object"
              onClick={() => {
                const result = selectedItemId
                  ? runItemUseInteraction(
                      world,
                      state,
                      worldObject.id,
                      selectedItemId,
                      previewUnlockedIds,
                    )
                  : runTapInteraction(
                      world,
                      state,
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
                ...objectSurfaceStyle(worldObject, assetLookup),
                outline: selectedItemId
                  ? "2px solid rgba(255, 183, 3, 0.86)"
                  : "none",
              }}
              type="button"
            >
              <strong>{objectLabel(worldObject)}</strong>
              {hint ? <small>{hint}</small> : null}
            </button>
          );
        })}

        <div className="editor-runtime-bottom">
          <div className="editor-runtime-panel">
            <div className="editor-panel-kicker">Bag</div>
            <div className="editor-pill-row">
              {state.inventory.length === 0 ? (
                <span className="editor-runtime-copy">No items yet</span>
              ) : (
                state.inventory.map((item) => (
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
              {state.lastLine ?? "Tap an object to see its output."}
            </div>
          </div>
        </div>

        {state.activeMiniGame ? (
          <div className="editor-mini-game">
            <div className="editor-mini-game-card">
              <div className="editor-panel-kicker">
                {state.activeMiniGame.label}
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
            !hasHeaderCopy && Boolean(actions) && "editor-panel-head-actions-only",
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
          {actions ? <div className="editor-panel-actions">{actions}</div> : null}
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
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className="editor-field">
      <span>{label}</span>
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
    const defaultValue = getParameterDefinition(parameters, value.key)?.defaultValue;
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
    const defaultValue = getParameterDefinition(parameters, value.key)?.defaultValue;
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
    const defaultValue = getParameterDefinition(parameters, value.key)?.defaultValue;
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
  const literalValue = getStringLiteralValue(value, parameters, options[0]?.value ?? "");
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
            <div className="editor-panel-title">Project files</div>
            <p className="editor-panel-subtitle">
              Pick the authored file you want to edit.
            </p>
          </div>
          <Button tone="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
        <input
          className="editor-input"
          placeholder="Search worlds, prefabs, scripts..."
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
  selectedKey,
  onSelectKey,
  zoom,
  onMovePlacement,
  onMoveNavigation,
  onCreatePlacement,
}: {
  world: WorldDefinition;
  prefabLookup: Map<string, PrefabDefinition>;
  assetLookup: Map<string, AssetManifestEntry>;
  selectedKey: SelectionKey;
  onSelectKey: (key: SelectionKey) => void;
  zoom: number;
  onMovePlacement: (placementId: string, x: number, y: number) => void;
  onMoveNavigation: (navigationId: string, x: number, y: number) => void;
  onCreatePlacement: (prefabId: string, x: number, y: number) => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const panMovedRef = useRef(false);
  const [dragState, setDragState] = useState<null | {
    entity: "placement" | "navigation";
    id: string;
    startPointer: { x: number; y: number };
    startValue: { x: number; y: number };
    maxX: number;
    maxY: number;
  }>(null);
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
      const nextX = clamp(
        activeDrag.startValue.x + (point.x - activeDrag.startPointer.x),
        0,
        activeDrag.maxX,
      );
      const nextY = clamp(
        activeDrag.startValue.y + (point.y - activeDrag.startPointer.y),
        0,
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
  }, [dragState, onMoveNavigation, onMovePlacement, world.height, world.width]);

  function placePrefab(prefabId: string, clientX: number, clientY: number) {
    if (!stageRef.current) {
      return;
    }
    const prefab = prefabLookup.get(prefabId) ?? null;
    const point = getStagePoint(
      stageRef.current,
      clientX,
      clientY,
      world.width,
      world.height,
    );
    const size = placementSize(createWorldPlacement(prefab, []), prefab);
    onCreatePlacement(
      prefabId,
      clamp(
        point.x - Math.round(size.width / 2),
        0,
        Math.max(0, world.width - size.width),
      ),
      clamp(
        point.y - Math.round(size.height / 2),
        0,
        Math.max(0, world.height - size.height),
      ),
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
              background: world.background.groundColor,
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
              if (event.target !== event.currentTarget || !viewportRef.current) {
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
              if (event.dataTransfer.types.includes("application/x-prefab-id")) {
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
            <div
              className="editor-scene-sky"
              style={{ background: world.background.skyColor }}
            />

            {world.placements.map((placement) => {
              const prefab = prefabLookup.get(placement.prefabId) ?? null;
              const size = placementSize(placement, prefab);
              return (
                <button
                  key={placement.id}
                  className="editor-scene-object"
                  data-active={
                    selectedKey === `world:placement:${placement.id}`
                  }
                  style={{
                    left: `${placement.x}px`,
                    top: `${placement.y}px`,
                    width: `${size.width}px`,
                    height: `${size.height}px`,
                    ...prefabSurfaceStyle(prefab, assetLookup),
                  }}
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelectKey(`world:placement:${placement.id}`);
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
                    onSelectKey(`world:placement:${placement.id}`);
                    setDragState({
                      entity: "placement",
                      id: placement.id,
                      startPointer: point,
                      startValue: { x: placement.x, y: placement.y },
                      maxX: Math.max(0, world.width - size.width),
                      maxY: Math.max(0, world.height - size.height),
                    });
                  }}
                  type="button"
                >
                  <strong>{placementLabel(placement, prefab)}</strong>
                  <small>{placementHint(placement, prefab)}</small>
                </button>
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
  onChange,
}: {
  trigger: BehaviorTrigger;
  onChange: (trigger: BehaviorTrigger) => void;
}) {
  return (
    <div className="editor-stack-tight">
      <SelectField
        label="Trigger"
        value={trigger.type}
        onChange={(value) =>
          onChange(
            createLogicTrigger(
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
        <div className="editor-inline-card-copy">
          Attached to this object. Tap targets the object automatically.
        </div>
      ) : null}
      {trigger.type === "unlock_granted" ? (
        <TextField
          label="Unlock id"
          value={trigger.unlockDefinitionId}
          onChange={(value) =>
            onChange({ ...trigger, unlockDefinitionId: value })
          }
        />
      ) : null}
      {trigger.type === "item_used" ? (
        <TextField
          label="Item id"
          value={trigger.itemId ?? ""}
          hint="Leave blank to make this the fallback handler for any item on this object."
          onChange={(value) =>
            onChange({ ...trigger, itemId: value.trim() ? value : null })
          }
        />
      ) : null}
      {trigger.type === "state_changed" ? (
        <div className="editor-two-column">
          <TextField
            label="State key"
            value={trigger.stateKey}
            onChange={(value) => onChange({ ...trigger, stateKey: value })}
          />
          <TextField
            label="Equals"
            value={trigger.equals}
            onChange={(value) => onChange({ ...trigger, equals: value })}
          />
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
  onChange,
  onDelete,
}: {
  condition: LogicCondition;
  onChange: (condition: LogicCondition) => void;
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
        <div className="editor-two-column">
          <TextField
            label="State key"
            value={condition.stateKey}
            onChange={(value) => onChange({ ...condition, stateKey: value })}
          />
          <TextField
            label="Value"
            value={condition.value}
            onChange={(value) => onChange({ ...condition, value })}
          />
        </div>
      ) : null}
      {condition.type === "unlock_granted" ? (
        <TextField
          label="Unlock id"
          value={condition.unlockDefinitionId}
          onChange={(value) =>
            onChange({ ...condition, unlockDefinitionId: value })
          }
        />
      ) : null}
      {condition.type === "has_item" ? (
        <TextField
          label="Item id"
          value={condition.itemId}
          onChange={(value) => onChange({ ...condition, itemId: value })}
        />
      ) : null}
      {condition.type === "flag_enabled" ? (
        <TextField
          label="Flag key"
          value={condition.flagKey}
          onChange={(value) => onChange({ ...condition, flagKey: value })}
        />
      ) : null}
      {condition.type === "child_scope_matches" ? (
        <SelectField
          label="Scope type"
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
        <div className="editor-two-column">
          <TextField
            label="State key"
            value={action.stateKey}
            onChange={(value) => onChange({ ...action, stateKey: value })}
          />
          <TextField
            label="Value"
            value={action.value}
            onChange={(value) => onChange({ ...action, value })}
          />
        </div>
      ) : null}
      {action.type === "toggle_state" ? (
        <div className="editor-two-column">
          <TextField
            label="State key"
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
      ) : null}
      {action.type === "reveal_object" || action.type === "hide_object" ? (
        <TextField
          label="Target id"
          value={action.targetId}
          onChange={(value) => onChange({ ...action, targetId: value })}
        />
      ) : null}
      {action.type === "move_object" ? (
        <div className="editor-stack-tight">
          <TextField
            label="Target id"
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
          label="Target world"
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
      {action.type === "set_flag" ? (
        <div className="editor-two-column">
          <TextField
            label="Flag key"
            value={action.flagKey}
            onChange={(value) => onChange({ ...action, flagKey: value })}
          />
          <ToggleField
            label="Enabled"
            value={action.value}
            onChange={(value) => onChange({ ...action, value })}
          />
        </div>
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

function LogicRuleFields({
  rule,
  onChange,
}: {
  rule: BehaviorComponent;
  onChange: (rule: BehaviorComponent) => void;
}) {
  return (
    <>
      <TextField
        label="Behavior id"
        value={rule.id}
        onChange={(value) => onChange({ ...rule, id: value })}
      />

      <LogicTriggerEditor
        trigger={rule.trigger}
        onChange={(trigger) => onChange({ ...rule, trigger })}
      />

      <div className="editor-stack-tight">
        <div className="editor-section-head">
          <div>
            <div className="editor-label">Conditions</div>
            <div className="editor-inline-card-copy">
              These gate whether the behavior can fire.
            </div>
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
            <div className="editor-inline-card-copy">
              These happen when the behavior passes.
            </div>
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

function LogicRuleEditor({
  rule,
  onChange,
  onDelete,
}: {
  rule: BehaviorComponent;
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
      <LogicRuleFields rule={rule} onChange={onChange} />
    </div>
  );
}

function PrefabComponentEditor({
  component,
  componentIndex,
  parameters,
  assetLookup,
  onUploadSpriteAsset,
  onChange,
  onDelete,
}: {
  component: PrefabComponent;
  componentIndex: number;
  parameters: ParameterDefinition[];
  assetLookup: Map<string, AssetManifestEntry>;
  onUploadSpriteAsset: (
    file: File,
    assetKey: string,
  ) => Promise<AssetManifestEntry>;
  onChange: (component: PrefabComponent) => void;
  onDelete: () => void;
}) {
  const [assetUploadPending, setAssetUploadPending] = useState(false);
  const [assetUploadError, setAssetUploadError] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(true);
  const resolvedComponent = resolveParameterBindings(
    component,
    buildParameterDefaults(parameters),
  );
  const componentLabel = describeComponent(component);
  const spritePreviewUrl =
    resolvedComponent.type === "sprite"
      ? resolveAssetPublicUrl(resolvedComponent.asset, assetLookup)
      : null;
  const spriteAssetEntry =
    component.type === "sprite"
      ? (assetLookup.get(component.asset.assetKey) ?? null)
      : null;
  const componentCardStyle = createTintedCardStyle(
    `${component.type}:${componentIndex}`,
  );

  return (
    <div className="editor-stack editor-component-card" style={componentCardStyle}>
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
            label="Component type"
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
            <LogicRuleFields
              rule={component}
              onChange={(nextComponent) => onChange(nextComponent)}
            />
          ) : null}

      {component.type === "sprite" ? (
        <div className="editor-stack-tight">
          <div className="editor-two-column">
            <TextField
              label="Asset key"
              value={component.asset.assetKey}
              onChange={(value) =>
                onChange({
                  ...component,
                  asset: { ...component.asset, assetKey: value },
                })
              }
              hint={
                component.asset.kind === "image"
                  ? "Matches the uploaded R2 asset key."
                  : undefined
              }
            />
            <SelectField
              label="Kind"
              value={component.asset.kind}
              onChange={(value) =>
                onChange({
                  ...component,
                  asset: {
                    ...component.asset,
                    kind: value as "shape" | "image" | "pattern",
                  },
                })
              }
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
                  <div className="editor-inline-card-title">Image asset</div>
                  <p className="editor-inline-card-copy">
                    Upload a sprite image to R2, then this prefab will keep
                    pointing at the asset key.
                  </p>
                </div>
              </div>
              {spritePreviewUrl ? (
                <div className="editor-asset-preview">
                  <img
                    alt={component.asset.assetKey || "Sprite preview"}
                    src={spritePreviewUrl}
                  />
                </div>
              ) : (
                <div className="editor-source-note">
                  No uploaded image found for this asset key yet.
                </div>
              )}
              <div className="editor-two-column">
                <Field
                  label="Uploaded URL"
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
                  label="Upload to R2"
                  hint="Choose an image file to replace or create this asset."
                >
                  <input
                    accept="image/*"
                    className="editor-input"
                    disabled={assetUploadPending}
                    onChange={(event) => {
                      const input = event.currentTarget;
                      const file = input.files?.[0];
                      if (!file) {
                        return;
                      }
                      void (async () => {
                        setAssetUploadPending(true);
                        setAssetUploadError(null);
                        try {
                          const asset = await onUploadSpriteAsset(
                            file,
                            component.asset.assetKey,
                          );
                          onChange({
                            ...component,
                            asset: {
                              ...component.asset,
                              assetKey: asset.assetKey,
                              kind: "image",
                            },
                          });
                        } catch (error) {
                          setAssetUploadError(
                            error instanceof Error
                              ? error.message
                              : "Could not upload sprite image.",
                          );
                        } finally {
                          setAssetUploadPending(false);
                          input.value = "";
                        }
                      })();
                    }}
                    type="file"
                  />
                </Field>
              </div>
              <BindableTextField
                label="Runtime image URL"
                value={component.asset.publicUrl ?? null}
                onChange={(value) =>
                  onChange({
                    ...component,
                    asset: {
                      ...component.asset,
                      publicUrl:
                        value === null
                          ? undefined
                          : (value as typeof component.asset.publicUrl),
                    },
                  })
                }
                parameters={parameters}
                allowedParameterTypes={imageParameterTypes}
                hint="Bind this to a parent-facing image parameter to swap the image at runtime."
                nullable
              />
              {assetUploadError ? (
                <div className="editor-error-copy">{assetUploadError}</div>
              ) : null}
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
              onChange={(value) => onChange({ ...component, height: value })}
              parameters={parameters}
              min={1}
            />
          </div>
          <BindableColorField
            label={
              component.asset.kind === "image" ? "Fallback color" : "Color"
            }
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
          label="Prompt label"
          value={component.label}
          onChange={(value) => onChange({ ...component, label: value })}
          parameters={parameters}
        />
      ) : null}

      {component.type === "navigation_link" ? (
        <div className="editor-two-column">
          <BindableTextField
            label="Target world"
            value={component.targetWorldId}
            onChange={(value) =>
              onChange({ ...component, targetWorldId: value })
            }
            parameters={parameters}
          />
          <BindableTextField
            label="Button label"
            value={component.label}
            onChange={(value) => onChange({ ...component, label: value })}
            parameters={parameters}
          />
        </div>
      ) : null}

      {component.type === "rive_actor" ? (
        <div className="editor-stack-tight">
          <div className="editor-two-column">
            <BindableTextField
              label="Asset key"
              value={component.assetKey}
              onChange={(value) => onChange({ ...component, assetKey: value })}
              parameters={parameters}
            />
            <BindableTextField
              label="Label"
              value={component.label}
              onChange={(value) =>
                onChange({ ...component, label: value })
              }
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
            <div className="editor-label">Path points</div>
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
                        pointIndex === index ? { ...item, key: value } : item,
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
            onChange={(value) =>
              onChange({ ...component, axis: value })
            }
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
            onChange={(value) => onChange({ ...component, snapToPath: value })}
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

          {component.type === "unlock_binding" ? (
            <div className="editor-stack-tight">
              <BindableTextField
                label="Unlock id"
                value={component.unlockDefinitionId}
                onChange={(value) =>
                  onChange({ ...component, unlockDefinitionId: value })
                }
                parameters={parameters}
              />
              <BindableToggleField
                label="Hide until unlocked"
                value={component.hiddenUntilUnlocked}
                onChange={(value) =>
                  onChange({ ...component, hiddenUntilUnlocked: value })
                }
                parameters={parameters}
              />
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
        <div className="editor-inline-card-title">Block condition</div>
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
    </div>
  );
}

function ScriptBlockEditor({
  block,
  onChange,
  onDelete,
}: {
  block: ScriptBlock;
  onChange: (block: ScriptBlock) => void;
  onDelete: () => void;
}) {
  return (
    <div className="editor-stack">
      <div className="editor-inline-card-head">
        <div>
          <div className="editor-inline-card-title">
            {SCRIPT_BLOCK_TYPE_META[block.type].label}
          </div>
          <p className="editor-inline-card-copy">
            {SCRIPT_BLOCK_TYPE_META[block.type].description}
          </p>
        </div>
        <Button tone="ghost" onClick={onDelete}>
          Remove
        </Button>
      </div>

      <div className="editor-two-column">
        <TextField
          label="Beat id"
          value={block.id}
          onChange={(value) => onChange({ ...block, id: value })}
        />
        <SelectField
          label="Beat type"
          value={block.type}
          onChange={(value) =>
            onChange(convertScriptBlockType(block, value as ScriptBlockType))
          }
          options={scriptBlockTypeOptions.map((option) => ({
            value: option,
            label: SCRIPT_BLOCK_TYPE_META[option].label,
          }))}
        />
      </div>

      {block.type === "literal_pool" ? (
        <div className="editor-stack-tight">
          <div className="editor-section-head">
            <div className="editor-label">Lines</div>
            <Button
              tone="ghost"
              onClick={() =>
                onChange({
                  ...block,
                  lines: [...block.lines, { text: "New line", weight: 1 }],
                })
              }
            >
              Add line
            </Button>
          </div>
          {block.lines.map((line, index) => (
            <div key={`${line.text}-${index}`} className="editor-inline-card">
              <div className="editor-two-column">
                <TextAreaField
                  label={`Option ${index + 1}`}
                  value={line.text}
                  onChange={(value) =>
                    onChange({
                      ...block,
                      lines: block.lines.map((item, lineIndex) =>
                        lineIndex === index ? { ...item, text: value } : item,
                      ),
                    })
                  }
                  rows={2}
                />
                <NumberField
                  label="Weight"
                  value={line.weight}
                  min={1}
                  onChange={(value) =>
                    onChange({
                      ...block,
                      lines: block.lines.map((item, lineIndex) =>
                        lineIndex === index ? { ...item, weight: value } : item,
                      ),
                    })
                  }
                />
              </div>
              <Button
                tone="ghost"
                onClick={() =>
                  onChange({
                    ...block,
                    lines: block.lines.filter(
                      (_, lineIndex) => lineIndex !== index,
                    ),
                  })
                }
              >
                Remove line
              </Button>
            </div>
          ))}
        </div>
      ) : null}

      {block.type === "template_line" ? (
        <div className="editor-stack-tight">
          <TextAreaField
            label="Sentence template"
            value={block.template}
            onChange={(value) => onChange({ ...block, template: value })}
            rows={3}
          />
          <div className="editor-stack-tight">
            <div className="editor-label">Available placeholders</div>
            <div className="editor-chip-grid">
              {SCRIPT_TEMPLATE_TOKENS.map((token) => (
                <span key={token} className="editor-pill">
                  {token}
                </span>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {block.type === "live_stat_block" ? (
        <div className="editor-stack-tight">
          <div className="editor-section-head">
            <div>
              <div className="editor-label">Sentence parts</div>
              <p className="editor-inline-card-copy">
                Use fixed text for the stable wording, then drop live values
                where the runtime should fill them in.
              </p>
            </div>
            <div className="editor-pill-row">
              <Button
                tone="ghost"
                onClick={() =>
                  onChange({
                    ...block,
                    parts: [...block.parts, { type: "text", text: "New text" }],
                  })
                }
              >
                Add fixed text
              </Button>
              <Button
                tone="ghost"
                onClick={() =>
                  onChange({
                    ...block,
                    parts: [
                      ...block.parts,
                      { type: "live_value", key: "total_points_today" },
                    ],
                  })
                }
              >
                Add live value
              </Button>
            </div>
          </div>
          {block.parts.map((part, index) => (
            <div key={`${part.type}-${index}`} className="editor-inline-card">
              <div className="editor-inline-card-head">
                <div className="editor-inline-card-title">
                  {part.type === "text" ? "Fixed text" : "Live value"}
                </div>
                <Button
                  tone="ghost"
                  onClick={() =>
                    onChange({
                      ...block,
                      parts: block.parts.filter(
                        (_, partIndex) => partIndex !== index,
                      ),
                    })
                  }
                >
                  Remove
                </Button>
              </div>
              {part.type === "text" ? (
                <TextAreaField
                  label="Text"
                  value={part.text}
                  onChange={(value) =>
                    onChange({
                      ...block,
                      parts: block.parts.map((item, partIndex) =>
                        partIndex === index ? { ...item, text: value } : item,
                      ),
                    })
                  }
                  rows={2}
                />
              ) : (
                <SelectField
                  label="Live value"
                  value={part.key}
                  onChange={(value) =>
                    onChange({
                      ...block,
                      parts: block.parts.map((item, partIndex) =>
                        partIndex === index
                          ? {
                              ...item,
                              key: value as (typeof liveValueOptions)[number],
                            }
                          : item,
                      ),
                    })
                  }
                  options={liveValueOptions.map((option) => ({
                    value: option,
                    label: formatTitle(option),
                  }))}
                />
              )}
            </div>
          ))}
        </div>
      ) : null}

      {block.type === "llm_block" ? (
        <div className="editor-two-column">
          <TextAreaField
            label="Prompt hint"
            value={block.promptHint}
            onChange={(value) => onChange({ ...block, promptHint: value })}
            rows={3}
          />
          <NumberField
            label="Max sentences"
            value={block.maxSentences}
            min={1}
            onChange={(value) => onChange({ ...block, maxSentences: value })}
          />
        </div>
      ) : null}

      <div className="editor-stack-tight">
        <div className="editor-section-head">
          <div className="editor-label">Conditions</div>
          <Button
            tone="ghost"
            onClick={() =>
              onChange({
                ...block,
                conditions: [
                  ...block.conditions,
                  createScriptCondition("always"),
                ],
              })
            }
          >
            Add condition
          </Button>
        </div>
        {block.conditions.map((condition, index) => (
          <ScriptConditionEditor
            key={`${condition.type}-${index}`}
            condition={condition}
            onChange={(nextCondition) =>
              onChange({
                ...block,
                conditions: block.conditions.map((item, itemIndex) =>
                  itemIndex === index ? nextCondition : item,
                ),
              })
            }
            onDelete={() =>
              onChange({
                ...block,
                conditions: block.conditions.filter(
                  (_, itemIndex) => itemIndex !== index,
                ),
              })
            }
          />
        ))}
      </div>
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
    case "scriptPack": {
      const scriptPack = document as ScriptPackDefinition;
      if (selection === "script:root") {
        return true;
      }
      if (selection.startsWith("script:occasion:")) {
        const occasion = selection.replace("script:occasion:", "");
        return occasion in scriptPack.blocksByOccasion;
      }
      return false;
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

function createLogicTrigger(
  type: (typeof logicTriggerTypeOptions)[number],
): BehaviorTrigger {
  switch (type) {
    case "tap":
      return { type };
    case "enter_world":
      return { type };
    case "unlock_granted":
      return { type, unlockDefinitionId: "unlock_id" };
    case "item_used":
      return { type, itemId: "item_id" };
    case "state_changed":
      return { type, stateKey: "state_key", equals: "value" };
    case "mini_game_completed":
      return { type, miniGameId: "mini_game" };
    default:
      return { type: "enter_world" };
  }
}

type MainEditorTab = "worldPrefab" | "map" | "script";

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
  const [draftDocument, setDraftDocument] = useState<EditorDocumentByKind[K] | null>(
    null,
  );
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
          <p className="editor-inline-card-copy">
            This field becomes editable on each world instance.
          </p>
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
        label="Value type"
        value={parameter.valueType}
        onChange={(value) => {
          const nextType = value as ParameterDefinition["valueType"];
          onChange({
            ...parameter,
            valueType: nextType,
            options:
              nextType === "enum" ? enumOptions : [],
            defaultValue:
              nextType === "toggle"
                ? Boolean(parameter.defaultValue)
                : nextType === "number"
                  ? typeof parameter.defaultValue === "number"
                    ? parameter.defaultValue
                    : 0
                  : nextType === "enum"
                    ? enumOptions[0]?.value ?? "option_1"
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
          label="Default value"
          value={Boolean(parameter.defaultValue)}
          onChange={(value) => onChange({ ...parameter, defaultValue: value })}
        />
      ) : parameter.valueType === "number" ? (
        <NumberField
          label="Default value"
          value={typeof parameter.defaultValue === "number" ? parameter.defaultValue : 0}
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
                        optionIndex === index ? { ...item, label: value } : item,
                      ),
                    })
                  }
                />
              </div>
            </div>
          ))}
          <SelectField
            label="Default value"
            value={String(parameter.defaultValue)}
            onChange={(value) => onChange({ ...parameter, defaultValue: value })}
            options={enumOptions.map((option) => ({
              value: option.value,
              label: option.label,
            }))}
          />
        </div>
      ) : (
        <TextField
          label="Default value"
          value={String(parameter.defaultValue)}
          onChange={(value) => onChange({ ...parameter, defaultValue: value })}
        />
      )}
      <ToggleField
        label="Expose to parents"
        value={parameter.exposeToParents}
        onChange={(value) => onChange({ ...parameter, exposeToParents: value })}
      />
      <SelectField
        label="Owner scope"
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
    scriptPacks: [],
  });
  const [assets, setAssets] = useState<AssetManifestEntry[]>([]);
  const [activeTab, setActiveTab] = useState<MainEditorTab>("worldPrefab");
  const [fileModalOpen, setFileModalOpen] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [worldPrefabSelection, setWorldPrefabSelection] =
    useState<SelectionKey>("world:root");
  const [mapSelection, setMapSelection] = useState<SelectionKey>("map:root");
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
  const [isPending, startTransition] = useTransition();

  const worldSlot = useEditorDocumentSlot("world");
  const prefabSlot = useEditorDocumentSlot("prefab");
  const mapSlot = useEditorDocumentSlot("map");
  const scriptSlot = useEditorDocumentSlot("scriptPack");

  useEffect(() => {
    void (async () => {
      try {
        const payload = await fetchJson<ContentIndexResponse>("/api/content");
        setFiles(payload.files);
        setCompiled(payload.compiled);
        setAssets(payload.assets);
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
  const prefabFiles = useMemo(
    () => files.filter((file) => file.kind === "prefab"),
    [files],
  );
  const mapFiles = useMemo(
    () => files.filter((file) => file.kind === "map"),
    [files],
  );
  const scriptFiles = useMemo(
    () => files.filter((file) => file.kind === "scriptPack"),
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
    if (!scriptSlot.selectedPath && scriptFiles[0]) {
      scriptSlot.setSelectedPath(scriptFiles[0].relativePath);
    }
  }, [
    mapFiles,
    mapSlot,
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
  const scriptDocument = scriptSlot.draftDocument;

  const assetLookup = useMemo(
    () => new Map(assets.map((asset) => [asset.assetKey, asset])),
    [assets],
  );
  const prefabLookup = useMemo(() => {
    const lookup = new Map(compiled.prefabs.map((prefab) => [prefab.id, prefab]));
    if (prefabDocument) {
      lookup.set(prefabDocument.id, prefabDocument);
    }
    return lookup;
  }, [compiled.prefabs, prefabDocument]);
  const prefabLibrary = useMemo(
    () =>
      Array.from(prefabLookup.values()).sort((left, right) =>
        left.name.localeCompare(right.name),
      ),
    [prefabLookup],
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
    if (prefabDocument && prefabSlot.selectedPath) {
      lookup.set(prefabDocument.id, prefabSlot.selectedPath);
    }
    return lookup;
  }, [prefabDocument, prefabFiles, prefabSlot.selectedPath]);
  const compiledWorld = worldDocument
    ? (compiled.worlds.find((item) => item.id === worldDocument.id) ?? null)
    : null;
  const previewUnlockedIds = useMemo(
    () => parseCommaList(previewUnlockDraft),
    [previewUnlockDraft],
  );
  const previewKeyValue = `${compiledWorld?.id ?? "none"}:${previewUnlockDraft}:${previewResetSeed}`;
  const worldOptions = useMemo(() => {
    const lookup = new Map(
      compiled.worlds.map((world) => [world.id, { value: world.id, label: world.name }]),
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
  const unlockOptions = useMemo(
    () =>
      unlockDefinitions.map((unlock) => ({
        value: unlock.id,
        label: `${unlock.name} (${unlock.id})`,
      })),
    [],
  );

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
  }, [prefabDocument, prefabSlot.isLoading, worldDocument, worldPrefabSelection]);

  useEffect(() => {
    if (
      mapDocument &&
      !selectionExists("map", mapDocument, mapSelection)
    ) {
      setMapSelection("map:root");
    }
  }, [mapDocument, mapSelection]);

  useEffect(() => {
    if (
      scriptDocument &&
      !selectionExists("scriptPack", scriptDocument, scriptSelection)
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

  function updateMap(
    updater: (map: MapDefinition) => MapDefinition,
    nextStatus?: string,
  ) {
    if (!mapDocument) {
      return;
    }
    mapSlot.commitDocument(updater(mapDocument), nextStatus);
  }

  function updateScriptPack(
    updater: (scriptPack: ScriptPackDefinition) => ScriptPackDefinition,
    nextStatus?: string,
  ) {
    if (!scriptDocument) {
      return;
    }
    scriptSlot.commitDocument(updater(scriptDocument), nextStatus);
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
      !confirmSlotSwitch(worldSlot.currentFile?.file.label ?? "this world", worldSlot.dirty)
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
      !confirmSlotSwitch(mapSlot.currentFile?.file.label ?? "this map", mapSlot.dirty)
    ) {
      return;
    }
    mapSlot.setSelectedPath(nextPath);
    setMapSelection("map:root");
    setActiveTab("map");
  }

  function selectScriptPath(nextPath: string) {
    if (nextPath === scriptSlot.selectedPath) {
      setActiveTab("script");
      return;
    }
    if (
      !confirmSlotSwitch(
        scriptSlot.currentFile?.file.label ?? "this script pack",
        scriptSlot.dirty,
      )
    ) {
      return;
    }
    scriptSlot.setSelectedPath(nextPath);
    setScriptSelection("script:root");
    setActiveTab("script");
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
      case "prefab":
        selectPrefabPath(nextPath);
        break;
      case "map":
        selectMapPath(nextPath);
        break;
      case "scriptPack":
        selectScriptPath(nextPath);
        break;
    }
    window.requestAnimationFrame(() => setFileModalOpen(false));
  }

  async function uploadSpriteAsset(file: File, requestedAssetKey: string) {
    const formData = new FormData();
    formData.append("assetKey", requestedAssetKey);
    formData.append("file", file);

    const response = await fetch("/api/assets", {
      method: "POST",
      body: formData,
    });
    const payload = (await response.json()) as AssetUploadResponse & {
      error?: string;
    };
    if (!response.ok || !payload.asset) {
      throw new Error(payload.error ?? "Could not upload sprite image.");
    }

    setAssets((current) =>
      [
        ...current.filter((asset) => asset.assetKey !== payload.asset.assetKey),
        payload.asset,
      ].sort((left, right) => left.assetKey.localeCompare(right.assetKey)),
    );

    return payload.asset;
  }

  const allSlots = [worldSlot, prefabSlot, mapSlot, scriptSlot] as const;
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
      : activeTab === "map"
        ? mapSlot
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
  ].filter((message, index, array): message is string =>
    Boolean(message) && array.indexOf(message) === index,
  );

  const debugSourcePanel = showDebug ? (
    <Panel
      title="Debug source"
      subtitle="The raw JSONC stays editable when you need to drop to source."
    >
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
        <EmptyState
          title="No file open"
          body="Choose a world, map, prefab, or script file first."
        />
      )}
    </Panel>
  ) : null;

  const debugMetaPanel = showDebug ? (
    <Panel title="Debug" subtitle="Compile counts and a raw preview.">
      <div className="editor-stack">
        <div className="editor-summary-grid">
          <SummaryTile label="Worlds" value={String(compiled.worlds.length)} />
          <SummaryTile label="Maps" value={String(compiled.maps.length)} />
          <SummaryTile label="Prefabs" value={String(compiled.prefabs.length)} />
          <SummaryTile
            label="Script packs"
            value={String(compiled.scriptPacks.length)}
          />
        </div>
        <div className="editor-stack-tight">
          <div className="editor-label">Draft preview</div>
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

  const worldPrefabInspector = (() => {
    if (worldPrefabSelection.startsWith("prefab:")) {
      if (!prefabDocument) {
        return (
          <Panel
            title="Inspector"
            subtitle={prefabSlot.isLoading ? "Loading prefab" : "Prefab"}
            className="editor-panel-fill editor-panel-scroll"
          >
            <EmptyState
              title={prefabSlot.isLoading ? "Loading prefab" : "No prefab selected"}
              body="Pick a prefab from the library to edit its shell, parameters, and components."
            />
          </Panel>
        );
      }

      return (
        <Panel title="Inspector" className="editor-panel-fill editor-panel-scroll">
          <div className="editor-stack">
            <div className="editor-two-column">
              <TextField
                label="Prefab id"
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
                label="Default width"
                value={prefabDocument.defaultWidth}
                min={1}
                onChange={(value) =>
                  updatePrefab((prefab) => ({ ...prefab, defaultWidth: value }))
                }
              />
              <NumberField
                label="Default height"
                value={prefabDocument.defaultHeight}
                min={1}
                onChange={(value) =>
                  updatePrefab((prefab) => ({ ...prefab, defaultHeight: value }))
                }
              />
            </div>

            <div className="editor-stack-tight editor-inspector-section">
              <div className="editor-section-head editor-inspector-section-head">
                <div>
                  <div className="editor-label editor-inspector-section-title">Default states</div>
                  <div className="editor-inline-card-copy">
                    These seed the prefab before any instance logic changes it.
                  </div>
                </div>
                <Button
                  tone="ghost"
                  onClick={() =>
                    updatePrefab((prefab) => ({
                      ...prefab,
                      defaultStates: {
                        ...prefab.defaultStates,
                        [makeUniqueId("state", Object.keys(prefab.defaultStates))]:
                          "closed",
                      },
                    }))
                  }
                >
                  Add state
                </Button>
              </div>
              {Object.entries(prefabDocument.defaultStates).map(([key, value]) => (
                <div key={key} className="editor-inline-card">
                  <div className="editor-two-column">
                    <TextField
                      label="Key"
                      value={key}
                      onChange={(nextKey) =>
                        updatePrefab((prefab) => {
                          const nextStates = { ...prefab.defaultStates };
                          const currentValue = nextStates[key];
                          delete nextStates[key];
                          nextStates[nextKey] = currentValue ?? value;
                          return { ...prefab, defaultStates: nextStates };
                        })
                      }
                    />
                    <TextField
                      label="Value"
                      value={value}
                      onChange={(nextValue) =>
                        updatePrefab((prefab) => ({
                          ...prefab,
                          defaultStates: {
                            ...prefab.defaultStates,
                            [key]: nextValue,
                          },
                        }))
                      }
                    />
                  </div>
                  <Button
                    tone="ghost"
                    onClick={() =>
                      updatePrefab((prefab) => {
                        const nextStates = { ...prefab.defaultStates };
                        delete nextStates[key];
                        return { ...prefab, defaultStates: nextStates };
                      })
                    }
                  >
                    Remove state
                  </Button>
                </div>
              ))}
            </div>

            <div className="editor-stack-tight editor-inspector-section">
              <div className="editor-section-head editor-inspector-section-head">
                <div>
                  <div className="editor-label editor-inspector-section-title">Parameters</div>
                  <div className="editor-inline-card-copy">
                    Curated values you want placements or parent-facing tools to control.
                  </div>
                </div>
                <Button
                  tone="ghost"
                  onClick={() => {
                    const nextParameter = createParameterDefinition(
                      prefabDocument.parameters.map((parameter) => parameter.key),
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
                  <div className="editor-inline-card-title">No parameters yet</div>
                  <p className="editor-inline-card-copy">
                    Add a parameter when you want to intentionally expose text,
                    number, image, enum, or toggle control.
                  </p>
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
                  <div className="editor-label editor-inspector-section-title">Components</div>
                  <div className="editor-inline-card-copy">
                    One long inspector list, like Unity.
                  </div>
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
                  <div className="editor-inline-card-title">No components yet</div>
                  <p className="editor-inline-card-copy">
                    Start with a sprite, then add labels, hotspots, bindings, or rules.
                  </p>
                </div>
              ) : (
                prefabDocument.components.map((component, index) => (
                  <PrefabComponentEditor
                    key={component.id}
                    component={component}
                    componentIndex={index}
                    parameters={prefabDocument.parameters}
                    assetLookup={assetLookup}
                    onUploadSpriteAsset={uploadSpriteAsset}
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
          </div>
        </Panel>
      );
    }

    if (!worldDocument) {
      return (
        <Panel
          title="Inspector"
          subtitle="World"
          className="editor-panel-fill editor-panel-scroll"
        >
          <EmptyState
            title="No world selected"
            body="Choose a world file to edit the stage and instance data."
          />
        </Panel>
      );
    }

    if (worldPrefabSelection === "world:root") {
      return (
        <Panel
          title="Inspector"
          subtitle={`World • ${worldDocument.name}`}
          className="editor-panel-fill editor-panel-scroll"
        >
          <div className="editor-stack">
            <div className="editor-two-column">
              <TextField
                label="World id"
                value={worldDocument.id}
                onChange={(value) =>
                  updateWorld((world) => ({ ...world, id: value }))
                }
              />
              <TextField
                label="Map id"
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
                label="Scope type"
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
              label="Entry message tag"
              value={worldDocument.entryMessageTag}
              onChange={(value) =>
                updateWorld((world) => ({ ...world, entryMessageTag: value }))
              }
            />
            <div className="editor-two-column">
              <ColorField
                label="Sky"
                value={worldDocument.background.skyColor}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    background: { ...world.background, skyColor: value },
                  }))
                }
              />
              <ColorField
                label="Ground"
                value={worldDocument.background.groundColor}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    background: { ...world.background, groundColor: value },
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
            <div className="editor-inline-card">
              <div className="editor-inline-card-title">World behavior</div>
              <p className="editor-inline-card-copy">
                Global behavior now lives on controller objects in the stage.
                Add an invisible prefab with behavior components when the whole
                world needs a manager.
              </p>
            </div>
          </div>
        </Panel>
      );
    }

    if (worldPrefabSelection.startsWith("world:placement:")) {
      const placementId = worldPrefabSelection.replace("world:placement:", "");
      const placement =
        worldDocument.placements.find((item) => item.id === placementId) ?? null;
      if (!placement) {
        return null;
      }
      const prefab = prefabLookup.get(placement.prefabId) ?? null;
      const selectedPlacementId = placement.id;
      const parameters = prefab?.parameters ?? [];
      const prefabPath = prefab ? prefabPathById.get(prefab.id) ?? null : null;
      const resolvedPrefabComponents = getResolvedPrefabComponents(
        prefab,
        placement.parameterValues,
      );
      const resolvedPlacementObject = getResolvedPlacementObject(placement, prefab);
      const navigationLink = getWorldObjectNavigationLinkComponent(
        resolvedPlacementObject,
      );
      const resolvedPrefabNavigationLink = resolvedPrefabComponents.find(
        (component) => component.type === "navigation_link",
      );
      const resolvedPlacementUnlockBinding = resolvedPlacementObject.components.find(
        (component) =>
          component.type === "unlock_binding" && component.hiddenUntilUnlocked,
      );
      const resolvedPrefabUnlockBinding = resolvedPrefabComponents.find(
        (component) =>
          component.type === "unlock_binding" && component.hiddenUntilUnlocked,
      );
      const baseNavigationLink =
        prefab?.components.find(
          (
            component,
          ): component is Extract<PrefabDefinition["components"][number], { type: "navigation_link" }> =>
            component.type === "navigation_link",
        ) ?? null;
      const baseLabelComponent =
        prefab?.components.find(
          (
            component,
          ): component is Extract<PrefabDefinition["components"][number], { type: "label" }> =>
            component.type === "label",
        ) ?? null;
      const labelOverrideComponent = baseLabelComponent
        ? placement.components.find(
            (component) =>
              component.id === baseLabelComponent.id && component.type === "label",
          )
        : placement.components.find((component) => component.type === "label");
      const baseUnlockBinding =
        prefab?.components.find(
          (
            component,
          ): component is Extract<PrefabDefinition["components"][number], { type: "unlock_binding" }> =>
            component.type === "unlock_binding",
        ) ?? null;
      const unlockBindingOverrideComponent = baseUnlockBinding
        ? placement.components.find(
            (component) =>
              component.id === baseUnlockBinding.id &&
              component.type === "unlock_binding",
          )
        : placement.components.find(
            (component) => component.type === "unlock_binding",
          );
      const inheritedLabel = (() => {
        const baseLabel = resolvedPrefabComponents.find(
          (component) => component.type === "label",
        );
        return baseLabel?.type === "label"
          ? baseLabel.text
          : prefab?.name ?? placement.id;
      })();
      const targetWorldOptions = navigationLink
        ? [
            {
              value: "",
              label:
                baseNavigationLink
                  ? `Use prefab target (${resolvedPrefabNavigationLink?.type === "navigation_link" ? resolvedPrefabNavigationLink.targetWorldId : navigationLink.targetWorldId})`
                  : "Clear target",
            },
            ...worldOptions,
          ]
        : worldOptions;
      const resolvedUnlockId =
        resolvedPlacementUnlockBinding?.type === "unlock_binding"
          ? resolvedPlacementUnlockBinding.unlockDefinitionId
          : "";
      const hiddenUntilUnlockOptions = resolvedUnlockId &&
        !unlockOptions.some((option) => option.value === resolvedUnlockId)
        ? [
            {
              value: resolvedUnlockId,
              label: `${resolvedUnlockId} (custom)`,
            },
            ...unlockOptions,
          ]
        : unlockOptions;
      const placementBehaviorComponents = placement.components.filter(
        (component): component is Extract<WorldPlacement["components"][number], { type: "behavior" }> =>
          component.type === "behavior",
      );

      return (
        <Panel
          title="Inspector"
          subtitle={`Instance • ${placement.id}`}
          className="editor-panel-fill editor-panel-scroll"
        >
          <div className="editor-stack">
            <div className="editor-inline-card">
              <div className="editor-inline-card-head">
                <div>
                  <div className="editor-inline-card-title">
                    {prefab?.name ?? placement.prefabId}
                  </div>
                  <p className="editor-inline-card-copy">
                    This inspector edits the placed instance. Prefab defaults live in the library.
                  </p>
                </div>
                {prefabPath ? (
                  <Button tone="ghost" onClick={() => selectPrefabPath(prefabPath)}>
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

            <div className="editor-two-column">
              <TextField
                label="Object id"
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
                      item.id === placement.id ? { ...item, prefabId: value } : item,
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
                      ? `Blank uses prefab width: ${prefab.defaultWidth}.`
                      : "Set a width only if this instance needs one."
                    : "This value only affects this placed instance."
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
                      ? `Blank uses prefab height: ${prefab.defaultHeight}.`
                      : "Set a height only if this instance needs one."
                    : "This value only affects this placed instance."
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
            <TextField
              label="Text"
              value={
                labelOverrideComponent?.type === "label"
                  ? String(labelOverrideComponent.text)
                  : ""
              }
              hint={`Blank uses prefab label: ${inheritedLabel}.`}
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

                          const template =
                            baseLabelComponent
                              ? baseLabelComponent
                              : (createPrefabComponent(
                                  "label",
                                  item.components.map((component) => component.id),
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
                label="Target world"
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
            <SelectField
              label="Hidden until unlock"
              value={
                baseUnlockBinding
                  ? resolvedUnlockId ===
                    (resolvedPrefabUnlockBinding?.type === "unlock_binding"
                      ? resolvedPrefabUnlockBinding.unlockDefinitionId
                      : "")
                    ? ""
                    : resolvedUnlockId
                  : resolvedUnlockId
              }
              hint="Pick an unlock to gate this instance, or inherit the prefab/default visibility."
              onChange={(value) =>
                updateWorld((world) => ({
                  ...world,
                  placements: world.placements.map((item) =>
                    item.id === placement.id
                      ? (() => {
                          if (!value) {
                            return unlockBindingOverrideComponent
                              ? removePlacementComponentById(
                                  item,
                                  unlockBindingOverrideComponent.id,
                                )
                              : item;
                          }

                          const template =
                            baseUnlockBinding
                              ? baseUnlockBinding
                              : (createPrefabComponent(
                                  "unlock_binding",
                                  item.components.map((component) => component.id),
                                ) as Extract<
                                  PrefabComponent,
                                  { type: "unlock_binding" }
                                >);
                          return upsertPlacementComponent(item, {
                            ...template,
                            id: template.id,
                            unlockDefinitionId: value,
                            hiddenUntilUnlocked: true,
                          });
                        })()
                      : item,
                  ),
                }))
              }
              options={[
                {
                  value: "",
                  label:
                    baseUnlockBinding
                      ? `Use prefab unlock (${resolvedPrefabUnlockBinding?.type === "unlock_binding" ? resolvedPrefabUnlockBinding.unlockDefinitionId : "prefab"})`
                      : "Always visible",
                },
                ...hiddenUntilUnlockOptions,
              ]}
            />
            <div className="editor-stack-tight">
              <div className="editor-section-head">
                <div>
                  <div className="editor-label">Extra behaviors</div>
                  <div className="editor-inline-card-copy">
                    Instance-only behavior lives here. Use this for per-world
                    variants instead of a shared prefab rule library.
                  </div>
                </div>
                <Button
                  tone="ghost"
                  onClick={() => {
                    const nextBehavior = createLogicRule(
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
              {placement.components.length === 0 ? (
                <div className="editor-inline-card">
                  <div className="editor-inline-card-title">
                    No extra behaviors yet
                  </div>
                  <p className="editor-inline-card-copy">
                    Keep shared behavior on the prefab. Add one here only when
                    this placed instance needs custom behavior.
                  </p>
                </div>
              ) : (
                placementBehaviorComponents.map((component, componentIndex) => (
                  <div
                    key={`${component.id}-${componentIndex}`}
                    className="editor-inline-card"
                  >
                    <LogicRuleEditor
                      rule={component}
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
                        value={typeof parameterValue === "number" ? parameterValue : 0}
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

                  return (
                    <TextField
                      key={parameter.key}
                      label={parameter.label}
                      value={String(parameterValue)}
                      onChange={updateParameterValue}
                      hint={
                        parameter.valueType === "image"
                          ? "Runtime image URL or asset URL."
                          : undefined
                      }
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
      const navigationId = worldPrefabSelection.replace("world:navigation:", "");
      const navigation =
        worldDocument.navigation.find((item) => item.id === navigationId) ?? null;
      if (!navigation) {
        return null;
      }
      return (
        <Panel
          title="Inspector"
          subtitle={`Navigation • ${navigation.id}`}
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
                label="Link id"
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
                      item.id === navigation.id ? { ...item, label: value } : item,
                    ),
                  }))
                }
              />
            </div>
            <SelectField
              label="Target world"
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
        <Panel
          title="Inspector"
          subtitle="Map"
          className="editor-panel-fill editor-panel-scroll"
        >
          <EmptyState
            title="No map selected"
            body="Choose a map file to edit node layout and start worlds."
          />
        </Panel>
      );
    }

    if (mapSelection === "map:root") {
      return (
        <Panel
          title="Inspector"
          subtitle={`Map • ${mapDocument.name}`}
          className="editor-panel-fill editor-panel-scroll"
        >
          <div className="editor-stack">
            <div className="editor-two-column">
              <TextField
                label="Map id"
                value={mapDocument.id}
                onChange={(value) => updateMap((map) => ({ ...map, id: value }))}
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
                label="Child starts in"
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
                label="Shared starts in"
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
    const nodeWorld = compiled.worlds.find((item) => item.id === node.worldId) ?? null;
    return (
      <Panel
        title="Inspector"
        subtitle={`Node • ${nodeWorld?.name ?? node.label}`}
        className="editor-panel-fill editor-panel-scroll"
      >
        <div className="editor-stack">
          <div className="editor-two-column">
            <Field label="World">
              <div className="editor-input editor-readonly-value">
                {nodeWorld?.name ?? node.label}
              </div>
            </Field>
            <Field label="World id">
              <div className="editor-input editor-readonly-value">{node.worldId}</div>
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
            <Field label="Scope type">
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

  const scriptInspector = (() => {
    if (!scriptDocument) {
      return (
        <Panel
          title="Inspector"
          subtitle="Script pack"
          className="editor-panel-fill editor-panel-scroll"
        >
          <EmptyState
            title="No script pack selected"
            body="Choose a script pack from the Script tab."
          />
        </Panel>
      );
    }

    if (scriptSelection === "script:root") {
      return (
        <Panel
          title="Inspector"
          subtitle={`Script pack • ${scriptDocument.characterId}`}
          className="editor-panel-fill editor-panel-scroll"
        >
          <div className="editor-stack">
            <div className="editor-two-column">
              <TextField
                label="Pack id"
                value={scriptDocument.id}
                onChange={(value) =>
                  updateScriptPack((scriptPack) => ({ ...scriptPack, id: value }))
                }
              />
              <TextField
                label="Character id"
                value={scriptDocument.characterId}
                onChange={(value) =>
                  updateScriptPack((scriptPack) => ({
                    ...scriptPack,
                    characterId: value,
                  }))
                }
              />
            </div>
            <div className="editor-inline-card">
              <div className="editor-inline-card-title">Authoring flow</div>
              <p className="editor-inline-card-copy">
                Open one occasion at a time, keep beats in reading order, and
                use the inspector for quick guidance while you author.
              </p>
            </div>
          </div>
        </Panel>
      );
    }

    const occasion = scriptSelection.replace("script:occasion:", "");
    const blocks = scriptDocument.blocksByOccasion[occasion] ?? null;
    if (!blocks) {
      return null;
    }
    return (
      <Panel
        title="Inspector"
        subtitle={`Occasion guide • ${occasion}`}
        className="editor-panel-fill editor-panel-scroll"
      >
        <div className="editor-stack">
          <div className="editor-two-column">
            <SummaryTile label="Occasion" value={occasion} />
            <SummaryTile label="Beats" value={String(blocks.length)} />
          </div>
          <div className="editor-inline-card">
            <div className="editor-inline-card-title">
              Template sentence vs dynamic sentence
            </div>
            <p className="editor-inline-card-copy">
              Use a template sentence when the full line stays authored and only
              named placeholders swap in. Use a dynamic sentence when you need to
              stitch authored text and live runtime values together.
            </p>
          </div>
          <div className="editor-board-grid">
            {scriptBlockTypeOptions.map((blockType) => (
              <article key={blockType} className="editor-board-card">
                <header>
                  <strong>{SCRIPT_BLOCK_TYPE_META[blockType].label}</strong>
                </header>
                <p className="editor-inline-card-copy">
                  {SCRIPT_BLOCK_TYPE_META[blockType].description}
                </p>
              </article>
            ))}
          </div>
          <div className="editor-stack-tight">
            <div className="editor-label">Template placeholders</div>
            <div className="editor-chip-grid">
              {SCRIPT_TEMPLATE_TOKENS.map((token) => (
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
                  setWorldPrefabSelection(`world:placement:${nextPlacement.id}`);
                }}
              />
            ) : (
              <EmptyState
                title="No world file"
                body="Open a world file to arrange the scene."
              />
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

          <Panel className="editor-panel-fill editor-panel-scroll">
            {prefabLibrary.length > 0 ? (
              <div className="editor-prefab-library">
                {prefabLibrary.map((prefab) => {
                  const prefabPath = prefabPathById.get(prefab.id) ?? null;
                  return (
                    <button
                      key={prefab.id}
                      className="editor-prefab-library-card"
                      data-active={
                        worldPrefabSelection.startsWith("prefab:") &&
                        prefabDocument?.id === prefab.id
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
                        style={prefabSurfaceStyle(prefab, assetLookup)}
                      />
                      <strong className="editor-prefab-library-card-name">
                        {prefab.name}
                      </strong>
                    </button>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                title="No prefabs yet"
                body="Author a prefab file to populate the library."
              />
            )}
          </Panel>
        </div>

        {showDebug ? (
          <Panel
            title="Compiled runtime"
            subtitle={
              compiledWorld
                ? `${compiledWorld.name} • ${compiledWorld.objects.length} compiled objects`
                : "Compile this world to refresh runtime data."
            }
          >
            <div className="editor-stack">
              <div className="editor-two-column">
                <TextField
                  label="Unlocked ids"
                  value={previewUnlockDraft}
                  onChange={setPreviewUnlockDraft}
                  placeholder="unlock_demo_statue, unlock_garden_lantern"
                />
                <Field label="Preview controls">
                  <div className="editor-pill-row">
                    <Button
                      tone="ghost"
                      onClick={() => setPreviewResetSeed((current) => current + 1)}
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

  const mapWorkspace = (
    <>
      <main className="editor-workspace">
        <Panel
          title="Map canvas"
          subtitle="Map stays its own tab."
          className="editor-panel-fill"
          actions={
            mapFiles.length > 0 ? (
              <label className="editor-toolbar-select">
                <span>Map</span>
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
            <EmptyState
              title="No map file"
              body="Open a map file to arrange world nodes."
            />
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

  const scriptWorkspacePanel = (() => {
    if (!scriptDocument) {
      return (
        <Panel
          title="Script board"
          subtitle="Script packs live on their own tab."
          className="editor-panel-fill editor-panel-scroll"
        >
          <EmptyState
            title="No script pack file"
            body="Choose a script pack to edit authored beats."
          />
        </Panel>
      );
    }

    if (scriptSelection === "script:root") {
      return (
        <Panel
          title="Script files"
          subtitle="Open one occasion file at a time."
          className="editor-panel-fill editor-panel-scroll"
        >
          <div className="editor-stack">
            <div className="editor-section-head">
              <div className="editor-inline-card-copy">
                Each occasion acts like its own script file. Open one to edit the beats in order.
              </div>
              <Button
                tone="ghost"
                onClick={() => {
                  const nextOccasion = makeUniqueId(
                    "occasion",
                    Object.keys(scriptDocument.blocksByOccasion),
                  );
                  updateScriptPack((scriptPack) => ({
                    ...scriptPack,
                    blocksByOccasion: {
                      ...scriptPack.blocksByOccasion,
                      [nextOccasion]: [],
                    },
                  }));
                  setScriptSelection(`script:occasion:${nextOccasion}`);
                }}
              >
                Add occasion
              </Button>
            </div>
            <div className="editor-board-grid">
              {Object.entries(scriptDocument.blocksByOccasion).map(([occasion, blocks]) => (
                <article key={occasion} className="editor-board-card">
                  <header>
                    <strong>{occasion}</strong>
                    <span>{blocks.length} beats</span>
                  </header>
                  <div className="editor-inline-actions">
                    <Button
                      tone="ghost"
                      onClick={() => setScriptSelection(`script:occasion:${occasion}`)}
                    >
                      Open occasion
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </Panel>
      );
    }

    const selectedOccasion = scriptSelection.replace("script:occasion:", "");
    const blocks = scriptDocument.blocksByOccasion[selectedOccasion] ?? null;

    if (!blocks) {
      return (
        <Panel
          title="Occasion file"
          subtitle="Create an occasion to start authoring lines."
          className="editor-panel-fill editor-panel-scroll"
        >
          <EmptyState
            title="No occasion yet"
            body="Add an occasion file, then author beats here."
          />
        </Panel>
      );
    }

    return (
      <Panel
        title={`${selectedOccasion} file`}
        subtitle="Each block is one beat or sentence in reading order."
        className="editor-panel-fill editor-panel-scroll"
      >
        <div className="editor-stack">
          <div className="editor-section-head">
            <div>
              <div className="editor-panel-kicker">Occasion config</div>
              <div className="editor-inline-card-copy">
                Keep lightweight file settings here, then author beats below.
              </div>
            </div>
            <div className="editor-inline-actions">
              <Badge tone="sky">{blocks.length} beats</Badge>
              <Button
                tone="ghost"
                onClick={() => {
                  updateScriptPack((scriptPack) => {
                    const nextBlocks = { ...scriptPack.blocksByOccasion };
                    delete nextBlocks[selectedOccasion];
                    return { ...scriptPack, blocksByOccasion: nextBlocks };
                  });
                  setScriptSelection("script:root");
                }}
              >
                Delete occasion
              </Button>
            </div>
          </div>
          <div className="editor-two-column">
            <TextField
              label="Occasion key"
              value={selectedOccasion}
              onChange={(value) =>
                updateScriptPack((scriptPack) => {
                  const nextOccasionKey = value || selectedOccasion;
                  const nextBlocks = { ...scriptPack.blocksByOccasion };
                  const currentBlocks = nextBlocks[selectedOccasion] ?? [];
                  delete nextBlocks[selectedOccasion];
                  nextBlocks[nextOccasionKey] = currentBlocks;
                  if (nextOccasionKey !== selectedOccasion) {
                    setScriptSelection(`script:occasion:${nextOccasionKey}`);
                  }
                  return { ...scriptPack, blocksByOccasion: nextBlocks };
                })
              }
            />
            <TextField
              label="Character id"
              value={scriptDocument.characterId}
              onChange={(value) =>
                updateScriptPack((scriptPack) => ({
                  ...scriptPack,
                  characterId: value,
                }))
              }
            />
          </div>

          <div className="editor-stack-tight">
            <div className="editor-label">Add beat</div>
            <div className="editor-chip-grid">
              {scriptBlockTypeOptions.map((blockType) => (
                <button
                  key={blockType}
                  className="editor-tag"
                  onClick={() => {
                    const nextBlock = createScriptBlock(
                      blockType,
                      blocks.map((block) => block.id),
                    );
                    updateScriptPack((scriptPack) => ({
                      ...scriptPack,
                      blocksByOccasion: {
                        ...scriptPack.blocksByOccasion,
                        [selectedOccasion]: [
                          ...(scriptPack.blocksByOccasion[selectedOccasion] ?? []),
                          nextBlock,
                        ],
                      },
                    }));
                  }}
                  type="button"
                >
                  {SCRIPT_BLOCK_TYPE_META[blockType].label}
                </button>
              ))}
            </div>
          </div>

          <div className="editor-stack">
            {blocks.map((block, index) => (
              <div
                key={`${selectedOccasion}-${block.id}-${index}`}
                className="editor-inline-card"
              >
                <div className="editor-section-head">
                  <div>
                    <div className="editor-panel-kicker">Beat {index + 1}</div>
                    <div className="editor-inline-card-copy">
                      {describeScriptBlock(block)}
                    </div>
                  </div>
                  <div className="editor-inline-actions">
                    <Button
                      tone="ghost"
                      onClick={() => {
                        if (index === 0) {
                          return;
                        }
                        updateScriptPack((scriptPack) => {
                          const nextBlocks = [
                            ...(scriptPack.blocksByOccasion[selectedOccasion] ?? []),
                          ];
                          [nextBlocks[index - 1], nextBlocks[index]] = [
                            nextBlocks[index],
                            nextBlocks[index - 1],
                          ];
                          return {
                            ...scriptPack,
                            blocksByOccasion: {
                              ...scriptPack.blocksByOccasion,
                              [selectedOccasion]: nextBlocks,
                            },
                          };
                        });
                      }}
                    >
                      Up
                    </Button>
                    <Button
                      tone="ghost"
                      onClick={() => {
                        if (index === blocks.length - 1) {
                          return;
                        }
                        updateScriptPack((scriptPack) => {
                          const nextBlocks = [
                            ...(scriptPack.blocksByOccasion[selectedOccasion] ?? []),
                          ];
                          [nextBlocks[index], nextBlocks[index + 1]] = [
                            nextBlocks[index + 1],
                            nextBlocks[index],
                          ];
                          return {
                            ...scriptPack,
                            blocksByOccasion: {
                              ...scriptPack.blocksByOccasion,
                              [selectedOccasion]: nextBlocks,
                            },
                          };
                        });
                      }}
                    >
                      Down
                    </Button>
                  </div>
                </div>

                <ScriptBlockEditor
                  block={block}
                  onChange={(nextBlock) =>
                    updateScriptPack((scriptPack) => ({
                      ...scriptPack,
                      blocksByOccasion: {
                        ...scriptPack.blocksByOccasion,
                        [selectedOccasion]: scriptPack.blocksByOccasion[
                          selectedOccasion
                        ]!.map((item, itemIndex) =>
                          itemIndex === index ? nextBlock : item,
                        ),
                      },
                    }))
                  }
                  onDelete={() =>
                    updateScriptPack((scriptPack) => ({
                      ...scriptPack,
                      blocksByOccasion: {
                        ...scriptPack.blocksByOccasion,
                        [selectedOccasion]: scriptPack.blocksByOccasion[
                          selectedOccasion
                        ]!.filter((_, itemIndex) => itemIndex !== index),
                      },
                    }))
                  }
                />
              </div>
            ))}
          </div>
        </div>
      </Panel>
    );
  })();

  const scriptWorkspace = (
    <>
      <main className="editor-workspace">
        <div className="editor-subtabs">
          <label className="editor-toolbar-select">
            <span>Script</span>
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
            : activeTab === "map"
              ? mapSlot.selectedPath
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
            World / Prefab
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
            data-active={activeTab === "script"}
            onClick={() => setActiveTab("script")}
            type="button"
          >
            Script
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
            disabled={isPending || hasBlockingDirtySourceError || !hasDirtyDocuments}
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
        {activeTab === "map" ? mapWorkspace : null}
        {activeTab === "script" ? scriptWorkspace : null}
      </div>
    </div>
  );
}
