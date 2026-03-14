import type {
  AssetManifestEntry,
  CharacterDefinition,
  CompiledWorldManifest,
  MainCharacterScriptDefinition,
  MapDefinition,
  PrefabDefinition,
} from "@repo/game-world-schema";

export type EditorFileKind =
  | "map"
  | "prefab"
  | "world"
  | "character"
  | "script";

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
  worlds: CompiledWorldManifest[];
  characters: CharacterDefinition[];
  scripts: MainCharacterScriptDefinition[];
};

export type ContentIndexResponse = {
  files: EditorFileEntry[];
  compiled: CompiledContentBundle;
  assets: AssetManifestEntry[];
  managedAssets: ManagedAssetCatalogEntry[];
  assetBaseUrl: string | null;
};

export type ManagedAssetCatalogEntry = {
  assetKey: string;
  relativePath: string;
  storageKey: string;
  contentType: string;
  sha256: string;
  size: number;
  uploadedAt: string;
};

export type AssetSyncResponse = {
  assets: AssetManifestEntry[];
  managedAssets: ManagedAssetCatalogEntry[];
  assetBaseUrl: string | null;
  uploadedCount: number;
  deletedCount: number;
};
