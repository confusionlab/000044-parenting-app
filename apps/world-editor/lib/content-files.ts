import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type {
  CompiledContentBundle,
  EditorFileEntry,
  EditorFileKind,
  EditorFilePayload,
} from "./editor-types";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(currentDir, "../../..");
const contentRoot = path.join(repoRoot, "packages", "game-world-content");
const compiledGraphPath = path.join(contentRoot, "compiled", "index.json");

const fileGroups: Array<{
  dir: string;
  kind: EditorFileKind;
  suffix: string;
}> = [
  { dir: "maps", kind: "map", suffix: ".map.jsonc" },
  { dir: "prefabs", kind: "prefab", suffix: ".prefab.jsonc" },
  { dir: "game-worlds", kind: "world", suffix: ".world.jsonc" },
  { dir: "unlocks", kind: "unlock", suffix: ".unlocks.jsonc" },
  { dir: "characters", kind: "character", suffix: ".character.jsonc" },
  { dir: "scripts", kind: "script", suffix: ".script.jsonc" },
];

const writableDirectories = new Set(fileGroups.map((group) => group.dir));

function makeLabel(filename: string, suffix: string): string {
  return filename
    .replace(suffix, "")
    .split(/[-_]/g)
    .filter(Boolean)
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join(" ");
}

export function resolveContentPath(
  relativePath: string,
  options?: { writableOnly?: boolean },
) {
  const normalized = path.posix.normalize(relativePath.replaceAll("\\", "/"));
  if (
    normalized.startsWith("../") ||
    normalized.includes("/../") ||
    normalized.startsWith("/") ||
    normalized === ".."
  ) {
    throw new Error("Path must stay inside the content package.");
  }

  const [directory] = normalized.split("/");
  if (!directory) {
    throw new Error("Path is required.");
  }
  if (options?.writableOnly && !writableDirectories.has(directory)) {
    throw new Error("This path cannot be edited from the world editor.");
  }
  if (!options?.writableOnly && directory === "compiled") {
    return path.join(contentRoot, normalized);
  }
  if (!writableDirectories.has(directory)) {
    throw new Error("Unknown content directory.");
  }
  return path.join(contentRoot, normalized);
}

export async function listEditorFiles(): Promise<EditorFileEntry[]> {
  const groups = await Promise.all(
    fileGroups.map(async (group) => {
      const entries = await fs.readdir(path.join(contentRoot, group.dir));
      return entries
        .filter((entry) => entry.endsWith(".jsonc"))
        .sort((left, right) => left.localeCompare(right))
        .map<EditorFileEntry>((entry) => ({
          kind: group.kind,
          label: makeLabel(entry, group.suffix),
          relativePath: `${group.dir}/${entry}`,
        }));
    }),
  );
  return groups.flat();
}

export async function readEditorFile(
  relativePath: string,
): Promise<EditorFilePayload> {
  const absolutePath = resolveContentPath(relativePath);
  const source = await fs.readFile(absolutePath, "utf8");
  const stat = await fs.stat(absolutePath);
  const file = (await listEditorFiles()).find(
    (entry) => entry.relativePath === relativePath,
  );
  if (!file) {
    throw new Error("File not found.");
  }
  return {
    file,
    source,
    updatedAt: stat.mtime.toISOString(),
  };
}

export async function writeEditorFile(
  relativePath: string,
  source: string,
): Promise<EditorFilePayload> {
  const absolutePath = resolveContentPath(relativePath, { writableOnly: true });
  await fs.writeFile(absolutePath, source, "utf8");
  return readEditorFile(relativePath);
}

export async function deleteEditorFile(relativePath: string) {
  const absolutePath = resolveContentPath(relativePath, { writableOnly: true });
  await fs.unlink(absolutePath);
}

export async function readCompiledBundle(): Promise<CompiledContentBundle> {
  try {
    const source = await fs.readFile(compiledGraphPath, "utf8");
    const stat = await fs.stat(compiledGraphPath);
    const parsed = JSON.parse(source) as Partial<
      Omit<CompiledContentBundle, "compiledAt">
    >;
    return {
      maps: parsed.maps ?? [],
      prefabs: parsed.prefabs ?? [],
      worlds: parsed.worlds ?? [],
      unlocks: parsed.unlocks ?? [],
      characters: parsed.characters ?? [],
      scripts: parsed.scripts ?? [],
      compiledAt: stat.mtime.toISOString(),
    };
  } catch {
    return {
      compiledAt: null,
      maps: [],
      prefabs: [],
      worlds: [],
      unlocks: [],
      characters: [],
      scripts: [],
    };
  }
}
