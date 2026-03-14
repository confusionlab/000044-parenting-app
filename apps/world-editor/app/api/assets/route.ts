import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Direct asset uploads are disabled. Add files to packages/game-world-content/assets-source and click Sync assets.",
    },
    { status: 405 },
  );
}
