import { NextResponse } from "next/server";

import {
  readAssetManifest,
  readManagedAssetCatalog,
  syncManagedAssets,
} from "@repo/game-world-content/assets";

export const runtime = "nodejs";

export async function POST() {
  try {
    const result = await syncManagedAssets();
    return NextResponse.json({
      assets: await readAssetManifest(),
      managedAssets: await readManagedAssetCatalog(),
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
