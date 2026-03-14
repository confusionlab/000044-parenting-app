import { describe, expect, it } from "vitest";

import type { AssetManifestEntry } from "@repo/game-world-schema";

import { mergeManagedImageEntries } from "./assets";

describe("asset sync helpers", () => {
  it("preserves authored non-image manifest entries while replacing managed images", () => {
    const existing: AssetManifestEntry[] = [
      {
        assetKey: "door_arch",
        kind: "shape",
        color: "#A2D2FF",
      },
      {
        assetKey: "lantern",
        kind: "image",
        color: null,
        publicUrl: "https://cdn.example.com/old-lantern.png",
        storageKey: "sprites/old-lantern.png",
        contentType: "image/png",
        uploadedAt: "2026-03-14T00:00:00.000Z",
      },
    ];

    const merged = mergeManagedImageEntries(existing, [
      {
        assetKey: "lantern",
        relativePath: "lantern.png",
        storageKey: "lantern.png",
        publicUrl: "https://cdn.example.com/lantern.png",
        contentType: "image/png",
        sha256: "abc123",
        size: 123,
        uploadedAt: "2026-03-15T00:00:00.000Z",
      },
      {
        assetKey: "audio/celebrate",
        relativePath: "audio/celebrate.mp3",
        storageKey: "audio/celebrate.mp3",
        publicUrl: "https://cdn.example.com/audio/celebrate.mp3",
        contentType: "audio/mpeg",
        sha256: "def456",
        size: 456,
        uploadedAt: "2026-03-15T00:00:00.000Z",
      },
    ]);

    expect(merged).toEqual([
      {
        assetKey: "door_arch",
        kind: "shape",
        color: "#A2D2FF",
      },
      {
        assetKey: "lantern",
        kind: "image",
        color: null,
        publicUrl: "https://cdn.example.com/lantern.png",
        storageKey: "lantern.png",
        contentType: "image/png",
        uploadedAt: "2026-03-15T00:00:00.000Z",
      },
    ]);
  });
});
