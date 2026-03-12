"use client";

import { parse } from "jsonc-parser";
import { useDeferredValue, useEffect, useMemo, useState, useTransition } from "react";

import type { CompiledWorldManifest } from "@repo/game-world-schema";
import {
  closeMiniGame,
  createInitialWorldState,
  getVisibleObjects,
  runEnterWorldInteraction,
  runItemUseInteraction,
  runTapInteraction,
  runUnlockGrantedInteraction,
  type WorldRuntimeState,
} from "@repo/game-world-runtime";
import { Badge, Button, Card, Stack, TopBar } from "@repo/ui-web";

import type {
  CompiledContentBundle,
  ContentIndexResponse,
  EditorFileEntry,
  EditorFileKind,
  EditorFilePayload,
} from "../lib/editor-types";

type DraftLookup =
  | { kind: "map"; id: string | null }
  | { kind: "prefab"; id: string | null }
  | { kind: "logicPack"; id: string | null }
  | { kind: "world"; id: string | null }
  | { kind: "scriptPack"; id: string | null }
  | { kind: "unknown"; id: null };

function safeParseDraft(source: string, kind: EditorFileKind | undefined): DraftLookup {
  if (!kind) {
    return { kind: "unknown", id: null };
  }
  try {
    const parsed = parse(source) as { id?: unknown } | undefined;
    return {
      kind,
      id: typeof parsed?.id === "string" ? parsed.id : null,
    };
  } catch {
    return {
      kind,
      id: null,
    };
  }
}

async function fetchJson<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error ?? "Request failed.");
  }
  return payload;
}

