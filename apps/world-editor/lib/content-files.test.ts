import { describe, expect, it } from "vitest";

import { listEditorFiles, resolveContentPath } from "./content-files";

describe("content-files", () => {
  it("lists the authored content files", async () => {
    const files = await listEditorFiles();
    expect(files.some((file) => file.relativePath === "maps/storybook.map.jsonc")).toBe(true);
    expect(files.some((file) => file.relativePath === "prefabs/gate-sparkles.prefab.jsonc")).toBe(true);
    expect(files.some((file) => file.relativePath === "prefabs/world-controller.prefab.jsonc")).toBe(true);
    expect(files.some((file) => file.relativePath === "game-worlds/home-base.world.jsonc")).toBe(true);
    expect(files.some((file) => file.relativePath === "unlocks/world-unlocks.unlocks.jsonc")).toBe(true);
    expect(files.some((file) => file.relativePath === "characters/spark.character.jsonc")).toBe(true);
  });

  it("rejects path traversal outside the content package", () => {
    expect(() => resolveContentPath("../spec.md")).toThrow("Path must stay inside the content package.");
  });
});
