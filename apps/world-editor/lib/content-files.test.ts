import { afterEach, describe, expect, it } from "vitest";

import {
  deleteEditorFile,
  listEditorFiles,
  resolveContentPath,
  writeEditorFile,
} from "./content-files";

const cleanupPaths = new Set<string>();

afterEach(async () => {
  for (const relativePath of cleanupPaths) {
    try {
      await deleteEditorFile(relativePath);
    } catch {
      // Ignore cleanup failures for already-removed temp files.
    }
  }
  cleanupPaths.clear();
});

describe("content-files", () => {
  it("lists the authored content files", async () => {
    const files = await listEditorFiles();
    expect(
      files.some((file) => file.relativePath === "maps/storybook.map.jsonc"),
    ).toBe(true);
    expect(
      files.some(
        (file) => file.relativePath === "prefabs/gate-sparkles.prefab.jsonc",
      ),
    ).toBe(true);
    expect(
      files.some(
        (file) => file.relativePath === "prefabs/world-controller.prefab.jsonc",
      ),
    ).toBe(true);
    expect(
      files.some((file) => file.relativePath === "prefabs/desk.prefab.jsonc"),
    ).toBe(true);
    expect(
      files.some(
        (file) => file.relativePath === "game-worlds/home-base.world.jsonc",
      ),
    ).toBe(true);
    expect(
      files.some(
        (file) => file.relativePath === "unlocks/world-unlocks.unlocks.jsonc",
      ),
    ).toBe(true);
    expect(
      files.some(
        (file) => file.relativePath === "characters/spark.character.jsonc",
      ),
    ).toBe(true);
  });

  it("rejects path traversal outside the content package", () => {
    expect(() => resolveContentPath("../spec.md")).toThrow(
      "Path must stay inside the content package.",
    );
  });

  it("creates and deletes prefab files inside the content package", async () => {
    const prefabId = `test_prefab_${Date.now()}`;
    const relativePath = `prefabs/${prefabId.replaceAll("_", "-")}.prefab.jsonc`;
    cleanupPaths.add(relativePath);

    const payload = await writeEditorFile(
      relativePath,
      `${JSON.stringify(
        {
          id: prefabId,
          name: "Test Prefab",
          defaultWidth: 120,
          defaultHeight: 120,
          tags: [],
          components: [],
          parameters: [],
          interactionScript: null,
        },
        null,
        2,
      )}\n`,
    );

    expect(payload.file.kind).toBe("prefab");
    expect(payload.file.relativePath).toBe(relativePath);
    expect(payload.source).toContain(`"id": "${prefabId}"`);
    expect(
      (await listEditorFiles()).some(
        (file) => file.relativePath === relativePath,
      ),
    ).toBe(true);

    cleanupPaths.delete(relativePath);
    await deleteEditorFile(relativePath);

    expect(
      (await listEditorFiles()).some(
        (file) => file.relativePath === relativePath,
      ),
    ).toBe(false);
  });
});
