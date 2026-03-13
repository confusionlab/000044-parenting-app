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
} from "react";

import type {
  AssetManifestEntry,
  AssetRef,
  CompiledWorldManifest,
  LogicAction,
  LogicCondition,
  LogicRule,
  LogicTrigger,
  MapDefinition,
  PrefabDefinition,
  ScriptPackDefinition,
  WorldDefinition,
} from "@repo/game-world-schema";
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
  createWorldNavigation,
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
  "logicPack",
  "scriptPack",
];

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
  return asset.color ?? assetLookup.get(asset.assetKey)?.color ?? fallbackColor;
}

function resolveAssetPublicUrl(
  asset: AssetRef | null | undefined,
  assetLookup: Map<string, AssetManifestEntry>,
) {
  if (!asset) {
    return null;
  }
  return asset.publicUrl ?? assetLookup.get(asset.assetKey)?.publicUrl ?? null;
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
  return (
    prefab?.components.find(
      (component): component is Extract<PrefabComponent, { type: "sprite" }> =>
        component.type === "sprite",
    )?.asset ?? null
  );
}

function prefabColor(
  prefab: PrefabDefinition | null,
  assetLookup: Map<string, AssetManifestEntry>,
) {
  const spriteAsset = getPrefabSpriteAsset(prefab);
  if (spriteAsset) {
    return resolveAssetColor(spriteAsset, assetLookup, "#F5F3EA");
  }

  const riveActor = prefab?.components.find(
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
  if (placement.overrides.label) {
    return placement.overrides.label;
  }

  const labelComponent = prefab?.components.find(
    (component): component is Extract<PrefabComponent, { type: "label" }> =>
      component.type === "label",
  );
  if (labelComponent) {
    return labelComponent.text;
  }

  return prefab?.name ?? placement.id;
}

function placementHint(
  placement: WorldPlacement,
  prefab: PrefabDefinition | null,
) {
  const draggable = prefab?.components.find(
    (component) => component.type === "draggable",
  );
  const navLink = prefab?.components.find(
    (component) => component.type === "navigation_link",
  );
  const hotspot = prefab?.components.find(
    (component) => component.type === "interaction_hotspot",
  );
  if (hotspot?.type === "interaction_hotspot") {
    return draggable?.type === "draggable"
      ? `${hotspot.label} / drag`
      : hotspot.label;
  }
  if (navLink?.type === "navigation_link") {
    return placement.overrides.targetWorldId ?? navLink.targetWorldId;
  }
  if (draggable?.type === "draggable") {
    return "Draggable";
  }
  return prefab?.components[0]?.type ?? "Object";
}

function getWorldObjectSpriteAsset(
  worldObject: CompiledWorldManifest["objects"][number],
) {
  return (
    worldObject.components.find(
      (
        component,
      ): component is Extract<
        CompiledWorldManifest["objects"][number]["components"][number],
        { type: "sprite" }
      > => component.type === "sprite",
    )?.asset ?? null
  );
}

function objectColor(
  worldObject: CompiledWorldManifest["objects"][number],
  assetLookup: Map<string, AssetManifestEntry>,
) {
  const spriteAsset = getWorldObjectSpriteAsset(worldObject);
  if (spriteAsset) {
    return resolveAssetColor(spriteAsset, assetLookup, "#ffffff");
  }

  const riveActor = worldObject.components.find(
    (component) => component.type === "rive_actor",
  );
  if (riveActor?.type === "rive_actor" && riveActor.fallbackColor) {
    return riveActor.fallbackColor;
  }

  return "#ffffff";
}

function objectSurfaceStyle(
  worldObject: CompiledWorldManifest["objects"][number],
  assetLookup: Map<string, AssetManifestEntry>,
) {
  const fallbackColor = objectColor(worldObject, assetLookup);
  return buildAssetSurfaceStyle(
    getWorldObjectSpriteAsset(worldObject),
    assetLookup,
    fallbackColor,
  );
}

function objectLabel(worldObject: CompiledWorldManifest["objects"][number]) {
  const label = worldObject.components.find(
    (
      component,
    ): component is Extract<
      CompiledWorldManifest["objects"][number]["components"][number],
      { type: "label" }
    > => component.type === "label",
  );
  if (label) {
    return label.text;
  }

  const riveActor = worldObject.components.find(
    (component) => component.type === "rive_actor",
  );
  if (riveActor?.type === "rive_actor" && riveActor.label) {
    return riveActor.label;
  }

  const parameterText = Object.values(worldObject.parameterValues).find(
    (value) => typeof value === "string",
  );
  return typeof parameterText === "string" ? parameterText : worldObject.id;
}

function objectHint(worldObject: CompiledWorldManifest["objects"][number]) {
  const hotspot = worldObject.components.find(
    (component) => component.type === "interaction_hotspot",
  );
  const draggable = worldObject.components.find(
    (component) => component.type === "draggable",
  );
  if (hotspot?.type === "interaction_hotspot") {
    return draggable?.type === "draggable"
      ? `${hotspot.label} or drag`
      : hotspot.label;
  }

  const gate = worldObject.components.find(
    (component) => component.type === "game_world_item_gate",
  );
  if (gate?.type === "game_world_item_gate") {
    return `Needs ${gate.requiredItemId}`;
  }

  const audioCue = worldObject.components.find(
    (component) => component.type === "audio_cue",
  );
  if (audioCue?.type === "audio_cue") {
    return audioCue.label;
  }

  if (draggable?.type === "draggable") {
    return "Drag";
  }

  return null;
}

function describeTrigger(trigger: LogicTrigger) {
  switch (trigger.type) {
    case "tap":
      return `Tap ${trigger.targetId}`;
    case "enter_world":
      return "Enter world";
    case "unlock_granted":
      return `Unlock ${trigger.unlockDefinitionId}`;
    case "item_used":
      return `Use ${trigger.itemId} on ${trigger.targetId}`;
    case "state_changed":
      return `${trigger.stateKey} = ${trigger.equals}`;
    case "mini_game_completed":
      return `Mini ${trigger.miniGameId} done`;
  }
}

function describeCondition(condition: LogicCondition) {
  switch (condition.type) {
    case "always":
      return "Always";
    case "state_equals":
      return `${condition.stateKey} = ${condition.value}`;
    case "unlock_granted":
      return `Unlock ${condition.unlockDefinitionId}`;
    case "has_item":
      return `Has ${condition.itemId}`;
    case "flag_enabled":
      return `Flag ${condition.flagKey}`;
    case "child_scope_matches":
      return `Scope ${condition.scopeType}`;
  }
}

function describeAction(action: LogicAction) {
  switch (action.type) {
    case "set_state":
      return `Set ${action.stateKey}`;
    case "toggle_state":
      return `Toggle ${action.stateKey}`;
    case "reveal_object":
      return `Reveal ${action.targetId}`;
    case "hide_object":
      return `Hide ${action.targetId}`;
    case "move_object":
      return `Move ${action.targetId}`;
    case "open_world":
      return `Open ${action.targetWorldId}`;
    case "grant_item":
      return `Grant ${action.label}`;
    case "consume_item":
      return `Consume ${action.itemId}`;
    case "show_line":
      return "Show line";
    case "play_animation":
      return `Anim ${action.animationKey}`;
    case "play_audio":
      return `Audio ${action.cueKey}`;
    case "set_flag":
      return `Flag ${action.flagKey}`;
    case "launch_mini_game":
      return `Mini ${action.label}`;
  }
}

function describeComponent(component: PrefabComponent) {
  switch (component.type) {
    case "sprite":
      return `${component.asset.assetKey} • ${component.width}x${component.height}`;
    case "label":
      return component.text;
    case "interaction_hotspot":
      return component.label;
    case "state_toggle":
      return component.stateKey;
    case "navigation_link":
      return component.targetWorldId;
    case "game_world_item_gate":
      return component.requiredItemId;
    case "play_animation":
      return component.animationKey;
    case "rive_actor":
      return component.label ?? component.assetKey;
    case "movement_path":
      return `${component.points.length} points`;
    case "draggable":
      return `${component.axis} axis`;
    case "audio_cue":
      return component.label;
    case "visibility_rule":
      return `${component.mode} • ${component.conditions.length} rules`;
    case "unlock_binding":
      return component.unlockDefinitionId;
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

        {visibleObjects.map((worldObject) => {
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
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("editor-panel", className)}>
      <div className="editor-panel-head">
        <div>
          <div className="editor-panel-title">{title}</div>
          {subtitle ? (
            <p className="editor-panel-subtitle">{subtitle}</p>
          ) : null}
        </div>
        {actions ? <div className="editor-panel-actions">{actions}</div> : null}
      </div>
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
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <Field label={label}>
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
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  placeholder?: string;
}) {
  return (
    <Field label={label}>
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
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <Field label={label}>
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

function TagToggleGroup({
  label,
  options,
  values,
  onToggle,
}: {
  label: string;
  options: string[];
  values: string[];
  onToggle: (value: string) => void;
}) {
  const merged = [...new Set([...values, ...options])];

  return (
    <div className="editor-stack-tight">
      <div className="editor-label">{label}</div>
      <div className="editor-chip-grid">
        {merged.map((value) => (
          <button
            key={value}
            className="editor-tag"
            data-active={values.includes(value)}
            onClick={() => onToggle(value)}
            type="button"
          >
            {value}
          </button>
        ))}
      </div>
    </div>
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
          placeholder="Search worlds, prefabs, logic packs..."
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
  onZoomChange,
  pendingPrefabId,
  onPendingPrefabIdChange,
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
  onZoomChange: (value: number) => void;
  pendingPrefabId: string | null;
  onPendingPrefabIdChange: (value: string | null) => void;
  onMovePlacement: (placementId: string, x: number, y: number) => void;
  onMoveNavigation: (navigationId: string, x: number, y: number) => void;
  onCreatePlacement: (prefabId: string, x: number, y: number) => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [dragState, setDragState] = useState<null | {
    entity: "placement" | "navigation";
    id: string;
    startPointer: { x: number; y: number };
    startValue: { x: number; y: number };
    maxX: number;
    maxY: number;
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

  return (
    <div className="editor-scene-shell">
      <div className="editor-scene-toolbar">
        <div className="editor-pill-row">
          <span className="editor-pill">
            {world.width} x {world.height}
          </span>
          <span className="editor-pill">{world.placements.length} objects</span>
          <span className="editor-pill">{world.navigation.length} links</span>
        </div>
        <div className="editor-scene-actions">
          <label className="editor-zoom">
            <span>Zoom</span>
            <input
              type="range"
              min="0.45"
              max="1.2"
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

      <div className="editor-place-strip">
        <div className="editor-label">Place prefab</div>
        <div className="editor-chip-grid">
          {Array.from(prefabLookup.values()).map((prefab) => (
            <button
              key={prefab.id}
              className="editor-tag"
              data-active={pendingPrefabId === prefab.id}
              onClick={() =>
                onPendingPrefabIdChange(
                  pendingPrefabId === prefab.id ? null : prefab.id,
                )
              }
              type="button"
            >
              {prefab.name}
            </button>
          ))}
        </div>
        {pendingPrefabId ? (
          <div className="editor-scene-note">
            Click the stage to place a new {pendingPrefabId}.
          </div>
        ) : null}
      </div>

      <div className="editor-scene-viewport">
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
            }}
            onClick={(event) => {
              if (!stageRef.current) {
                return;
              }
              if (pendingPrefabId) {
                const prefab = prefabLookup.get(pendingPrefabId) ?? null;
                const point = getStagePoint(
                  stageRef.current,
                  event.clientX,
                  event.clientY,
                  world.width,
                  world.height,
                );
                const size = placementSize(
                  createWorldPlacement(prefab, []),
                  prefab,
                );
                onCreatePlacement(
                  pendingPrefabId,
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
                return;
              }
              onSelectKey("world:root");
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
  trigger: LogicTrigger;
  onChange: (trigger: LogicTrigger) => void;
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
        <TextField
          label="Target id"
          value={trigger.targetId}
          onChange={(value) => onChange({ ...trigger, targetId: value })}
        />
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
        <div className="editor-two-column">
          <TextField
            label="Target id"
            value={trigger.targetId}
            onChange={(value) => onChange({ ...trigger, targetId: value })}
          />
          <TextField
            label="Item id"
            value={trigger.itemId}
            onChange={(value) => onChange({ ...trigger, itemId: value })}
          />
        </div>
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

function LogicRuleEditor({
  rule,
  onChange,
  onDelete,
}: {
  rule: LogicRule;
  onChange: (rule: LogicRule) => void;
  onDelete: () => void;
}) {
  return (
    <div className="editor-stack">
      <div className="editor-inline-card-head">
        <div>
          <div className="editor-inline-card-title">Rule</div>
          <p className="editor-inline-card-copy">
            {describeTrigger(rule.trigger)}
          </p>
        </div>
        <Button tone="ghost" onClick={onDelete}>
          Delete
        </Button>
      </div>

      <TextField
        label="Rule id"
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
              These gate whether the rule can fire.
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
              These happen when the rule passes.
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
    </div>
  );
}

function PrefabComponentEditor({
  component,
  assetLookup,
  onUploadSpriteAsset,
  onChange,
  onDelete,
}: {
  component: PrefabComponent;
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
  const spritePreviewUrl =
    component.type === "sprite"
      ? resolveAssetPublicUrl(component.asset, assetLookup)
      : null;
  const spriteAssetEntry =
    component.type === "sprite"
      ? (assetLookup.get(component.asset.assetKey) ?? null)
      : null;

  return (
    <div className="editor-stack">
      <div className="editor-inline-card-head">
        <div>
          <div className="editor-inline-card-title">Component</div>
          <p className="editor-inline-card-copy">
            {describeComponent(component)}
          </p>
        </div>
        <Button tone="ghost" onClick={onDelete}>
          Remove
        </Button>
      </div>

      <SelectField
        label="Component type"
        value={component.type}
        onChange={(value) =>
          onChange(
            createPrefabComponent(
              value as (typeof prefabComponentTypeOptions)[number],
            ),
          )
        }
        options={prefabComponentTypeOptions.map((option) => ({
          value: option,
          label: formatTitle(option),
        }))}
      />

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
                  label="Public URL"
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
              {assetUploadError ? (
                <div className="editor-error-copy">{assetUploadError}</div>
              ) : null}
            </div>
          ) : null}
          <div className="editor-two-column">
            <NumberField
              label="Width"
              value={component.width}
              onChange={(value) => onChange({ ...component, width: value })}
              min={1}
            />
            <NumberField
              label="Height"
              value={component.height}
              onChange={(value) => onChange({ ...component, height: value })}
              min={1}
            />
          </div>
          <ColorField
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
          />
          <TextField
            label="Overlay text"
            value={component.text ?? ""}
            onChange={(value) =>
              onChange({ ...component, text: value || null })
            }
          />
        </div>
      ) : null}

      {component.type === "label" ? (
        <div className="editor-two-column">
          <TextField
            label="Text"
            value={component.text}
            onChange={(value) => onChange({ ...component, text: value })}
          />
          <SelectField
            label="Tone"
            value={component.tone}
            onChange={(value) =>
              onChange({
                ...component,
                tone: value as "soft" | "highlight" | "warning",
              })
            }
            options={[
              { value: "soft", label: "Soft" },
              { value: "highlight", label: "Highlight" },
              { value: "warning", label: "Warning" },
            ]}
          />
        </div>
      ) : null}

      {component.type === "interaction_hotspot" ? (
        <TextField
          label="Prompt label"
          value={component.label}
          onChange={(value) => onChange({ ...component, label: value })}
        />
      ) : null}

      {component.type === "state_toggle" ? (
        <div className="editor-two-column">
          <TextField
            label="State key"
            value={component.stateKey}
            onChange={(value) => onChange({ ...component, stateKey: value })}
          />
          <TextField
            label="On value"
            value={component.onValue}
            onChange={(value) => onChange({ ...component, onValue: value })}
          />
          <TextField
            label="Off value"
            value={component.offValue}
            onChange={(value) => onChange({ ...component, offValue: value })}
          />
        </div>
      ) : null}

      {component.type === "navigation_link" ? (
        <div className="editor-two-column">
          <TextField
            label="Target world"
            value={component.targetWorldId}
            onChange={(value) =>
              onChange({ ...component, targetWorldId: value })
            }
          />
          <TextField
            label="Button label"
            value={component.label}
            onChange={(value) => onChange({ ...component, label: value })}
          />
        </div>
      ) : null}

      {component.type === "game_world_item_gate" ? (
        <div className="editor-stack-tight">
          <TextField
            label="Required item id"
            value={component.requiredItemId}
            onChange={(value) =>
              onChange({ ...component, requiredItemId: value })
            }
          />
          <TextAreaField
            label="Locked line"
            value={component.lockedLine}
            onChange={(value) => onChange({ ...component, lockedLine: value })}
            rows={2}
          />
          <TextAreaField
            label="Success line"
            value={component.successLine ?? ""}
            onChange={(value) =>
              onChange({ ...component, successLine: value || null })
            }
            rows={2}
          />
        </div>
      ) : null}

      {component.type === "play_animation" ? (
        <TextField
          label="Animation key"
          value={component.animationKey}
          onChange={(value) => onChange({ ...component, animationKey: value })}
        />
      ) : null}

      {component.type === "rive_actor" ? (
        <div className="editor-stack-tight">
          <div className="editor-two-column">
            <TextField
              label="Asset key"
              value={component.assetKey}
              onChange={(value) => onChange({ ...component, assetKey: value })}
            />
            <TextField
              label="Label"
              value={component.label ?? ""}
              onChange={(value) =>
                onChange({ ...component, label: value || null })
              }
            />
          </div>
          <div className="editor-two-column">
            <TextField
              label="Artboard"
              value={component.artboard ?? ""}
              onChange={(value) =>
                onChange({ ...component, artboard: value || null })
              }
            />
            <TextField
              label="State machine"
              value={component.stateMachine ?? ""}
              onChange={(value) =>
                onChange({ ...component, stateMachine: value || null })
              }
            />
            <TextField
              label="Animation"
              value={component.animation ?? ""}
              onChange={(value) =>
                onChange({ ...component, animation: value || null })
              }
            />
          </div>
          <ColorField
            label="Fallback color"
            value={component.fallbackColor ?? "#9EE3D5"}
            onChange={(value) =>
              onChange({ ...component, fallbackColor: value })
            }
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
                <TextField
                  label="Label"
                  value={point.label ?? ""}
                  onChange={(value) =>
                    onChange({
                      ...component,
                      points: component.points.map((item, pointIndex) =>
                        pointIndex === index
                          ? { ...item, label: value || null }
                          : item,
                      ),
                    })
                  }
                />
              </div>
              <div className="editor-two-column">
                <NumberField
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
                />
                <NumberField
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
                />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {component.type === "draggable" ? (
        <div className="editor-stack-tight">
          <SelectField
            label="Axis"
            value={component.axis}
            onChange={(value) =>
              onChange({ ...component, axis: value as "both" | "x" | "y" })
            }
            options={[
              { value: "both", label: "Both" },
              { value: "x", label: "X only" },
              { value: "y", label: "Y only" },
            ]}
          />
          <ToggleField
            label="Snap to path"
            value={component.snapToPath}
            onChange={(value) => onChange({ ...component, snapToPath: value })}
          />
          <TextField
            label="Path object id"
            value={component.pathObjectId ?? ""}
            onChange={(value) =>
              onChange({ ...component, pathObjectId: value || null })
            }
          />
        </div>
      ) : null}

      {component.type === "audio_cue" ? (
        <div className="editor-two-column">
          <TextField
            label="Cue key"
            value={component.cueKey}
            onChange={(value) => onChange({ ...component, cueKey: value })}
          />
          <TextField
            label="Label"
            value={component.label}
            onChange={(value) => onChange({ ...component, label: value })}
          />
        </div>
      ) : null}

      {component.type === "visibility_rule" ? (
        <div className="editor-stack-tight">
          <SelectField
            label="Mode"
            value={component.mode}
            onChange={(value) =>
              onChange({
                ...component,
                mode: value as "show_when" | "hide_when",
              })
            }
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
          <TextField
            label="Unlock id"
            value={component.unlockDefinitionId}
            onChange={(value) =>
              onChange({ ...component, unlockDefinitionId: value })
            }
          />
          <ToggleField
            label="Hide until unlocked"
            value={component.hiddenUntilUnlocked}
            onChange={(value) =>
              onChange({ ...component, hiddenUntilUnlocked: value })
            }
          />
        </div>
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

function PrefabPreview({
  prefab,
  assetLookup,
}: {
  prefab: PrefabDefinition;
  assetLookup: Map<string, AssetManifestEntry>;
}) {
  const surfaceStyle = prefabSurfaceStyle(prefab, assetLookup);
  const spritePreviewUrl = resolveAssetPublicUrl(
    getPrefabSpriteAsset(prefab),
    assetLookup,
  );

  return (
    <div className="editor-prefab-preview">
      <div
        className="editor-prefab-preview-stage"
        style={{
          background: `linear-gradient(180deg, ${prefabColor(prefab, assetLookup)}22, rgba(18, 27, 38, 0.04))`,
        }}
      >
        <div
          className="editor-prefab-preview-object"
          style={{
            width: `${Math.min(prefab.defaultWidth, 220)}px`,
            height: `${Math.min(prefab.defaultHeight, 220)}px`,
            ...surfaceStyle,
          }}
        >
          {spritePreviewUrl ? (
            <div className="editor-prefab-preview-gloss" />
          ) : null}
          <strong>{prefab.name}</strong>
          <small>{prefab.id}</small>
        </div>
      </div>
      <div className="editor-chip-grid">
        {prefab.components.map((component, index) => (
          <span key={`${component.type}-${index}`} className="editor-pill">
            {component.type}
          </span>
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
      if (selection.startsWith("world:rule:")) {
        return world.logicRules.some(
          (rule) => rule.id === selection.replace("world:rule:", ""),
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
    case "logicPack": {
      const logicPack = document as EditorDocumentByKind["logicPack"];
      return (
        selection === "logic:root" ||
        logicPack.rules.some((rule) => `logic:rule:${rule.id}` === selection)
      );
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

function getDefaultSelection(
  kind: EditorFileKind,
  document: EditorDocument,
): SelectionKey {
  switch (kind) {
    case "world": {
      const world = document as WorldDefinition;
      return world.placements[0]
        ? `world:placement:${world.placements[0].id}`
        : "world:root";
    }
    case "map": {
      return "map:root";
    }
    case "prefab": {
      const prefab = document as PrefabDefinition;
      return prefab.components[0] ? "prefab:component:0" : "prefab:root";
    }
    case "logicPack": {
      const logicPack = document as EditorDocumentByKind["logicPack"];
      return logicPack.rules[0]
        ? `logic:rule:${logicPack.rules[0].id}`
        : "logic:root";
    }
    case "scriptPack": {
      const scriptPack = document as ScriptPackDefinition;
      const firstOccasion = Object.keys(scriptPack.blocksByOccasion)[0];
      if (!firstOccasion) {
        return "script:root";
      }
      return `script:occasion:${firstOccasion}`;
    }
    default:
      return "world:root";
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
): LogicTrigger {
  switch (type) {
    case "tap":
      return { type, targetId: "target_object" };
    case "enter_world":
      return { type };
    case "unlock_granted":
      return { type, unlockDefinitionId: "unlock_id" };
    case "item_used":
      return { type, targetId: "target_object", itemId: "item_id" };
    case "state_changed":
      return { type, stateKey: "state_key", equals: "value" };
    case "mini_game_completed":
      return { type, miniGameId: "mini_game" };
    default:
      return { type: "enter_world" };
  }
}

export function EditorShell() {
  const [files, setFiles] = useState<EditorFileEntry[]>([]);
  const [compiled, setCompiled] = useState<CompiledContentBundle>({
    compiledAt: null,
    maps: [],
    prefabs: [],
    logicPacks: [],
    worlds: [],
    scriptPacks: [],
  });
  const [assets, setAssets] = useState<AssetManifestEntry[]>([]);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [currentFile, setCurrentFile] = useState<EditorFilePayload | null>(
    null,
  );
  const [draftDocument, setDraftDocument] = useState<EditorDocument | null>(
    null,
  );
  const [draftSource, setDraftSource] = useState("");
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [, setStatus] = useState("Loading authoring workspace...");
  const [error, setError] = useState<string | null>(null);
  const [fileModalOpen, setFileModalOpen] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [selectedKey, setSelectedKey] = useState<SelectionKey>("world:root");
  const [sceneZoom, setSceneZoom] = useState(0.72);
  const [mapZoom, setMapZoom] = useState(1);
  const [pendingPrefabId, setPendingPrefabId] = useState<string | null>(null);
  const [previewUnlockDraft, setPreviewUnlockDraft] = useState("");
  const [previewResetSeed, setPreviewResetSeed] = useState(0);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    void (async () => {
      try {
        const payload = await fetchJson<ContentIndexResponse>("/api/content");
        setFiles(payload.files);
        setCompiled(payload.compiled);
        setAssets(payload.assets);
        setSelectedPath(payload.files[0]?.relativePath ?? null);
        setStatus("Editor dock is online.");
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
    if (!selectedPath) {
      return;
    }

    void (async () => {
      try {
        const payload = await fetchJson<EditorFilePayload>(
          `/api/content?path=${encodeURIComponent(selectedPath)}`,
        );
        setCurrentFile(payload);
        setDraftSource(payload.source);
        try {
          const parsed = parseEditorDocument(payload.file.kind, payload.source);
          setDraftDocument(parsed);
          setSelectedKey(getDefaultSelection(payload.file.kind, parsed));
          setPendingPrefabId(null);
          setSourceError(null);
          setStatus(`Opened ${payload.file.label}.`);
        } catch (parseError) {
          setDraftDocument(null);
          setSelectedKey("world:root");
          setSourceError(
            parseError instanceof Error
              ? parseError.message
              : "Could not parse file.",
          );
          setStatus(`Opened ${payload.file.label} with source errors.`);
        }
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not open the file.",
        );
      }
    })();
  }, [selectedPath]);

  const currentKind = currentFile?.file.kind;
  const deferredSource = useDeferredValue(draftSource);
  const dirty = currentFile ? draftSource !== currentFile.source : false;
  const previewUnlockedIds = useMemo(
    () => parseCommaList(previewUnlockDraft),
    [previewUnlockDraft],
  );

  const worldDocument =
    currentKind === "world" ? (draftDocument as WorldDefinition | null) : null;
  const mapDocument =
    currentKind === "map" ? (draftDocument as MapDefinition | null) : null;
  const prefabDocument =
    currentKind === "prefab"
      ? (draftDocument as PrefabDefinition | null)
      : null;
  const logicDocument =
    currentKind === "logicPack"
      ? (draftDocument as EditorDocumentByKind["logicPack"] | null)
      : null;
  const scriptDocument =
    currentKind === "scriptPack"
      ? (draftDocument as ScriptPackDefinition | null)
      : null;

  const assetLookup = useMemo(
    () => new Map(assets.map((asset) => [asset.assetKey, asset])),
    [assets],
  );
  const prefabLookup = useMemo(
    () => new Map(compiled.prefabs.map((prefab) => [prefab.id, prefab])),
    [compiled.prefabs],
  );
  const compiledWorld = worldDocument
    ? (compiled.worlds.find((item) => item.id === worldDocument.id) ?? null)
    : null;
  const previewKeyValue = `${compiledWorld?.id ?? "none"}:${previewUnlockDraft}:${previewResetSeed}`;
  const debugSourcePreview = useMemo(() => {
    try {
      return JSON.stringify(parse(deferredSource), null, 2);
    } catch {
      return null;
    }
  }, [deferredSource]);
  const availableRuleIds = useMemo(
    () =>
      [
        ...new Set([
          ...compiled.logicPacks.flatMap((pack) =>
            pack.rules.map((rule) => rule.id),
          ),
          ...(worldDocument?.logicRules.map((rule) => rule.id) ?? []),
        ]),
      ].sort(),
    [compiled.logicPacks, worldDocument],
  );
  const worldOptions = useMemo(
    () =>
      compiled.worlds.map((world) => ({ value: world.id, label: world.name })),
    [compiled.worlds],
  );

  useEffect(() => {
    if (!currentKind || !draftDocument) {
      return;
    }
    if (!selectionExists(currentKind, draftDocument, selectedKey)) {
      setSelectedKey(getDefaultSelection(currentKind, draftDocument));
    }
  }, [currentKind, draftDocument, selectedKey]);

  useEffect(() => {
    if (currentKind !== "map" || !mapDocument) {
      return;
    }
    const normalizedMap = syncMapNodesToWorlds(mapDocument, compiled.worlds);
    if (
      serializeEditorDocument("map", normalizedMap) ===
      serializeEditorDocument("map", mapDocument)
    ) {
      return;
    }
    commitDocument("map", normalizedMap, "Synced map worlds.");
  }, [currentKind, currentFile?.file.relativePath, compiled.compiledAt]);

  function commitDocument<K extends EditorFileKind>(
    kind: K,
    nextDocument: EditorDocumentByKind[K],
    nextStatus?: string,
  ) {
    setDraftDocument(nextDocument);
    setDraftSource(serializeEditorDocument(kind, nextDocument));
    setSourceError(null);
    if (nextStatus) {
      setStatus(nextStatus);
    }
  }

  function updateWorld(
    updater: (world: WorldDefinition) => WorldDefinition,
    nextStatus?: string,
  ) {
    if (!worldDocument) {
      return;
    }
    commitDocument("world", updater(worldDocument), nextStatus);
  }

  function updateMap(
    updater: (map: MapDefinition) => MapDefinition,
    nextStatus?: string,
  ) {
    if (!mapDocument) {
      return;
    }
    commitDocument("map", updater(mapDocument), nextStatus);
  }

  function updatePrefab(
    updater: (prefab: PrefabDefinition) => PrefabDefinition,
    nextStatus?: string,
  ) {
    if (!prefabDocument) {
      return;
    }
    commitDocument("prefab", updater(prefabDocument), nextStatus);
  }

  function updateLogicPack(
    updater: (
      logicPack: EditorDocumentByKind["logicPack"],
    ) => EditorDocumentByKind["logicPack"],
    nextStatus?: string,
  ) {
    if (!logicDocument) {
      return;
    }
    commitDocument("logicPack", updater(logicDocument), nextStatus);
  }

  function updateScriptPack(
    updater: (scriptPack: ScriptPackDefinition) => ScriptPackDefinition,
    nextStatus?: string,
  ) {
    if (!scriptDocument) {
      return;
    }
    commitDocument("scriptPack", updater(scriptDocument), nextStatus);
  }

  function toggleRuleId(
    value: string,
    currentValues: string[],
    onChange: (values: string[]) => void,
  ) {
    onChange(
      currentValues.includes(value)
        ? currentValues.filter((item) => item !== value)
        : [...currentValues, value],
    );
  }

  function applySourceChange(nextSource: string) {
    setDraftSource(nextSource);
    if (!currentKind) {
      return;
    }
    try {
      const parsed = parseEditorDocument(currentKind, nextSource);
      setDraftDocument(parsed);
      setSourceError(null);
    } catch (parseError) {
      setSourceError(
        parseError instanceof Error
          ? parseError.message
          : "Could not parse source.",
      );
    }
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

  async function saveFile() {
    if (!currentFile || !currentKind) {
      return false;
    }
    setError(null);
    if (sourceError) {
      setError(sourceError);
      return false;
    }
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
    startTransition(() => {
      setCurrentFile(payload);
      setDraftSource(payload.source);
      try {
        const parsed = parseEditorDocument(payload.file.kind, payload.source);
        setDraftDocument(parsed);
        setSourceError(null);
      } catch (parseError) {
        setSourceError(
          parseError instanceof Error
            ? parseError.message
            : "Could not parse file.",
        );
      }
      setStatus(`Saved ${payload.file.label}.`);
    });
    return true;
  }

  async function compileContent() {
    setError(null);
    if (dirty) {
      const saved = await saveFile();
      if (!saved) {
        return;
      }
    }
    const payload = await fetchJson<{ compiled: CompiledContentBundle }>(
      "/api/compile",
      {
        method: "POST",
      },
    );
    startTransition(() => {
      setCompiled(payload.compiled);
      setPreviewResetSeed((current) => current + 1);
      setStatus("Compiled authoring graph.");
    });
  }

  function attemptSelectFile(nextPath: string) {
    if (nextPath === selectedPath) {
      window.requestAnimationFrame(() => setFileModalOpen(false));
      return;
    }
    if (dirty && !window.confirm("Discard unsaved changes and switch files?")) {
      return;
    }
    setSelectedPath(nextPath);
    window.requestAnimationFrame(() => setFileModalOpen(false));
  }

  const hierarchyPanel = (() => {
    if (!currentKind || !draftDocument) {
      return (
        <Panel
          title="Hierarchy"
          subtitle="Load a file to inspect its structure."
        >
          <EmptyState
            title="Nothing loaded"
            body="Pick a file to begin editing."
          />
        </Panel>
      );
    }

    if (worldDocument) {
      return (
        <Panel
          title="Hierarchy"
          subtitle="Scene objects and links."
          actions={
            <div className="editor-pill-row">
              <Badge tone="sand">
                {worldDocument.placements.length} objects
              </Badge>
              <Badge tone="sky">{worldDocument.navigation.length} links</Badge>
            </div>
          }
        >
          <div className="editor-list-block">
            <button
              className="editor-hierarchy-button"
              data-active={selectedKey === "world:root"}
              onClick={() => setSelectedKey("world:root")}
              type="button"
            >
              <strong>{worldDocument.name}</strong>
              <small>World settings</small>
            </button>
            <div className="editor-hierarchy-group">
              <div className="editor-group-head">
                <span>Objects</span>
                <Button
                  tone="ghost"
                  onClick={() =>
                    setPendingPrefabId(
                      (current) => current ?? compiled.prefabs[0]?.id ?? null,
                    )
                  }
                >
                  Place
                </Button>
              </div>
              {worldDocument.placements.map((placement) => (
                <button
                  key={placement.id}
                  className="editor-hierarchy-button"
                  data-active={
                    selectedKey === `world:placement:${placement.id}`
                  }
                  onClick={() =>
                    setSelectedKey(`world:placement:${placement.id}`)
                  }
                  type="button"
                >
                  <strong>{placement.overrides.label ?? placement.id}</strong>
                  <small>{placement.prefabId}</small>
                </button>
              ))}
            </div>
            <div className="editor-hierarchy-group">
              <div className="editor-group-head">
                <span>Navigation</span>
                <Button
                  tone="ghost"
                  onClick={() => {
                    const targetWorldId =
                      compiled.worlds.find(
                        (world) => world.id !== worldDocument.id,
                      )?.id ?? null;
                    const nextItem = createWorldNavigation(
                      worldDocument.navigation.map((item) => item.id),
                      targetWorldId,
                    );
                    updateWorld(
                      (world) => ({
                        ...world,
                        navigation: [...world.navigation, nextItem],
                      }),
                      "Added navigation link.",
                    );
                    setSelectedKey(`world:navigation:${nextItem.id}`);
                  }}
                >
                  Add
                </Button>
              </div>
              {worldDocument.navigation.map((item) => (
                <button
                  key={item.id}
                  className="editor-hierarchy-button"
                  data-active={selectedKey === `world:navigation:${item.id}`}
                  onClick={() => setSelectedKey(`world:navigation:${item.id}`)}
                  type="button"
                >
                  <strong>{item.label}</strong>
                  <small>{item.targetWorldId}</small>
                </button>
              ))}
            </div>
            <div className="editor-hierarchy-group">
              <div className="editor-group-head">
                <span>Inline rules</span>
                <Button
                  tone="ghost"
                  onClick={() => {
                    const nextRule = createLogicRule(
                      worldDocument.logicRules.map((rule) => rule.id),
                    );
                    updateWorld(
                      (world) => ({
                        ...world,
                        logicRules: [...world.logicRules, nextRule],
                      }),
                      "Added inline world rule.",
                    );
                    setSelectedKey(`world:rule:${nextRule.id}`);
                  }}
                >
                  Add
                </Button>
              </div>
              {worldDocument.logicRules.map((rule) => (
                <button
                  key={rule.id}
                  className="editor-hierarchy-button"
                  data-active={selectedKey === `world:rule:${rule.id}`}
                  onClick={() => setSelectedKey(`world:rule:${rule.id}`)}
                  type="button"
                >
                  <strong>{rule.id}</strong>
                  <small>{describeTrigger(rule.trigger)}</small>
                </button>
              ))}
            </div>
          </div>
        </Panel>
      );
    }

    if (mapDocument) {
      return (
        <section className="editor-panel">
          <div className="editor-panel-body">
            <div className="editor-list-block">
              <button
                className="editor-hierarchy-button"
                data-active={selectedKey === "map:root"}
                onClick={() => setSelectedKey("map:root")}
                type="button"
              >
                <strong>{mapDocument.name}</strong>
                <small>Map settings</small>
              </button>
              <div className="editor-hierarchy-group">
                <div className="editor-group-head">
                  <span>Nodes</span>
                </div>
                {mapDocument.nodes.map((node) => (
                  <button
                    key={node.id}
                    className="editor-hierarchy-button"
                    data-active={selectedKey === `map:node:${node.id}`}
                    onClick={() => setSelectedKey(`map:node:${node.id}`)}
                    type="button"
                  >
                    <strong>{node.label}</strong>
                    <small>{node.worldId}</small>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      );
    }

    if (prefabDocument) {
      return (
        <Panel
          title="Hierarchy"
          subtitle="Prefab shell, components, and config fields."
        >
          <div className="editor-list-block">
            <button
              className="editor-hierarchy-button"
              data-active={selectedKey === "prefab:root"}
              onClick={() => setSelectedKey("prefab:root")}
              type="button"
            >
              <strong>{prefabDocument.name}</strong>
              <small>Prefab settings</small>
            </button>
            <div className="editor-hierarchy-group">
              <div className="editor-group-head">
                <span>Components</span>
                <Button
                  tone="ghost"
                  onClick={() => {
                    updatePrefab(
                      (prefab) => ({
                        ...prefab,
                        components: [
                          ...prefab.components,
                          createPrefabComponent("sprite"),
                        ],
                      }),
                      "Added prefab component.",
                    );
                    setSelectedKey(
                      `prefab:component:${prefabDocument.components.length}`,
                    );
                  }}
                >
                  Add
                </Button>
              </div>
              {prefabDocument.components.map((component, index) => (
                <button
                  key={`${component.type}-${index}`}
                  className="editor-hierarchy-button"
                  data-active={selectedKey === `prefab:component:${index}`}
                  onClick={() => setSelectedKey(`prefab:component:${index}`)}
                  type="button"
                >
                  <strong>{formatTitle(component.type)}</strong>
                  <small>{describeComponent(component)}</small>
                </button>
              ))}
            </div>
            <div className="editor-hierarchy-group">
              <div className="editor-group-head">
                <span>Config fields</span>
                <Button
                  tone="ghost"
                  onClick={() => {
                    const nextParameter = createParameterDefinition(
                      prefabDocument.parameters.map(
                        (parameter) => parameter.key,
                      ),
                    );
                    updatePrefab(
                      (prefab) => ({
                        ...prefab,
                        parameters: [...prefab.parameters, nextParameter],
                      }),
                      "Added config field.",
                    );
                    setSelectedKey(
                      `prefab:parameter:${prefabDocument.parameters.length}`,
                    );
                  }}
                >
                  Add
                </Button>
              </div>
              {prefabDocument.parameters.map((parameter, index) => (
                <button
                  key={parameter.key}
                  className="editor-hierarchy-button"
                  data-active={selectedKey === `prefab:parameter:${index}`}
                  onClick={() => setSelectedKey(`prefab:parameter:${index}`)}
                  type="button"
                >
                  <strong>{parameter.label}</strong>
                  <small>{parameter.key}</small>
                </button>
              ))}
            </div>
          </div>
        </Panel>
      );
    }

    if (logicDocument) {
      return (
        <Panel title="Hierarchy" subtitle="Logic rules in this pack.">
          <div className="editor-list-block">
            <button
              className="editor-hierarchy-button"
              data-active={selectedKey === "logic:root"}
              onClick={() => setSelectedKey("logic:root")}
              type="button"
            >
              <strong>{logicDocument.name}</strong>
              <small>Pack settings</small>
            </button>
            <div className="editor-hierarchy-group">
              <div className="editor-group-head">
                <span>Rules</span>
                <Button
                  tone="ghost"
                  onClick={() => {
                    const nextRule = createLogicRule(
                      logicDocument.rules.map((rule) => rule.id),
                    );
                    updateLogicPack(
                      (logicPack) => ({
                        ...logicPack,
                        rules: [...logicPack.rules, nextRule],
                      }),
                      "Added logic rule.",
                    );
                    setSelectedKey(`logic:rule:${nextRule.id}`);
                  }}
                >
                  Add
                </Button>
              </div>
              {logicDocument.rules.map((rule) => (
                <button
                  key={rule.id}
                  className="editor-hierarchy-button"
                  data-active={selectedKey === `logic:rule:${rule.id}`}
                  onClick={() => setSelectedKey(`logic:rule:${rule.id}`)}
                  type="button"
                >
                  <strong>{rule.id}</strong>
                  <small>{describeTrigger(rule.trigger)}</small>
                </button>
              ))}
            </div>
          </div>
        </Panel>
      );
    }

    if (scriptDocument) {
      const occasions = Object.entries(scriptDocument.blocksByOccasion);
      return (
        <Panel
          title="Hierarchy"
          subtitle="Treat each occasion like its own script file."
        >
          <div className="editor-list-block">
            <button
              className="editor-hierarchy-button"
              data-active={selectedKey === "script:root"}
              onClick={() => setSelectedKey("script:root")}
              type="button"
            >
              <strong>{scriptDocument.characterId}</strong>
              <small>Script pack settings</small>
            </button>
            <div className="editor-hierarchy-group">
              <div className="editor-group-head">
                <span>Occasion files</span>
                <Button
                  tone="ghost"
                  onClick={() => {
                    const nextOccasion = makeUniqueId(
                      "occasion",
                      Object.keys(scriptDocument.blocksByOccasion),
                    );
                    updateScriptPack(
                      (scriptPack) => ({
                        ...scriptPack,
                        blocksByOccasion: {
                          ...scriptPack.blocksByOccasion,
                          [nextOccasion]: [],
                        },
                      }),
                      "Added occasion.",
                    );
                    setSelectedKey(`script:occasion:${nextOccasion}`);
                  }}
                >
                  Add
                </Button>
              </div>
              {occasions.map(([occasion, blocks]) => (
                <button
                  key={occasion}
                  className="editor-hierarchy-button"
                  data-active={selectedKey === `script:occasion:${occasion}`}
                  onClick={() => setSelectedKey(`script:occasion:${occasion}`)}
                  type="button"
                >
                  <strong>{occasion}</strong>
                  <small>{blocks.length} beats</small>
                </button>
              ))}
            </div>
          </div>
        </Panel>
      );
    }

    return null;
  })();

  const showHierarchyPanel = currentKind !== "map";

  const workspacePanel = (() => {
    if (!currentKind || !draftDocument) {
      return (
        <Panel title="Workspace" subtitle="Pick a file to begin.">
          <EmptyState
            title="No document"
            body="Use the Files button to open a map, world, prefab, logic pack, or script pack."
          />
        </Panel>
      );
    }

    if (worldDocument) {
      return (
        <>
          <Panel title="Scene" subtitle="Drag objects directly on the stage.">
            <WorldSceneEditor
              world={worldDocument}
              prefabLookup={prefabLookup}
              assetLookup={assetLookup}
              selectedKey={selectedKey}
              onSelectKey={setSelectedKey}
              zoom={sceneZoom}
              onZoomChange={setSceneZoom}
              pendingPrefabId={pendingPrefabId}
              onPendingPrefabIdChange={setPendingPrefabId}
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
                updateWorld(
                  (world) => ({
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
                  }),
                  `Placed ${prefab?.name ?? prefabId}.`,
                );
                setSelectedKey(`world:placement:${nextPlacement.id}`);
              }}
            />
          </Panel>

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
                      onClick={() =>
                        setPreviewResetSeed((current) => current + 1)
                      }
                    >
                      Reset preview
                    </Button>
                    <Button
                      tone="ghost"
                      onClick={() => void compileContent()}
                      disabled={isPending}
                    >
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
        </>
      );
    }

    if (mapDocument) {
      return (
        <Panel
          title="Map canvas"
          subtitle="Drag nodes to lay out the world graph."
        >
          <MapSceneEditor
            map={mapDocument}
            selectedKey={selectedKey}
            onSelectKey={setSelectedKey}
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
        </Panel>
      );
    }

    if (prefabDocument) {
      return (
        <>
          <Panel
            title="Prefab preview"
            subtitle={`${prefabDocument.components.length} components wired into this object shell.`}
          >
            <PrefabPreview prefab={prefabDocument} assetLookup={assetLookup} />
          </Panel>
          <Panel
            title="Component board"
            subtitle="Structured pieces instead of raw JSON."
          >
            <div className="editor-summary-grid">
              <SummaryTile
                label="Default size"
                value={`${prefabDocument.defaultWidth} x ${prefabDocument.defaultHeight}`}
              />
              <SummaryTile
                label="Components"
                value={String(prefabDocument.components.length)}
              />
              <SummaryTile
                label="Config fields"
                value={String(prefabDocument.parameters.length)}
              />
              <SummaryTile
                label="Linked rules"
                value={String(prefabDocument.logicRuleIds.length)}
              />
            </div>
          </Panel>
        </>
      );
    }

    if (logicDocument) {
      return (
        <Panel
          title="Logic graph"
          subtitle="Rules, triggers, conditions, and actions all stay structured."
        >
          <div className="editor-board-grid">
            {logicDocument.rules.map((rule) => (
              <article key={rule.id} className="editor-board-card">
                <header>
                  <strong>{rule.id}</strong>
                  <span>{describeTrigger(rule.trigger)}</span>
                </header>
                <div className="editor-chip-grid">
                  {rule.conditions.map((condition, index) => (
                    <span
                      key={`${condition.type}-${index}`}
                      className="editor-pill"
                    >
                      {describeCondition(condition)}
                    </span>
                  ))}
                </div>
                <div className="editor-chip-grid">
                  {rule.actions.map((action, index) => (
                    <span
                      key={`${action.type}-${index}`}
                      className="editor-tag"
                    >
                      {describeAction(action)}
                    </span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </Panel>
      );
    }

    if (scriptDocument) {
      if (selectedKey === "script:root") {
        return (
          <Panel
            title="Script files"
            subtitle="Open one occasion file at a time and keep each block in reading order."
          >
            <div className="editor-stack">
              <div className="editor-section-head">
                <div className="editor-inline-card-copy">
                  Each occasion acts like its own script file. Open one to edit
                  the beats in order.
                </div>
                <Button
                  tone="ghost"
                  onClick={() => {
                    const nextOccasion = makeUniqueId(
                      "occasion",
                      Object.keys(scriptDocument.blocksByOccasion),
                    );
                    updateScriptPack(
                      (scriptPack) => ({
                        ...scriptPack,
                        blocksByOccasion: {
                          ...scriptPack.blocksByOccasion,
                          [nextOccasion]: [],
                        },
                      }),
                      "Added occasion.",
                    );
                    setSelectedKey(`script:occasion:${nextOccasion}`);
                  }}
                >
                  Add occasion
                </Button>
              </div>
              <div className="editor-board-grid">
                {Object.entries(scriptDocument.blocksByOccasion).map(
                  ([occasion, blocks]) => (
                    <article key={occasion} className="editor-board-card">
                      <header>
                        <strong>{occasion}</strong>
                        <span>{blocks.length} beats</span>
                      </header>
                      <div className="editor-inline-actions">
                        <Button
                          tone="ghost"
                          onClick={() =>
                            setSelectedKey(`script:occasion:${occasion}`)
                          }
                        >
                          Open occasion
                        </Button>
                      </div>
                    </article>
                  ),
                )}
              </div>
            </div>
          </Panel>
        );
      }

      const selectedOccasion = selectedKey.startsWith("script:occasion:")
        ? selectedKey.replace("script:occasion:", "")
        : (Object.keys(scriptDocument.blocksByOccasion)[0] ?? null);

      if (
        !selectedOccasion ||
        !scriptDocument.blocksByOccasion[selectedOccasion]
      ) {
        return (
          <Panel
            title="Occasion file"
            subtitle="Create an occasion to start authoring lines."
          >
            <EmptyState
              title="No occasion yet"
              body="Add an occasion file from the hierarchy, then author its beats here."
            />
          </Panel>
        );
      }

      const blocks = scriptDocument.blocksByOccasion[selectedOccasion]!;

      return (
        <Panel
          title={`${selectedOccasion} file`}
          subtitle="Each block is one beat or sentence in reading order."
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
                    }, "Deleted occasion.");
                    setSelectedKey("script:root");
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
                      setSelectedKey(`script:occasion:${nextOccasionKey}`);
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
                      updateScriptPack(
                        (scriptPack) => ({
                          ...scriptPack,
                          blocksByOccasion: {
                            ...scriptPack.blocksByOccasion,
                            [selectedOccasion]: [
                              ...(scriptPack.blocksByOccasion[
                                selectedOccasion
                              ] ?? []),
                              nextBlock,
                            ],
                          },
                        }),
                        `Added ${SCRIPT_BLOCK_TYPE_META[blockType].label.toLowerCase()} block.`,
                      );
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
                      <div className="editor-panel-kicker">
                        Beat {index + 1}
                      </div>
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
                              ...(scriptPack.blocksByOccasion[
                                selectedOccasion
                              ] ?? []),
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
                              ...(scriptPack.blocksByOccasion[
                                selectedOccasion
                              ] ?? []),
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
                    onDelete={() => {
                      updateScriptPack(
                        (scriptPack) => ({
                          ...scriptPack,
                          blocksByOccasion: {
                            ...scriptPack.blocksByOccasion,
                            [selectedOccasion]: scriptPack.blocksByOccasion[
                              selectedOccasion
                            ]!.filter((_, itemIndex) => itemIndex !== index),
                          },
                        }),
                        "Deleted beat.",
                      );
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        </Panel>
      );
    }

    return null;
  })();

  const inspectorPanel = (() => {
    if (!currentKind || !draftDocument) {
      return (
        <Panel title="Inspector" subtitle="Details for the current selection.">
          <EmptyState
            title="No selection"
            body="Open a file and choose an item from the hierarchy."
          />
        </Panel>
      );
    }

    if (worldDocument) {
      if (selectedKey === "world:root") {
        return (
          <Panel title="Inspector" subtitle="World settings">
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
              <TagToggleGroup
                label="Linked logic rules"
                options={availableRuleIds}
                values={worldDocument.logicRuleIds}
                onToggle={(value) =>
                  toggleRuleId(
                    value,
                    worldDocument.logicRuleIds,
                    (logicRuleIds) =>
                      updateWorld((world) => ({ ...world, logicRuleIds })),
                  )
                }
              />
            </div>
          </Panel>
        );
      }

      if (selectedKey.startsWith("world:placement:")) {
        const placementId = selectedKey.replace("world:placement:", "");
        const placement =
          worldDocument.placements.find((item) => item.id === placementId) ??
          null;
        if (!placement) {
          return null;
        }
        const prefab = prefabLookup.get(placement.prefabId) ?? null;
        const parameters = prefab?.parameters ?? [];
        return (
          <Panel title="Inspector" subtitle={`Placement • ${placement.id}`}>
            <div className="editor-stack">
              <div className="editor-inline-actions">
                <Button
                  tone="ghost"
                  onClick={() => {
                    const duplicateId = makeUniqueId(
                      placement.id,
                      worldDocument.placements.map((item) => item.id),
                    );
                    updateWorld(
                      (world) => ({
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
                      }),
                      "Duplicated object.",
                    );
                    setSelectedKey(`world:placement:${duplicateId}`);
                  }}
                >
                  Duplicate
                </Button>
                <Button
                  tone="ghost"
                  onClick={() => {
                    updateWorld(
                      (world) => ({
                        ...world,
                        placements: world.placements.filter(
                          (item) => item.id !== placement.id,
                        ),
                      }),
                      "Deleted object.",
                    );
                    setSelectedKey("world:root");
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
                        item.id === placement.id
                          ? { ...item, id: value }
                          : item,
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
                  options={compiled.prefabs.map((prefabItem) => ({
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
                  label="Width override"
                  value={placement.width}
                  onChange={(value) =>
                    updateWorld((world) => ({
                      ...world,
                      placements: world.placements.map((item) =>
                        item.id === placement.id
                          ? { ...item, width: value }
                          : item,
                      ),
                    }))
                  }
                />
                <NullableNumberField
                  label="Height override"
                  value={placement.height}
                  onChange={(value) =>
                    updateWorld((world) => ({
                      ...world,
                      placements: world.placements.map((item) =>
                        item.id === placement.id
                          ? { ...item, height: value }
                          : item,
                      ),
                    }))
                  }
                />
              </div>
              <TextField
                label="Label override"
                value={placement.overrides.label ?? ""}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    placements: world.placements.map((item) =>
                      item.id === placement.id
                        ? {
                            ...item,
                            overrides: {
                              ...item.overrides,
                              label: value || null,
                            },
                          }
                        : item,
                    ),
                  }))
                }
              />
              <TextField
                label="Target world override"
                value={placement.overrides.targetWorldId ?? ""}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    placements: world.placements.map((item) =>
                      item.id === placement.id
                        ? {
                            ...item,
                            overrides: {
                              ...item.overrides,
                              targetWorldId: value || null,
                            },
                          }
                        : item,
                    ),
                  }))
                }
              />
              <TextField
                label="Hidden until unlock"
                value={placement.overrides.hiddenUntilUnlockId ?? ""}
                onChange={(value) =>
                  updateWorld((world) => ({
                    ...world,
                    placements: world.placements.map((item) =>
                      item.id === placement.id
                        ? {
                            ...item,
                            overrides: {
                              ...item.overrides,
                              hiddenUntilUnlockId: value || null,
                            },
                          }
                        : item,
                    ),
                  }))
                }
              />
              <TagToggleGroup
                label="Linked logic rules"
                options={availableRuleIds}
                values={placement.logicRuleIds}
                onToggle={(value) =>
                  toggleRuleId(value, placement.logicRuleIds, (logicRuleIds) =>
                    updateWorld((world) => ({
                      ...world,
                      placements: world.placements.map((item) =>
                        item.id === placement.id
                          ? { ...item, logicRuleIds }
                          : item,
                      ),
                    })),
                  )
                }
              />
              {parameters.length > 0 ? (
                <div className="editor-stack-tight">
                  <div className="editor-label">Config values</div>
                  {parameters.map((parameter) =>
                    typeof parameter.defaultValue === "boolean" ? (
                      <ToggleField
                        key={parameter.key}
                        label={parameter.label}
                        value={Boolean(
                          placement.parameterValues[parameter.key] ??
                          parameter.defaultValue,
                        )}
                        onChange={(value) =>
                          updateWorld((world) => ({
                            ...world,
                            placements: world.placements.map((item) =>
                              item.id === placement.id
                                ? {
                                    ...item,
                                    parameterValues: {
                                      ...item.parameterValues,
                                      [parameter.key]: value,
                                    },
                                  }
                                : item,
                            ),
                          }))
                        }
                      />
                    ) : (
                      <TextField
                        key={parameter.key}
                        label={parameter.label}
                        value={String(
                          placement.parameterValues[parameter.key] ??
                            parameter.defaultValue,
                        )}
                        onChange={(value) =>
                          updateWorld((world) => ({
                            ...world,
                            placements: world.placements.map((item) =>
                              item.id === placement.id
                                ? {
                                    ...item,
                                    parameterValues: {
                                      ...item.parameterValues,
                                      [parameter.key]: value,
                                    },
                                  }
                                : item,
                            ),
                          }))
                        }
                      />
                    ),
                  )}
                </div>
              ) : null}
            </div>
          </Panel>
        );
      }

      if (selectedKey.startsWith("world:navigation:")) {
        const navigationId = selectedKey.replace("world:navigation:", "");
        const navigation =
          worldDocument.navigation.find((item) => item.id === navigationId) ??
          null;
        if (!navigation) {
          return null;
        }
        return (
          <Panel title="Inspector" subtitle={`Navigation • ${navigation.id}`}>
            <div className="editor-stack">
              <div className="editor-inline-actions">
                <Button
                  tone="ghost"
                  onClick={() => {
                    updateWorld(
                      (world) => ({
                        ...world,
                        navigation: world.navigation.filter(
                          (item) => item.id !== navigation.id,
                        ),
                      }),
                      "Deleted navigation link.",
                    );
                    setSelectedKey("world:root");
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
                        item.id === navigation.id
                          ? { ...item, id: value }
                          : item,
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
                        item.id === navigation.id
                          ? { ...item, x: value }
                          : item,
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
                        item.id === navigation.id
                          ? { ...item, y: value }
                          : item,
                      ),
                    }))
                  }
                />
              </div>
            </div>
          </Panel>
        );
      }

      if (selectedKey.startsWith("world:rule:")) {
        const ruleId = selectedKey.replace("world:rule:", "");
        const rule =
          worldDocument.logicRules.find((item) => item.id === ruleId) ?? null;
        if (!rule) {
          return null;
        }
        return (
          <Panel title="Inspector" subtitle={`Inline rule • ${rule.id}`}>
            <LogicRuleEditor
              rule={rule}
              onChange={(nextRule) =>
                updateWorld((world) => ({
                  ...world,
                  logicRules: world.logicRules.map((item) =>
                    item.id === rule.id ? nextRule : item,
                  ),
                }))
              }
              onDelete={() => {
                updateWorld(
                  (world) => ({
                    ...world,
                    logicRules: world.logicRules.filter(
                      (item) => item.id !== rule.id,
                    ),
                  }),
                  "Deleted inline world rule.",
                );
                setSelectedKey("world:root");
              }}
            />
          </Panel>
        );
      }
    }

    if (mapDocument) {
      if (selectedKey === "map:root") {
        return (
          <Panel title="Inspector" subtitle="Map settings">
            <div className="editor-stack">
              <div className="editor-two-column">
                <TextField
                  label="Map id"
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

      if (selectedKey.startsWith("map:node:")) {
        const nodeId = selectedKey.replace("map:node:", "");
        const node =
          mapDocument.nodes.find((item) => item.id === nodeId) ?? null;
        if (!node) {
          return null;
        }
        const nodeWorld =
          compiled.worlds.find((item) => item.id === node.worldId) ?? null;
        return (
          <Panel
            title="Inspector"
            subtitle={`Node • ${nodeWorld?.name ?? node.label}`}
          >
            <div className="editor-stack">
              <div className="editor-inline-actions">
                <Button tone="ghost" onClick={() => setSelectedKey("map:root")}>
                  Back to map settings
                </Button>
              </div>
              <div className="editor-two-column">
                <Field label="World">
                  <div className="editor-input editor-readonly-value">
                    {nodeWorld?.name ?? node.label}
                  </div>
                </Field>
                <Field label="World id">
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
      }
    }

    if (prefabDocument) {
      if (selectedKey === "prefab:root") {
        return (
          <Panel title="Inspector" subtitle="Prefab settings">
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
                    updatePrefab((prefab) => ({
                      ...prefab,
                      defaultWidth: value,
                    }))
                  }
                />
                <NumberField
                  label="Default height"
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
              <TagToggleGroup
                label="Linked logic rules"
                options={availableRuleIds}
                values={prefabDocument.logicRuleIds}
                onToggle={(value) =>
                  toggleRuleId(
                    value,
                    prefabDocument.logicRuleIds,
                    (logicRuleIds) =>
                      updatePrefab((prefab) => ({ ...prefab, logicRuleIds })),
                  )
                }
              />
              <div className="editor-stack-tight">
                <div className="editor-section-head">
                  <div className="editor-label">Default states</div>
                  <Button
                    tone="ghost"
                    onClick={() =>
                      updatePrefab((prefab) => ({
                        ...prefab,
                        defaultStates: {
                          ...prefab.defaultStates,
                          [makeUniqueId(
                            "state",
                            Object.keys(prefab.defaultStates),
                          )]: "closed",
                        },
                      }))
                    }
                  >
                    Add state
                  </Button>
                </div>
                {Object.entries(prefabDocument.defaultStates).map(
                  ([key, value]) => (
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
                  ),
                )}
              </div>
            </div>
          </Panel>
        );
      }

      if (selectedKey.startsWith("prefab:component:")) {
        const index = Number(selectedKey.replace("prefab:component:", ""));
        const component = prefabDocument.components[index] ?? null;
        if (!component) {
          return null;
        }
        return (
          <Panel title="Inspector" subtitle={`Component ${index + 1}`}>
            <PrefabComponentEditor
              component={component}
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
              onDelete={() => {
                updatePrefab(
                  (prefab) => ({
                    ...prefab,
                    components: prefab.components.filter(
                      (_, itemIndex) => itemIndex !== index,
                    ),
                  }),
                  "Removed component.",
                );
                setSelectedKey("prefab:root");
              }}
            />
          </Panel>
        );
      }

      if (selectedKey.startsWith("prefab:parameter:")) {
        const index = Number(selectedKey.replace("prefab:parameter:", ""));
        const parameter = prefabDocument.parameters[index] ?? null;
        if (!parameter) {
          return null;
        }
        return (
          <Panel title="Inspector" subtitle={`Config field • ${parameter.key}`}>
            <div className="editor-stack">
              <div className="editor-inline-actions">
                <Button
                  tone="ghost"
                  onClick={() => {
                    updatePrefab(
                      (prefab) => ({
                        ...prefab,
                        parameters: prefab.parameters.filter(
                          (_, itemIndex) => itemIndex !== index,
                        ),
                      }),
                      "Deleted config field.",
                    );
                    setSelectedKey("prefab:root");
                  }}
                >
                  Delete
                </Button>
              </div>
              <div className="editor-two-column">
                <TextField
                  label="Key"
                  value={parameter.key}
                  onChange={(value) =>
                    updatePrefab((prefab) => ({
                      ...prefab,
                      parameters: prefab.parameters.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, key: value } : item,
                      ),
                    }))
                  }
                />
                <TextField
                  label="Label"
                  value={parameter.label}
                  onChange={(value) =>
                    updatePrefab((prefab) => ({
                      ...prefab,
                      parameters: prefab.parameters.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, label: value } : item,
                      ),
                    }))
                  }
                />
              </div>
              <SelectField
                label="Value type"
                value={parameter.valueType}
                onChange={(value) => {
                  updatePrefab((prefab) => ({
                    ...prefab,
                    parameters: prefab.parameters.map((item, itemIndex) =>
                      itemIndex === index
                        ? {
                            ...item,
                            valueType:
                              value as ParameterDefinition["valueType"],
                            defaultValue:
                              value === "toggle"
                                ? false
                                : String(item.defaultValue),
                          }
                        : item,
                    ),
                  }));
                }}
                options={[
                  { value: "text", label: "Text" },
                  { value: "theme", label: "Theme" },
                  { value: "image", label: "Image" },
                  { value: "toggle", label: "Toggle" },
                ]}
              />
              {parameter.valueType === "toggle" ? (
                <ToggleField
                  label="Default value"
                  value={Boolean(parameter.defaultValue)}
                  onChange={(value) =>
                    updatePrefab((prefab) => ({
                      ...prefab,
                      parameters: prefab.parameters.map((item, itemIndex) =>
                        itemIndex === index
                          ? { ...item, defaultValue: value }
                          : item,
                      ),
                    }))
                  }
                />
              ) : (
                <TextField
                  label="Default value"
                  value={String(parameter.defaultValue)}
                  onChange={(value) =>
                    updatePrefab((prefab) => ({
                      ...prefab,
                      parameters: prefab.parameters.map((item, itemIndex) =>
                        itemIndex === index
                          ? { ...item, defaultValue: value }
                          : item,
                      ),
                    }))
                  }
                />
              )}
              <ToggleField
                label="Expose to parents"
                value={parameter.exposeToParents}
                onChange={(value) =>
                  updatePrefab((prefab) => ({
                    ...prefab,
                    parameters: prefab.parameters.map((item, itemIndex) =>
                      itemIndex === index
                        ? { ...item, exposeToParents: value }
                        : item,
                    ),
                  }))
                }
              />
              <SelectField
                label="Owner scope"
                value={parameter.ownerScopeType}
                onChange={(value) =>
                  updatePrefab((prefab) => ({
                    ...prefab,
                    parameters: prefab.parameters.map((item, itemIndex) =>
                      itemIndex === index
                        ? {
                            ...item,
                            ownerScopeType:
                              value as (typeof scopeTypeOptions)[number],
                          }
                        : item,
                    ),
                  }))
                }
                options={scopeTypeOptions.map((option) => ({
                  value: option,
                  label: formatTitle(option),
                }))}
              />
            </div>
          </Panel>
        );
      }
    }

    if (logicDocument) {
      if (selectedKey === "logic:root") {
        return (
          <Panel title="Inspector" subtitle="Logic pack settings">
            <div className="editor-stack">
              <div className="editor-two-column">
                <TextField
                  label="Pack id"
                  value={logicDocument.id}
                  onChange={(value) =>
                    updateLogicPack((logicPack) => ({
                      ...logicPack,
                      id: value,
                    }))
                  }
                />
                <TextField
                  label="Name"
                  value={logicDocument.name}
                  onChange={(value) =>
                    updateLogicPack((logicPack) => ({
                      ...logicPack,
                      name: value,
                    }))
                  }
                />
              </div>
            </div>
          </Panel>
        );
      }

      if (selectedKey.startsWith("logic:rule:")) {
        const ruleId = selectedKey.replace("logic:rule:", "");
        const rule =
          logicDocument.rules.find((item) => item.id === ruleId) ?? null;
        if (!rule) {
          return null;
        }
        return (
          <Panel title="Inspector" subtitle={`Rule • ${rule.id}`}>
            <LogicRuleEditor
              rule={rule}
              onChange={(nextRule) =>
                updateLogicPack((logicPack) => ({
                  ...logicPack,
                  rules: logicPack.rules.map((item) =>
                    item.id === rule.id ? nextRule : item,
                  ),
                }))
              }
              onDelete={() => {
                updateLogicPack(
                  (logicPack) => ({
                    ...logicPack,
                    rules: logicPack.rules.filter(
                      (item) => item.id !== rule.id,
                    ),
                  }),
                  "Deleted logic rule.",
                );
                setSelectedKey("logic:root");
              }}
            />
          </Panel>
        );
      }
    }

    if (scriptDocument) {
      if (selectedKey === "script:root") {
        return (
          <Panel title="Inspector" subtitle="Script pack settings">
            <div className="editor-stack">
              <div className="editor-two-column">
                <TextField
                  label="Pack id"
                  value={scriptDocument.id}
                  onChange={(value) =>
                    updateScriptPack((scriptPack) => ({
                      ...scriptPack,
                      id: value,
                    }))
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
                  Pick an occasion file from the left, edit its config at the
                  top, then keep the beats in simple reading order.
                </p>
              </div>
            </div>
          </Panel>
        );
      }

      if (selectedKey.startsWith("script:occasion:")) {
        const occasion = selectedKey.replace("script:occasion:", "");
        const blocks = scriptDocument.blocksByOccasion[occasion] ?? null;
        if (!blocks) {
          return null;
        }
        return (
          <Panel title="Inspector" subtitle={`Occasion guide • ${occasion}`}>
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
                  Use a template sentence when the whole line stays authored and
                  only named placeholders swap in. Use a dynamic sentence when
                  you need to stitch fixed text and live runtime values together
                  piece by piece.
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
      }
    }

    return null;
  })();

  return (
    <div className="editor-app-shell">
      <FileModal
        open={fileModalOpen}
        files={files}
        selectedPath={selectedPath}
        onClose={() => setFileModalOpen(false)}
        onSelect={attemptSelectFile}
      />

      <header className="editor-chrome">
        <div className="editor-chrome-copy">
          <div className="editor-chrome-kicker">World Workshop</div>
        </div>
        <div className="editor-chrome-actions">
          <Button onClick={() => setFileModalOpen(true)}>Files</Button>
          <Button
            tone={dirty ? "secondary" : "ghost"}
            onClick={() => void saveFile()}
            style={
              dirty
                ? EDITOR_CHROME_ACTIVE_BUTTON_STYLE
                : EDITOR_CHROME_UTILITY_BUTTON_STYLE
            }
            disabled={
              !currentFile || isPending || Boolean(sourceError) || !dirty
            }
          >
            {dirty ? "Save" : "Saved"}
          </Button>
          <Button
            tone="ghost"
            style={EDITOR_CHROME_UTILITY_BUTTON_STYLE}
            onClick={() => void compileContent()}
            disabled={!currentFile || isPending || Boolean(sourceError)}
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

      {error || sourceError ? (
        <div className="editor-error-banner" role="status">
          {error ? <span className="editor-error-copy">{error}</span> : null}
          {sourceError ? (
            <span className="editor-error-copy">
              Source error: {sourceError}
            </span>
          ) : null}
        </div>
      ) : null}

      <div
        className={cn(
          "editor-layout",
          !showHierarchyPanel && "editor-layout-no-sidebar",
        )}
      >
        {showHierarchyPanel ? (
          <aside className="editor-sidebar">{hierarchyPanel}</aside>
        ) : null}
        <main className="editor-workspace">
          {workspacePanel}
          {showDebug ? (
            <Panel
              title="Debug source"
              subtitle="The raw JSONC file is still here when you need it."
            >
              <div className="editor-stack">
                <textarea
                  className="editor-source"
                  spellCheck={false}
                  value={draftSource}
                  onChange={(event) =>
                    applySourceChange(event.currentTarget.value)
                  }
                />
                <div className="editor-source-note">
                  Structured edits reserialize this file. If you hand-edit here,
                  the save button stays disabled until the source parses again.
                </div>
              </div>
            </Panel>
          ) : null}
        </main>
        <aside className="editor-inspector">
          {inspectorPanel}
          {showDebug ? (
            <Panel
              title="Debug"
              subtitle="Raw content and compile sanity checks."
            >
              <div className="editor-stack">
                <div className="editor-summary-grid">
                  <SummaryTile
                    label="Worlds"
                    value={String(compiled.worlds.length)}
                  />
                  <SummaryTile
                    label="Maps"
                    value={String(compiled.maps.length)}
                  />
                  <SummaryTile
                    label="Prefabs"
                    value={String(compiled.prefabs.length)}
                  />
                  <SummaryTile
                    label="Logic packs"
                    value={String(compiled.logicPacks.length)}
                  />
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
          ) : null}
        </aside>
      </div>
    </div>
  );
}
