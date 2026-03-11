import { describe, expect, it } from "vitest";

import type { CompiledWorldManifest } from "@repo/game-world-schema";

import { getObjectColor, getObjectLabel } from "./presentation";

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
      slotValues: { fallbackText: "Ignored" },
      hiddenUntilUnlockId: null,
      logicRuleIds: [],
    };

    expect(getObjectLabel(object)).toBe("Front Door");
  });

  it("falls back to string slots and sprite color data", () => {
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
      slotValues: {
        displayName: "Big Tree",
        isMagic: true,
      },
      hiddenUntilUnlockId: null,
      logicRuleIds: [],
    };

    expect(getObjectLabel(object)).toBe("Big Tree");
    expect(getObjectColor(object)).toBe("#44aa66");
  });
});
