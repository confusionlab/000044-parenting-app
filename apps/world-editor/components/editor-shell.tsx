"use client";

import { parse } from "jsonc-parser";
import { useDeferredValue, useEffect, useMemo, useState, useTransition } from "react";

import { Badge, Button, Card, Stack, TopBar } from "@repo/ui-web";
import type { CompiledWorldManifest } from "@repo/game-world-schema";

import type {
  CompiledContentBundle,
  ContentIndexResponse,
  EditorFileEntry,
  EditorFilePayload,
  EditorFileKind,
} from "../lib/editor-types";

type DraftLookup =
  | { kind: "map"; id: string | null }
  | { kind: "prefab"; id: string | null }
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

function objectColor(worldObject: CompiledWorldManifest["objects"][number]) {
  const sprite = worldObject.components.find(
    (
      component,
    ): component is Extract<CompiledWorldManifest["objects"][number]["components"][number], { type: "sprite" }> =>
      component.type === "sprite",
  );
  return sprite?.asset.color ?? "#ffffff";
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
  const slotText = Object.values(worldObject.slotValues).find((value) => typeof value === "string");
  return typeof slotText === "string" ? slotText : worldObject.id;
}

function EmptyPreview({ message }: { message: string }) {
  return <div className="editor-empty">{message}</div>;
}

function WorldPreview({ world }: { world: CompiledWorldManifest | null }) {
  if (!world) {
    return <EmptyPreview message="Save and compile a world file to preview it here." />;
  }

  return (
    <div
      className="editor-preview-stage editor-preview-world"
      style={{ background: world.background.groundColor }}
    >
      <div
        className="editor-preview-sky"
        style={{ background: world.background.skyColor }}
      />
      {world.objects.map((worldObject) => (
        <div
          key={worldObject.id}
          className="editor-world-object"
          style={{
            left: `${(worldObject.x / world.width) * 100}%`,
            top: `${(worldObject.y / world.height) * 100}%`,
            width: `${(worldObject.width / world.width) * 100}%`,
            height: `${(worldObject.height / world.height) * 100}%`,
            background: objectColor(worldObject),
          }}
        >
          {objectLabel(worldObject)}
        </div>
      ))}
      <div className="editor-nav-row">
        {world.navigation.map((link) => (
          <span key={link.id} className="editor-nav-chip">
            {link.label}
          </span>
        ))}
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
    worlds: [],
    scriptPacks: [],
  });
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [currentFile, setCurrentFile] = useState<EditorFilePayload | null>(null);
  const [draftSource, setDraftSource] = useState("");
  const [status, setStatus] = useState<string>("Loading content...");
  const [error, setError] = useState<string | null>(null);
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

  const compiledWorld = parsedDraft.kind === "world"
    ? compiled.worlds.find((item) => item.id === parsedDraft.id) ?? null
    : null;
  const compiledMap = parsedDraft.kind === "map"
    ? compiled.maps.find((item) => item.id === parsedDraft.id) ?? null
    : null;
  const compiledPrefab = parsedDraft.kind === "prefab"
    ? compiled.prefabs.find((item) => item.id === parsedDraft.id) ?? null
    : null;
  const compiledScriptPack = parsedDraft.kind === "scriptPack"
    ? compiled.scriptPacks.find((item) => item.id === parsedDraft.id) ?? null
    : null;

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
    });
  }

  return (
    <div className="editor-app">
      <TopBar
        title="World editor"
        subtitle="Edit JSONC, save to the repo, and preview compiled output without leaving localhost."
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
          <Card title="Files" subtitle="Maps, worlds, prefabs, and scripts.">
            <nav>
              {(["map", "world", "prefab", "scriptPack"] as EditorFileKind[]).map((kind) => {
                const group = files.filter((file) => file.kind === kind);
                if (group.length === 0) {
                  return null;
                }
                return (
                  <div key={kind} className="editor-file-group">
                    <Badge tone={kind === "world" ? "sand" : kind === "prefab" ? "sky" : kind === "scriptPack" ? "grass" : "sky"}>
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
                Preview is driven from the compiled bundle, so save and compile whenever the authored file changes.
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
                      : compiledScriptPack
                        ? `${compiledScriptPack.characterId} • script pack`
                        : "Compile the current file to inspect it."
              }
            >
              {compiledWorld ? <WorldPreview world={compiledWorld} /> : null}
              {!compiledWorld && compiledMap ? (
                <MapPreview map={compiledMap} activeWorldId={compiled.worlds[0]?.id ?? null} />
              ) : null}
              {!compiledWorld && !compiledMap ? (
                <div className="editor-preview-stage">
                  {compiledPrefab ? (
                    <div className="editor-empty">
                      {compiledPrefab.components.length} components and {compiledPrefab.slotDefinitions.length} configurable slots.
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
