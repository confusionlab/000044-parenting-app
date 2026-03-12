import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  assetManifestEntrySchema,
  assetManifestSchema,
  type AssetManifestEntry,
} from "@repo/game-world-schema";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(currentDir, "../../..");
const contentRoot = path.join(repoRoot, "packages", "game-world-content");
const assetManifestPath = path.join(contentRoot, "manifests", "assets.manifest.json");

type UploadImageAssetParams = {
  assetKey: string;
  fileName: string;
  contentType: string | null;
  body: Buffer;
};

type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicBaseUrl: string;
};

function hasConfiguredValue(value: string | undefined) {
  return Boolean(value && value.trim());
}

function readR2Config(): R2Config {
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
  };
}

function slugifyAssetKey(value: string) {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return normalized || "sprite_asset";
}

function inferExtension(fileName: string) {
  const extension = path.extname(fileName).toLowerCase();
  return extension === "." ? "" : extension;
}

function inferContentType(extension: string, fallback: string | null) {
  if (fallback) {
    return fallback;
  }

  switch (extension) {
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
    default:
      return "application/octet-stream";
  }
}

function buildPublicUrl(baseUrl: string, storageKey: string) {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return new URL(storageKey, base).toString();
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
  const sortedEntries = [...entries].sort((left, right) => left.assetKey.localeCompare(right.assetKey));
  await fs.mkdir(path.dirname(assetManifestPath), { recursive: true });
  await fs.writeFile(assetManifestPath, `${JSON.stringify(sortedEntries, null, 2)}\n`, "utf8");
}

export async function upsertImageAsset(params: UploadImageAssetParams): Promise<AssetManifestEntry> {
  const assetKey = slugifyAssetKey(params.assetKey || path.basename(params.fileName, path.extname(params.fileName)));
  const extension = inferExtension(params.fileName);
  const contentType = inferContentType(extension, params.contentType);

  if (!contentType.startsWith("image/")) {
    throw new Error("Only image uploads are supported for sprite assets.");
  }

  const config = readR2Config();
  const storageKey = `sprites/${assetKey}${extension}`;

  const client = new S3Client({
    region: "auto",
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  await client.send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: storageKey,
      Body: params.body,
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );

  const nextEntry = assetManifestEntrySchema.parse({
    assetKey,
    kind: "image",
    publicUrl: buildPublicUrl(config.publicBaseUrl, storageKey),
    storageKey,
    contentType,
    uploadedAt: new Date().toISOString(),
  });

  const manifest = await readAssetManifest();
  const nextManifest = [
    ...manifest.filter((entry) => entry.assetKey !== assetKey),
    nextEntry,
  ];
  await writeAssetManifest(nextManifest);

  return nextEntry;
}