function formatTime(value: string | null | undefined) {
  if (!value) {
    return "Not compiled yet";
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function parseCommaList(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function objectColor(worldObject: CompiledWorldManifest["objects"][number]) {
  const sprite = worldObject.components.find(
    (
      component,
    ): component is Extract<CompiledWorldManifest["objects"][number]["components"][number], { type: "sprite" }> =>
      component.type === "sprite",
  );
  if (sprite?.asset.color) {
    return sprite.asset.color;
  }

  const riveActor = worldObject.components.find((component) => component.type === "rive_actor");
  if (riveActor?.type === "rive_actor" && riveActor.fallbackColor) {
    return riveActor.fallbackColor;
  }

  return "#ffffff";
}

function objectLabel(worldObject: CompiledWorldManifest["objects"][number]) {
  const label = worldObject.components.find(
    (
      component,
    ): component is Extract<CompiledWorldManifest["objects"][number]["components"][number], { type: "label" }> =>
      component.type === "label",
  );
  if (label) {
    return label.text;
  }

  const riveActor = worldObject.components.find((component) => component.type === "rive_actor");
  if (riveActor?.type === "rive_actor" && riveActor.label) {
    return riveActor.label;
  }

  const slotText = Object.values(worldObject.slotValues).find((value) => typeof value === "string");
  return typeof slotText === "string" ? slotText : worldObject.id;
}

function objectHint(worldObject: CompiledWorldManifest["objects"][number]) {
  const hotspot = worldObject.components.find((component) => component.type === "interaction_hotspot");
  const draggable = worldObject.components.find((component) => component.type === "draggable");
  if (hotspot?.type === "interaction_hotspot") {
    return draggable?.type === "draggable" ? `${hotspot.label} or drag` : hotspot.label;
  }

  const gate = worldObject.components.find((component) => component.type === "game_world_item_gate");
  if (gate?.type === "game_world_item_gate") {
    return `Needs ${gate.requiredItemId}`;
  }

  const audioCue = worldObject.components.find((component) => component.type === "audio_cue");
  if (audioCue?.type === "audio_cue") {
    return audioCue.label;
  }

  if (draggable?.type === "draggable") {
    return "Drag";
  }

  return null;
}

function EmptyPreview({ message }: { message: string }) {
  return <div className="editor-empty">{message}</div>;
}

function buildPreviewState(world: CompiledWorldManifest, unlockedIds: string[]) {
  const initialState = createInitialWorldState(world);
  const afterEnter = runEnterWorldInteraction(world, initialState, unlockedIds);
  return runUnlockGrantedInteraction(world, afterEnter.state, unlockedIds).state;
}

function WorldPreview({
  world,
  previewUnlockedIds,
  previewKeyValue,
}: {
  world: CompiledWorldManifest | null;
  previewUnlockedIds: string[];
  previewKeyValue: string;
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
    return <EmptyPreview message="Save and compile a world file to preview it here." />;
  }

  const visibleObjects = getVisibleObjects(world, state, previewUnlockedIds);
  const miniGameDone = collectedStars.length === 3;

  return (
    <div className="editor-preview-stack">
      <div
        className="editor-preview-stage editor-preview-world"
        style={{ background: world.background.groundColor }}
      >
        <div
          className="editor-preview-sky"
          style={{ background: world.background.skyColor }}
        />

        <div className="editor-preview-hud">
          <div className="editor-preview-chip-row">
            <span className="editor-nav-chip">{world.scopeType === "child" ? "Child world" : "Shared world"}</span>
            {state.lastAnimation ? <span className="editor-nav-chip">Anim: {state.lastAnimation}</span> : null}
            {state.lastAudioCue ? <span className="editor-nav-chip">Audio: {state.lastAudioCue}</span> : null}
            {selectedItemId ? <span className="editor-nav-chip">Using: {selectedItemId}</span> : null}
          </div>
        </div>

        {visibleObjects.map((worldObject) => {
          const position = state.positions[worldObject.id] ?? { x: worldObject.x, y: worldObject.y };
          const hint = objectHint(worldObject);
          return (
            <button
              key={worldObject.id}
              className="editor-world-object"
              onClick={() => {
                const result = selectedItemId
                  ? runItemUseInteraction(world, state, worldObject.id, selectedItemId, previewUnlockedIds)
                  : runTapInteraction(world, state, worldObject.id, previewUnlockedIds);
                setState(result.state);
                setSelectedItemId((current) =>
                  current && result.state.inventory.some((item) => item.id === current) ? current : null,
                );
              }}
              style={{
                left: `${(position.x / world.width) * 100}%`,
                top: `${(position.y / world.height) * 100}%`,
                width: `${(worldObject.width / world.width) * 100}%`,
                height: `${(worldObject.height / world.height) * 100}%`,
                background: objectColor(worldObject),
                outline: selectedItemId ? "2px solid rgba(255, 183, 3, 0.86)" : "none",
              }}
              type="button"
            >
              <strong>{objectLabel(worldObject)}</strong>
              {hint ? <small>{hint}</small> : null}
            </button>
          );
        })}

        <div className="editor-preview-bottom">
          <div className="editor-preview-panel">
            <div className="editor-preview-panel-title">Bag</div>
            <div className="editor-preview-chip-row">
              {state.inventory.length === 0 ? (
                <span className="editor-preview-muted">No items yet</span>
              ) : (
                state.inventory.map((item) => (
                  <button
                    key={item.id}
                    className="editor-preview-item"
                    data-selected={selectedItemId === item.id}
                    onClick={() => setSelectedItemId((current) => (current === item.id ? null : item.id))}
                    type="button"
                  >
                    {item.label}
                  </button>
                ))
              )}
            </div>
          </div>
          <div className="editor-preview-panel">
            <div className="editor-preview-panel-title">Runtime line</div>
            <div className="editor-preview-message">
              {state.lastLine ?? "Tap an object to see its current output."}
            </div>
          </div>
        </div>

        {state.activeMiniGame ? (
          <div className="editor-mini-game">
            <div className="editor-mini-game-card">
              <div className="editor-preview-panel-title">{state.activeMiniGame.label}</div>
              <div className="editor-preview-muted">Tap all three stars to finish the mini-game smoke test.</div>
              <div className="editor-preview-chip-row">
                {["star-1", "star-2", "star-3"].map((starId) => (
                  <button
                    key={starId}
                    className="editor-preview-item"
                    data-selected={collectedStars.includes(starId)}
                    onClick={() =>
                      setCollectedStars((current) =>
                        current.includes(starId) ? current : [...current, starId],
                      )
                    }
                    type="button"
                  >
                    {collectedStars.includes(starId) ? "Done" : "Star"}
                  </button>
                ))}
              </div>
              <div className="editor-preview-message">
                {miniGameDone ? "Mini-game complete." : `${collectedStars.length} / 3 stars`}
              </div>
              <div className="editor-preview-chip-row">
                <button
                  className="editor-preview-item"
                  onClick={() => {
                    setState((current) =>
                      current
                        ? {
                            ...closeMiniGame(current),
                            lastLine: miniGameDone
                              ? `${current.activeMiniGame?.label ?? "Mini-game"} complete.`
                              : current.lastLine,
                          }
                        : current,
                    );
                    setCollectedStars([]);
                  }}
                  type="button"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="editor-nav-row">
        {world.navigation.map((link) => (
          <span key={link.id} className="editor-nav-chip">
            {link.label}
          </span>
        ))}
        {previewUnlockedIds.length > 0 ? (
          <span className="editor-nav-chip">Unlocks: {previewUnlockedIds.join(", ")}</span>
        ) : null}
      </div>
    </div>
  );
}

function MapPreview({
  map,
  activeWorldId,
}: {
  map: CompiledContentBundle["maps"][number] | null;
  activeWorldId: string | null;
}) {
  if (!map) {
    return <EmptyPreview message="Select a map file to inspect its world graph." />;
  }

  return (
    <div className="editor-preview-stage" style={{ background: "rgba(124, 198, 254, 0.26)" }}>
      {map.nodes.map((node) => (
        <div
          key={node.id}
          className="editor-map-node"
          style={{
            left: `${node.x}%`,
            top: `${node.y}%`,
            background:
              node.worldId === activeWorldId ? "rgba(255, 209, 102, 0.84)" : "rgba(255, 255, 255, 0.86)",
          }}
        >
          {node.label}
        </div>
      ))}
    </div>
  );
}

function StructureCard({
  compiled,
  draft,
  selectedFile,
}: {
  compiled: CompiledContentBundle;
  draft: DraftLookup;
  selectedFile: EditorFilePayload | null;
}) {
  if (!selectedFile) {
    return null;
  }

  if (draft.kind === "world") {
    const world = compiled.worlds.find((item) => item.id === draft.id) ?? null;
    return (
      <Card title="World structure" subtitle={world ? `${world.objects.length} objects • ${world.logicRules.length} logic rules` : "Compile to refresh this panel."}>
        {world ? (
          <div className="editor-list">
            {world.objects.map((worldObject) => (
              <div key={worldObject.id} className="editor-list-row">
                <div>
                  <strong>{objectLabel(worldObject)}</strong>
                  <div style={{ color: "var(--color-ink-soft)" }}>{worldObject.prefabId}</div>
                </div>
                <Badge tone="sky">
                  {worldObject.x}, {worldObject.y}
                </Badge>
              </div>
            ))}
          </div>
        ) : null}
      </Card>
    );
  }

  if (draft.kind === "map") {
    const map = compiled.maps.find((item) => item.id === draft.id) ?? null;
    return (
      <Card title="Map structure" subtitle={map ? `${map.nodes.length} nodes` : "Compile to refresh this panel."}>
        {map ? (
          <div className="editor-list">
            {map.nodes.map((node) => (
              <div key={node.id} className="editor-list-row">
                <div>
                  <strong>{node.label}</strong>
                  <div style={{ color: "var(--color-ink-soft)" }}>{node.worldId}</div>
                </div>
                <Badge tone="sand">
                  {node.x}, {node.y}
                </Badge>
              </div>
            ))}
          </div>
        ) : null}
      </Card>
    );
  }

  if (draft.kind === "prefab") {
    const prefab = compiled.prefabs.find((item) => item.id === draft.id) ?? null;
    return (
      <Card title="Prefab structure" subtitle={prefab ? `${prefab.components.length} components • ${prefab.slotDefinitions.length} slots` : "Compile to refresh this panel."}>
        {prefab ? (
          <div className="editor-list">
            {prefab.slotDefinitions.map((slot) => (
              <div key={slot.key} className="editor-list-row">
                <div>
                  <strong>{slot.key}</strong>
                  <div style={{ color: "var(--color-ink-soft)" }}>{slot.label}</div>
                </div>
                <Badge tone="grass">{String(slot.defaultValue)}</Badge>
              </div>
            ))}
          </div>
        ) : null}
      </Card>
    );
  }

  if (draft.kind === "logicPack") {
    const logicPack = compiled.logicPacks.find((item) => item.id === draft.id) ?? null;
    return (
      <Card title="Logic rules" subtitle={logicPack ? `${logicPack.rules.length} reusable rules` : "Compile to refresh this panel."}>
        {logicPack ? (
          <div className="editor-list">
            {logicPack.rules.map((rule) => (
              <div key={rule.id} className="editor-list-row">
                <div>
                  <strong>{rule.id}</strong>
                  <div style={{ color: "var(--color-ink-soft)" }}>{rule.trigger.type}</div>
                </div>
                <Badge tone="sky">{rule.actions.length} actions</Badge>
              </div>
            ))}
          </div>
        ) : null}
      </Card>
    );
  }

  if (draft.kind === "scriptPack") {
    const scriptPack = compiled.scriptPacks.find((item) => item.id === draft.id) ?? null;
    return (
      <Card title="Script blocks" subtitle={scriptPack ? `${Object.keys(scriptPack.blocksByOccasion).length} occasions` : "Compile to refresh this panel."}>
        {scriptPack ? (
          <div className="editor-list">
            {Object.entries(scriptPack.blocksByOccasion).map(([occasion, blocks]) => (
              <div key={occasion} className="editor-list-row">
                <div>
                  <strong>{occasion}</strong>
                  <div style={{ color: "var(--color-ink-soft)" }}>
                    {blocks.map((block) => `${block.type}:${block.id}`).join(" • ")}
                  </div>
                </div>
                <Badge tone="sky">{blocks.length}</Badge>
              </div>
            ))}
          </div>
        ) : null}
      </Card>
    );
  }

  return null;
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
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [currentFile, setCurrentFile] = useState<EditorFilePayload | null>(null);
  const [draftSource, setDraftSource] = useState("");
  const [status, setStatus] = useState<string>("Loading content...");
  const [error, setError] = useState<string | null>(null);
  const [previewUnlockDraft, setPreviewUnlockDraft] = useState("");
  const [previewResetSeed, setPreviewResetSeed] = useState(0);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    void (async () => {
      try {
        const payload = await fetchJson<ContentIndexResponse>("/api/content");
        setFiles(payload.files);
        setCompiled(payload.compiled);
        setSelectedPath((current) => current ?? payload.files[0]?.relativePath ?? null);
        setStatus("Authoring graph ready.");
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Could not load the editor.");
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedPath) {
      return;
    }

    void (async () => {
      try {
        const payload = await fetchJson<EditorFilePayload>(`/api/content?path=${encodeURIComponent(selectedPath)}`);
        setCurrentFile(payload);
        setDraftSource(payload.source);
        setStatus(`Opened ${payload.file.label}.`);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Could not open the file.");
      }
    })();
  }, [selectedPath]);

  const deferredSource = useDeferredValue(draftSource);
  const dirty = currentFile ? draftSource !== currentFile.source : false;
  const parsedDraft = useMemo(
    () => safeParseDraft(deferredSource, currentFile?.file.kind),
    [currentFile?.file.kind, deferredSource],
  );
  const previewUnlockedIds = useMemo(() => parseCommaList(previewUnlockDraft), [previewUnlockDraft]);

  const compiledWorld = parsedDraft.kind === "world"
    ? compiled.worlds.find((item) => item.id === parsedDraft.id) ?? null
    : null;
  const compiledMap = parsedDraft.kind === "map"
    ? compiled.maps.find((item) => item.id === parsedDraft.id) ?? null
    : null;
  const compiledPrefab = parsedDraft.kind === "prefab"
    ? compiled.prefabs.find((item) => item.id === parsedDraft.id) ?? null
    : null;
  const compiledLogicPack = parsedDraft.kind === "logicPack"
    ? compiled.logicPacks.find((item) => item.id === parsedDraft.id) ?? null
    : null;
  const compiledScriptPack = parsedDraft.kind === "scriptPack"
    ? compiled.scriptPacks.find((item) => item.id === parsedDraft.id) ?? null
    : null;
  const previewKeyValue = `${compiledWorld?.id ?? "none"}:${previewUnlockDraft}:${previewResetSeed}`;

  async function saveFile() {
    if (!currentFile) {
      return;
    }
    setError(null);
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
      setStatus(`Saved ${payload.file.label}.`);
    });
  }

  async function compileContent() {
    setError(null);
    if (dirty) {
      await saveFile();
    }
    const payload = await fetchJson<{ compiled: CompiledContentBundle }>("/api/compile", {
      method: "POST",
    });
    startTransition(() => {
      setCompiled(payload.compiled);
      setStatus("Compiled authoring graph.");
      setPreviewResetSeed((current) => current + 1);
    });
  }

  return (
    <div className="editor-app">
      <TopBar
        title="World editor"
        subtitle="Edit JSONC, save to the repo, compile reusable logic, and click through the runtime preview."
        actions={
          <div className="editor-toolbar">
            <Badge tone="sky">{files.length} files</Badge>
            <Badge tone={dirty ? "sand" : "grass"}>{dirty ? "Unsaved" : "Saved"}</Badge>
            <Badge tone="grass">Compiled {formatTime(compiled.compiledAt)}</Badge>
          </div>
        }
      />
      <div className="editor-layout">
        <aside className="editor-rail">
          <Card title="Files" subtitle="Maps, worlds, prefabs, logic packs, and scripts.">
            <nav>
              {(["map", "world", "prefab", "logicPack", "scriptPack"] as EditorFileKind[]).map((kind) => {
                const group = files.filter((file) => file.kind === kind);
                if (group.length === 0) {
                  return null;
                }
                return (
                  <div key={kind} className="editor-file-group">
                    <Badge tone={kind === "world" ? "sand" : kind === "logicPack" ? "grass" : "sky"}>
                      {kind}
                    </Badge>
                    {group.map((file) => (
                      <button
                        key={file.relativePath}
                        className="editor-file-button"
                        data-active={file.relativePath === selectedPath}
                        onClick={() => {
                          if (dirty && !window.confirm("Discard unsaved changes and switch files?")) {
                            return;
                          }
                          setSelectedPath(file.relativePath);
                        }}
                        type="button"
                      >
                        <strong>{file.label}</strong>
                        <small>{file.relativePath}</small>
                      </button>
                    ))}
                  </div>
                );
              })}
            </nav>
          </Card>
        </aside>

        <main className="editor-workspace">
          <Card
            title={currentFile?.file.label ?? "Loading"}
            subtitle={currentFile?.file.relativePath ?? "Pick a file from the rail."}
          >
            <Stack>
              <div className="editor-toolbar">
                <Button onClick={() => void saveFile()} disabled={!currentFile || isPending}>
                  Save
                </Button>
                <Button tone="secondary" onClick={() => void compileContent()} disabled={!currentFile || isPending}>
                  Compile
                </Button>
                <Button
                  tone="ghost"
                  onClick={() => {
                    if (currentFile) {
                      setDraftSource(currentFile.source);
                      setStatus(`Reverted ${currentFile.file.label}.`);
                    }
                  }}
                  disabled={!dirty}
                >
                  Revert
                </Button>
                <Badge tone="sky">Updated {formatTime(currentFile?.updatedAt)}</Badge>
              </div>
              <textarea
                className="editor-textarea"
                value={draftSource}
                onChange={(event) => setDraftSource(event.currentTarget.value)}
                spellCheck={false}
              />
            </Stack>
          </Card>

          <Card title="Status" subtitle="The editor writes directly into the repo content package.">
            <Stack>
              <div>{status}</div>
              {error ? <Badge tone="danger">{error}</Badge> : null}
              <div style={{ color: "var(--color-ink-soft)" }}>
                Save and compile after each JSONC change. The preview runs against the shared runtime package, so the object logic is clickable here.
              </div>
            </Stack>
          </Card>
        </main>

        <aside className="editor-preview-column">
          <Stack>
            <Card
              title="Compiled preview"
              subtitle={
                compiledWorld
                  ? `${compiledWorld.name} • ${compiledWorld.objects.length} objects`
                  : compiledMap
                    ? `${compiledMap.name} • ${compiledMap.nodes.length} nodes`
                    : compiledPrefab
                      ? `${compiledPrefab.name} • prefab`
                      : compiledLogicPack
                        ? `${compiledLogicPack.name} • logic pack`
                        : compiledScriptPack
                          ? `${compiledScriptPack.characterId} • script pack`
                          : "Compile the current file to inspect it."
              }
            >
              {compiledWorld ? (
                <div className="editor-preview-controls">
                  <label className="editor-control-field">
                    <span>Unlocked IDs</span>
                    <input
                      value={previewUnlockDraft}
                      onChange={(event) => setPreviewUnlockDraft(event.currentTarget.value)}
                      placeholder="unlock_demo_statue, unlock_garden_lantern"
                    />
                  </label>
                  <Button tone="ghost" onClick={() => setPreviewResetSeed((current) => current + 1)}>
                    Reset Preview
                  </Button>
                </div>
              ) : null}
              {compiledWorld ? (
                <WorldPreview
                  world={compiledWorld}
                  previewUnlockedIds={previewUnlockedIds}
                  previewKeyValue={previewKeyValue}
                />
              ) : null}
              {!compiledWorld && compiledMap ? (
                <MapPreview map={compiledMap} activeWorldId={compiled.worlds[0]?.id ?? null} />
              ) : null}
              {!compiledWorld && !compiledMap ? (
                <div className="editor-preview-stage">
                  {compiledPrefab ? (
                    <div className="editor-empty">
                      {compiledPrefab.components.length} components and {compiledPrefab.slotDefinitions.length} configurable slots.
                    </div>
                  ) : compiledLogicPack ? (
                    <div className="editor-empty">
                      {compiledLogicPack.rules.length} reusable world rules are ready for any prefab or placement.
                    </div>
                  ) : compiledScriptPack ? (
                    <div className="editor-empty">
                      {Object.values(compiledScriptPack.blocksByOccasion).flat().length} authored blocks ready for runtime preparation.
                    </div>
                  ) : (
                    <EmptyPreview message="Nothing compiled for this file yet." />
                  )}
                </div>
              ) : null}
            </Card>

            <StructureCard compiled={compiled} draft={parsedDraft} selectedFile={currentFile} />

            <Card title="Compiled bundle" subtitle="Current generated graph snapshot.">
              <div className="editor-list">
                <div className="editor-list-row">
                  <strong>Maps</strong>
                  <Badge tone="sky">{compiled.maps.length}</Badge>
                </div>
                <div className="editor-list-row">
                  <strong>Worlds</strong>
                  <Badge tone="sand">{compiled.worlds.length}</Badge>
                </div>
                <div className="editor-list-row">
                  <strong>Prefabs</strong>
                  <Badge tone="grass">{compiled.prefabs.length}</Badge>
                </div>
                <div className="editor-list-row">
                  <strong>Logic packs</strong>
                  <Badge tone="grass">{compiled.logicPacks.length}</Badge>
                </div>
                <div className="editor-list-row">
                  <strong>Script packs</strong>
                  <Badge tone="sky">{compiled.scriptPacks.length}</Badge>
                </div>
              </div>
            </Card>
          </Stack>
        </aside>
      </div>
    </div>
  );
}
