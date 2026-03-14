import {
  DeleteObjectsCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import type { Dirent } from "node:fs";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  assetManifestEntrySchema,
  assetManifestSchema,
  type AssetManifestEntry,
} from "@repo/game-world-schema";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(currentDir, "..");
const assetSourceRoot = path.join(packageRoot, "assets-source");
const assetManifestPath = path.join(packageRoot, "manifests", "assets.manifest.json");
const assetCatalogPath = path.join(packageRoot, "manifests", "cdn-assets.manifest.json");

export type ManagedAssetCatalogEntry = {
  assetKey: string;
  relativePath: string;
  storageKey: string;
  publicUrl: string;
  contentType: string;
  sha256: string;
  size: number;
  uploadedAt: string;
};

type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicBaseUrl: string;
  assetPrefix: string;
};

type LocalManagedAsset = {
  relativePath: string;
  assetKey: string;
  storageKey: string;
  contentType: string;
  sha256: string;
  size: number;
  body: Buffer;
};

type UploadManagedImageAssetParams = {
  assetKey: string;
  fileName: string;
  contentType: string | null;
  body: Buffer;
};

type SyncManagedAssetsOptions = {
  dryRun?: boolean;
};

type SyncManagedAssetsResult = {
  uploaded: ManagedAssetCatalogEntry[];
  deletedStorageKeys: string[];
  catalog: ManagedAssetCatalogEntry[];
  imageManifestEntries: AssetManifestEntry[];
};

function hasConfiguredValue(value: string | undefined) {
  return Boolean(value && value.trim());
}

function normalizePathForManifest(value: string) {
  return value.split(path.sep).join("/");
}

function normalizeAssetPrefix(value: string | undefined) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) {
    return "";
  }
  return trimmed.replace(/^\/+|\/+$/g, "");
}

function buildPublicUrl(baseUrl: string, storageKey: string) {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return new URL(storageKey, base).toString();
}

function inferContentType(filePath: string) {
  switch (path.extname(filePath).toLowerCase()) {
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    case ".svg":
      return "image/svg+xml";
    case ".riv":
      return "application/octet-stream";
    case ".mp3":
      return "audio/mpeg";
    case ".wav":
      return "audio/wav";
    case ".ogg":
      return "audio/ogg";
    case ".json":
      return "application/json";
    default:
      return "application/octet-stream";
  }
}

function isImageContentType(contentType: string) {
  return contentType.startsWith("image/");
}

function createSha256(body: Buffer) {
  return createHash("sha256").update(body).digest("hex");
}

function toAssetKey(relativePath: string) {
  const normalized = normalizePathForManifest(relativePath);
  const extension = path.posix.extname(normalized);
  return extension ? normalized.slice(0, -extension.length) : normalized;
}

function toStorageKey(relativePath: string, assetPrefix: string) {
  const normalized = normalizePathForManifest(relativePath);
  return assetPrefix ? `${assetPrefix}/${normalized}` : normalized;
}

function normalizeUploadAssetKey(value: string) {
  const normalized = value
    .replace(/\\/g, "/")
    .split("/")
    .map((segment) =>
      segment
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, "_")
        .replace(/^_+|_+$/g, ""),
    )
    .filter(Boolean)
    .join("/");

  if (!normalized || normalized.includes("..")) {
    throw new Error("Asset key must be a safe relative path.");
  }

  return normalized;
}

