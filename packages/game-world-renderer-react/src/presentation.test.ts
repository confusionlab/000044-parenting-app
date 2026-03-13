import { describe, expect, it } from "vitest";

import type { CompiledWorldManifest } from "@repo/game-world-schema";

import {
  getObjectColor,
  getObjectImageUrl,
  getObjectLabel,
} from "./presentation";

type ManifestObject = CompiledWorldManifest["objects"][number];

describe("game-world renderer presentation", () => {
  it("prefers explicit labels over fallback values", () => {
    const object: ManifestObject = {
      id: "door",
      prefabId: "door",
      x: 10,
      y: 20,
      width: 48,
      height: 48,
      components: [{ type: "label", text: "Front Door", tone: "soft" }],
      states: {},
      parameterValues: { fallbackText: "Ignored" },
      hiddenUntilUnlockId: null,
      logicRuleIds: [],
    };

    expect(getObjectLabel(object)).toBe("Front Door");
  });

  it("falls back to string parameters and sprite color data", () => {
    const object: ManifestObject = {
      id: "tree",
      prefabId: "tree",
      x: 0,
      y: 0,
      width: 60,
      height: 80,
      components: [
        {
          type: "sprite",
          asset: {
            assetKey: "tree-shape",
            kind: "shape",
            color: "#44aa66",
          },
          width: 60,
          height: 80,
          text: null,
        },
      ],
      states: {},
      parameterValues: {
        displayName: "Big Tree",
        isMagic: true,
      },
      hiddenUntilUnlockId: null,
      logicRuleIds: [],
    };

    expect(getObjectLabel(object)).toBe("Big Tree");
    expect(getObjectColor(object)).toBe("#44aa66");
  });

  it("returns the public URL for image sprites", () => {
    const object: ManifestObject = {
      id: "kite",
      prefabId: "kite",
      x: 0,
      y: 0,
      width: 72,
      height: 72,
      components: [
        {
          type: "sprite",
          asset: {
            assetKey: "kite_sprite",
            kind: "image",
            color: "#ddeeff",
            publicUrl: "https://assets.example.com/sprites/kite.png",
          },
          width: 72,
          height: 72,
          text: null,
        },
      ],
      states: {},
      parameterValues: {},
      hiddenUntilUnlockId: null,
      logicRuleIds: [],
    };

    expect(getObjectImageUrl(object)).toBe(
      "https://assets.example.com/sprites/kite.png",
    );
  });
});
