import { NextResponse } from "next/server";

import {
  readAssetManifest,
  readManagedAssetCatalog,
} from "@repo/game-world-content/assets";
import {
  deleteEditorFile,
  listEditorFiles,
  readCompiledBundle,
  readEditorFile,
  writeEditorFile,
} from "../../../lib/content-files";

export const runtime = "nodejs";

function readAssetBaseUrl() {
  const value = process.env.GAME_WORLD_ASSET_BASE_URL;
  return value && value.trim().length > 0 ? value.trim() : null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const relativePath = url.searchParams.get("path");

  try {
    if (relativePath) {
      return NextResponse.json(await readEditorFile(relativePath));
    }

    return NextResponse.json({
      files: await listEditorFiles(),
      compiled: await readCompiledBundle(),
      assets: await readAssetManifest(),
      managedAssets: await readManagedAssetCatalog(),
      assetBaseUrl: readAssetBaseUrl(),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Could not load content.",
      },
      { status: 400 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { path?: string; source?: string };
    if (!body.path || typeof body.source !== "string") {
      return NextResponse.json(
        { error: "path and source are required." },
        { status: 400 },
      );
    }
    return NextResponse.json(await writeEditorFile(body.path, body.source));
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Could not save content.",
      },
      { status: 400 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const body = (await request.json()) as { path?: string };
    if (!body.path) {
      return NextResponse.json({ error: "path is required." }, { status: 400 });
    }
    await deleteEditorFile(body.path);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Could not delete content.",
      },
      { status: 400 },
    );
  }
}