function createR2Client(config: R2Config) {
  return new S3Client({
    region: "auto",
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

export function getAssetSourceRoot() {
  return assetSourceRoot;
}

export function readR2Config(): R2Config {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET;
  const publicBaseUrl = process.env.R2_PUBLIC_BASE_URL;

  if (
    !hasConfiguredValue(accountId) ||
    !hasConfiguredValue(accessKeyId) ||
    !hasConfiguredValue(secretAccessKey) ||
    !hasConfiguredValue(bucket) ||
    !hasConfiguredValue(publicBaseUrl)
  ) {
    throw new Error(
      "R2 is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, and R2_PUBLIC_BASE_URL.",
    );
  }

  return {
    accountId: accountId!.trim(),
    accessKeyId: accessKeyId!.trim(),
    secretAccessKey: secretAccessKey!.trim(),
    bucket: bucket!.trim(),
    publicBaseUrl: publicBaseUrl!.trim(),
    assetPrefix: normalizeAssetPrefix(process.env.R2_ASSET_PREFIX),
  };
}

export async function readAssetManifest(): Promise<AssetManifestEntry[]> {
  try {
    const source = await fs.readFile(assetManifestPath, "utf8");
    const parsed = JSON.parse(source) as unknown;
    return assetManifestSchema.parse(parsed);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

async function writeAssetManifest(entries: AssetManifestEntry[]) {
  const sortedEntries = [...entries].sort((left, right) =>
    left.assetKey.localeCompare(right.assetKey),
  );
  await fs.mkdir(path.dirname(assetManifestPath), { recursive: true });
  await fs.writeFile(
    assetManifestPath,
    `${JSON.stringify(sortedEntries, null, 2)}\n`,
    "utf8",
  );
}

async function readAssetCatalog(): Promise<ManagedAssetCatalogEntry[]> {
  try {
    const source = await fs.readFile(assetCatalogPath, "utf8");
    return JSON.parse(source) as ManagedAssetCatalogEntry[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

async function writeAssetCatalog(entries: ManagedAssetCatalogEntry[]) {
  const sortedEntries = [...entries].sort((left, right) =>
    left.relativePath.localeCompare(right.relativePath),
  );
  await fs.mkdir(path.dirname(assetCatalogPath), { recursive: true });
  await fs.writeFile(
    assetCatalogPath,
    `${JSON.stringify(sortedEntries, null, 2)}\n`,
    "utf8",
  );
}

async function collectAssetFiles(
  rootDir: string,
  assetPrefix: string,
  relativeDir = "",
): Promise<LocalManagedAsset[]> {
  let entries: Dirent[] = [];

  try {
    entries = await fs.readdir(path.join(rootDir, relativeDir), {
      withFileTypes: true,
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }

  const results: LocalManagedAsset[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith(".")) {
      continue;
    }

    const nextRelativePath = relativeDir
      ? path.join(relativeDir, entry.name)
      : entry.name;
    if (entry.isDirectory()) {
      results.push(
        ...(await collectAssetFiles(rootDir, assetPrefix, nextRelativePath)),
      );
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    const absolutePath = path.join(rootDir, nextRelativePath);
    const body = await fs.readFile(absolutePath);
    const relativePath = normalizePathForManifest(nextRelativePath);
    results.push({
      relativePath,
      assetKey: toAssetKey(relativePath),
      storageKey: toStorageKey(relativePath, assetPrefix),
      contentType: inferContentType(relativePath),
      sha256: createSha256(body),
      size: body.byteLength,
      body,
    });
  }

  return results.sort((left, right) =>
    left.relativePath.localeCompare(right.relativePath),
  );
}

export function mergeManagedImageEntries(
  existingEntries: AssetManifestEntry[],
  catalogEntries: ManagedAssetCatalogEntry[],
) {
  const managedImageKeys = new Set(
    catalogEntries
      .filter((entry) => isImageContentType(entry.contentType))
      .map((entry) => entry.assetKey),
  );

  const unmanagedEntries = existingEntries.filter(
    (entry) => !(entry.kind === "image" && managedImageKeys.has(entry.assetKey)),
  );

  const managedEntries = catalogEntries
    .filter((entry) => isImageContentType(entry.contentType))
    .map((entry) =>
      assetManifestEntrySchema.parse({
        assetKey: entry.assetKey,
        kind: "image",
        color: null,
        publicUrl: entry.publicUrl,
        storageKey: entry.storageKey,
        contentType: entry.contentType,
        uploadedAt: entry.uploadedAt,
      }),
    );

  return [...unmanagedEntries, ...managedEntries].sort((left, right) =>
    left.assetKey.localeCompare(right.assetKey),
  );
}

export async function syncManagedAssets(
  options: SyncManagedAssetsOptions = {},
): Promise<SyncManagedAssetsResult> {
  const config = readR2Config();
  const localAssets = await collectAssetFiles(assetSourceRoot, config.assetPrefix);
  const previousCatalog = await readAssetCatalog();
  const previousCatalogByRelativePath = new Map(
    previousCatalog.map((entry) => [entry.relativePath, entry]),
  );
  const localRelativePaths = new Set(localAssets.map((entry) => entry.relativePath));
  const deletedStorageKeys = previousCatalog
    .filter((entry) => !localRelativePaths.has(entry.relativePath))
    .map((entry) => entry.storageKey)
    .sort();
  const client = createR2Client(config);
  const uploaded: ManagedAssetCatalogEntry[] = [];
  const nextCatalog: ManagedAssetCatalogEntry[] = [];
  const now = new Date().toISOString();

  for (const asset of localAssets) {
    const previous = previousCatalogByRelativePath.get(asset.relativePath);
    const hasChanged =
      !previous ||
      previous.sha256 !== asset.sha256 ||
      previous.storageKey !== asset.storageKey ||
      previous.contentType !== asset.contentType;

    if (hasChanged && !options.dryRun) {
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: asset.storageKey,
          Body: asset.body,
          ContentType: asset.contentType,
          CacheControl: "public, max-age=31536000, immutable",
        }),
      );
    }

    const entry: ManagedAssetCatalogEntry = {
      assetKey: asset.assetKey,
      relativePath: asset.relativePath,
      storageKey: asset.storageKey,
      publicUrl: buildPublicUrl(config.publicBaseUrl, asset.storageKey),
      contentType: asset.contentType,
      sha256: asset.sha256,
      size: asset.size,
      uploadedAt: hasChanged ? now : (previous?.uploadedAt ?? now),
    };
    nextCatalog.push(entry);
    if (hasChanged) {
      uploaded.push(entry);
    }
  }

  if (deletedStorageKeys.length && !options.dryRun) {
    await client.send(
      new DeleteObjectsCommand({
        Bucket: config.bucket,
        Delete: {
          Objects: deletedStorageKeys.map((storageKey) => ({ Key: storageKey })),
          Quiet: true,
        },
      }),
    );
  }

  const existingManifest = await readAssetManifest();
  const removableImageKeys = new Set(
    previousCatalog
      .filter((entry) => isImageContentType(entry.contentType))
      .map((entry) => entry.assetKey),
  );
  for (const entry of nextCatalog) {
    if (isImageContentType(entry.contentType)) {
      removableImageKeys.add(entry.assetKey);
    }
  }

  const preservedManifestEntries = existingManifest.filter(
    (entry) => !(entry.kind === "image" && removableImageKeys.has(entry.assetKey)),
  );
  const nextManifest = mergeManagedImageEntries(
    preservedManifestEntries,
    nextCatalog,
  );

  if (!options.dryRun) {
    await writeAssetCatalog(nextCatalog);
    await writeAssetManifest(nextManifest);
  }

  return {
    uploaded,
    deletedStorageKeys,
    catalog: nextCatalog,
    imageManifestEntries: nextManifest.filter((entry) => entry.kind === "image"),
  };
}

export async function upsertImageAsset(
  params: UploadManagedImageAssetParams,
): Promise<AssetManifestEntry> {
  const assetKey = normalizeUploadAssetKey(params.assetKey);
  const extension = path.extname(params.fileName).toLowerCase();
  const contentType =
    params.contentType?.trim() || inferContentType(params.fileName);

  if (!isImageContentType(contentType)) {
    throw new Error("Only image uploads are supported for sprite assets.");
  }
  if (!extension) {
    throw new Error("Uploaded image must include a file extension.");
  }

  const absolutePath = path.join(assetSourceRoot, `${assetKey}${extension}`);
  const directory = path.dirname(absolutePath);
  await fs.mkdir(directory, { recursive: true });

  const siblingEntries = await fs.readdir(directory, { withFileTypes: true }).catch(
    (error: NodeJS.ErrnoException) =>
      error.code === "ENOENT" ? [] : Promise.reject(error),
  );
  const expectedBaseName = path.basename(assetKey);
  await Promise.all(
    siblingEntries.flatMap((entry) => {
      if (!entry.isFile()) {
        return [];
      }
      const fullPath = path.join(directory, entry.name);
      const parsed = path.parse(entry.name);
      if (parsed.name !== expectedBaseName || fullPath === absolutePath) {
        return [];
      }
      return [fs.rm(fullPath)];
    }),
  );

  await fs.writeFile(absolutePath, params.body);
  const result = await syncManagedAssets();
  const asset = result.imageManifestEntries.find((entry) => entry.assetKey === assetKey);
  if (!asset) {
    throw new Error("Image asset synced, but manifest entry was not generated.");
  }
  return asset;
}
