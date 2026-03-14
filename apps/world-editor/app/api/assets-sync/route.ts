import { NextResponse } from "next/server";

import {
  readAssetManifest,
  readManagedAssetCatalog,
  syncManagedAssets,
} from "@repo/game-world-content/assets";

export const runtime = "nodejs";

function readAssetBaseUrl() {
  const value = process.env.GAME_WORLD_ASSET_BASE_URL;
  return value && value.trim().length > 0 ? value.trim() : null;
}

export async function POST() {
  try {
    const result = await syncManagedAssets();
    return NextResponse.json({
      assets: await readAssetManifest(),
      managedAssets: await readManagedAssetCatalog(),
      assetBaseUrl: readAssetBaseUrl(),
      uploadedCount: result.uploaded.length,
      deletedCount: result.deletedStorageKeys.length,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not sync assets." },
      { status: 400 },
    );
  }
}
