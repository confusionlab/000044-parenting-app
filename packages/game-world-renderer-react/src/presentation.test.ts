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
    };

    expect(getObjectLabel(object)).toBe("Front Door");
  });

  it("resolves bound labels and color data from parameter values", () => {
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
            color: {
              kind: "parameter",
              key: "tree_color",
              valueType: "enum",
            },
          },
          width: 60,
          height: 80,
          text: null,
        },
        {
          type: "label",
          text: {
            kind: "parameter",
            key: "display_name",
            valueType: "text",
          },
          tone: "soft",
        },
      ],
      states: {},
      parameterValues: {
        displayName: "Big Tree",
        display_name: "Big Tree",
        tree_color: "#44aa66",
      },
      hiddenUntilUnlockId: null,
    };

    expect(getObjectLabel(object)).toBe("Big Tree");
    expect(getObjectColor(object)).toBe("#44aa66");
  });

  it("returns the resolved public URL for image sprites", () => {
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
            publicUrl: {
              kind: "parameter",
              key: "kite_art",
              valueType: "image",
            },
          },
          width: 72,
          height: 72,
          text: null,
        },
      ],
      states: {},
      parameterValues: {
        kite_art: "https://assets.example.com/sprites/kite.png",
      },
      hiddenUntilUnlockId: null,
    };

    expect(getObjectImageUrl(object)).toBe(
      "https://assets.example.com/sprites/kite.png",
    );
  });

  it("falls back to the object id when no label component resolves", () => {
    const object: ManifestObject = {
      id: "mystery_object",
      prefabId: "mystery",
      x: 0,
      y: 0,
      width: 72,
      height: 72,
      components: [],
      states: {},
      parameterValues: {
        display_name: "Ignored",
      },
      hiddenUntilUnlockId: null,
    };

    expect(getObjectLabel(object)).toBe("mystery_object");
  });
});
