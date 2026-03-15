import { describe, expect, it } from "vitest";

import type {
  AssetManifestEntry,
  CompiledWorldManifest,
} from "@repo/game-world-schema";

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
      components: [
        { id: "label", type: "label", text: "Front Door", tone: "soft" },
      ],
      parameterValues: { fallbackText: "Ignored" },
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
          id: "sprite",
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
          id: "label",
          type: "label",
          text: {
            kind: "parameter",
            key: "display_name",
            valueType: "text",
          },
          tone: "soft",
        },
      ],
      parameterValues: {
        displayName: "Big Tree",
        display_name: "Big Tree",
        tree_color: "#44aa66",
      },
    };

    expect(getObjectLabel(object)).toBe("Big Tree");
    expect(getObjectColor(object)).toBe("#44aa66");
  });

  it("resolves image sprite URLs from the asset manifest", () => {
    const object: ManifestObject = {
      id: "kite",
      prefabId: "kite",
      x: 0,
      y: 0,
      width: 72,
      height: 72,
      components: [
        {
          id: "sprite",
          type: "sprite",
          asset: {
            assetKey: {
              kind: "parameter",
              key: "kite_art",
              valueType: "image",
            },
            kind: "image",
            color: null,
          },
          width: 72,
          height: 72,
          text: null,
        },
      ],
      parameterValues: {
        kite_art: "kite_sprite",
      },
    };
    const assetLookup = new Map<string, AssetManifestEntry>([
      [
        "kite_sprite",
        {
          assetKey: "kite_sprite",
          kind: "image",
          color: null,
          storageKey: "sprites/kite.png",
          contentType: "image/png",
          uploadedAt: "2026-03-14T00:00:00.000Z",
        },
      ],
    ]);

    expect(
      getObjectImageUrl(object, assetLookup, "https://assets.example.com"),
    ).toBe("https://assets.example.com/sprites/kite.png");
    expect(getObjectColor(object)).toBe("transparent");
  });

  it("uses direct runtime image URLs when no manifest asset exists", () => {
    const object = {
      id: "kite",
      prefabId: "kite",
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      components: [
        {
          id: "sprite",
          type: "sprite" as const,
          asset: {
            assetKey: {
              kind: "parameter" as const,
              key: "kite_image",
              valueType: "image" as const,
            },
            kind: "image" as const,
            color: null,
          },
          width: 100,
          height: 100,
          text: null,
        },
      ],
      parameterValues: {
        kite_image: "https://private.example.com/signed-kite.png",
      },
    };

    expect(
      getObjectImageUrl(object, new Map<string, AssetManifestEntry>(), null),
    ).toBe("https://private.example.com/signed-kite.png");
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
      parameterValues: {
        display_name: "Ignored",
      },
    };

    expect(getObjectLabel(object)).toBe("mystery_object");
  });
});
