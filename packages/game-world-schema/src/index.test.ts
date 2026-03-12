import { describe, expect, it } from "vitest";

import { logicPackDefinitionSchema, parseJsoncDocument, prefabDefinitionSchema } from "./index";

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

  it("parses reusable logic packs", () => {
    const logicPack = parseJsoncDocument(
      `{
        "id": "core",
        "name": "Core rules",
        "rules": [
          {
            "id": "enter",
            "trigger": { "type": "enter_world" },
            "actions": [{ "type": "set_flag", "flagKey": "entered", "value": true }]
          }
        ]
      }`,
      logicPackDefinitionSchema,
    );

    expect(logicPack.rules[0]?.trigger.type).toBe("enter_world");
    expect(logicPack.rules[0]?.actions[0]?.type).toBe("set_flag");
  });

  it("parses draggable prefab components", () => {
    const prefab = parseJsoncDocument(
      `{
        "id": "cart",
        "name": "Cart",
        "defaultWidth": 120,
        "defaultHeight": 80,
        "components": [
          {
            "type": "draggable",
            "axis": "x",
            "snapToPath": true
          },
          {
            "type": "movement_path",
            "points": [{ "key": "dock", "x": 100, "y": 200 }]
          }
        ]
      }`,
      prefabDefinitionSchema,
    );

    expect(prefab.components[0]?.type).toBe("draggable");
    expect(prefab.components[0]).toMatchObject({
      axis: "x",
      snapToPath: true,
      pathObjectId: null,
    });
  });
});
