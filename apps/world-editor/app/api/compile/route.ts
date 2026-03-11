import { NextResponse } from "next/server";

import { compileAuthoringGraph } from "@repo/game-world-content/compile-content";

import { readCompiledBundle } from "../../../lib/content-files";

export const runtime = "nodejs";

export async function POST() {
  try {
    await compileAuthoringGraph();
    return NextResponse.json({
      ok: true,
      compiled: await readCompiledBundle(),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Compile failed." },
      { status: 500 },
    );
  }
}
