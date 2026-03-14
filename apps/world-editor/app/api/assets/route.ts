import { NextResponse } from "next/server";

import { upsertImageAsset } from "@repo/game-world-content/assets";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const assetKey = formData.get("assetKey");
    const file = formData.get("file");

    if (typeof assetKey !== "string" || !(file instanceof File)) {
      return NextResponse.json({ error: "assetKey and file are required." }, { status: 400 });
    }

    const asset = await upsertImageAsset({
      assetKey,
      fileName: file.name,
      contentType: file.type || null,
      body: Buffer.from(await file.arrayBuffer()),
    });

    return NextResponse.json({ asset });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not upload image asset." },
      { status: 400 },
    );
  }
}
