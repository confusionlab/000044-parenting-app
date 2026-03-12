import type {
  AssetManifestEntry,
  CompiledWorldManifest,
  LogicPackDefinition,
  MapDefinition,
  PrefabDefinition,
  ScriptPackDefinition,
} from "@repo/game-world-schema";

export type EditorFileKind = "map" | "prefab" | "logicPack" | "world" | "scriptPack";

export type EditorFileEntry = {
  kind: EditorFileKind;
  label: string;
  relativePath: string;
};

export type EditorFilePayload = {
  file: EditorFileEntry;
  source: string;
  updatedAt: string;
};

export type CompiledContentBundle = {
  compiledAt: string | null;
  maps: MapDefinition[];
  prefabs: PrefabDefinition[];
  logicPacks: LogicPackDefinition[];
  worlds: CompiledWorldManifest[];
  scriptPacks: ScriptPackDefinition[];
};

export type ContentIndexResponse = {
  files: EditorFileEntry[];
  compiled: CompiledContentBundle;
  assets: AssetManifestEntry[];
};

export type AssetUploadResponse = {
  asset: AssetManifestEntry;
};
