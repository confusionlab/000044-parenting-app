import { describe, expect, it } from "vitest";

import { parseJsoncDocument, prefabDefinitionSchema } from "./index";

describe("game world schema", () => {
  it("parses JSONC authoring files", () => {
    const prefab = parseJsoncDocument(
      `{
        // a simple test prefab
        "id": "door",
        "name": "Door",
        "defaultWidth": 120,
        "defaultHeight": 180,
        "components": [{ "type": "interaction_hotspot", "label": "Open" }]
      }`,
      prefabDefinitionSchema,
    );

    expect(prefab.id).toBe("door");
    expect(prefab.components[0]?.type).toBe("interaction_hotspot");
  });
});
