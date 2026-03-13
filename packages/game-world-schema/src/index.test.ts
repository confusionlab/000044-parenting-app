import { describe, expect, it } from "vitest";

import {
  parseJsoncDocument,
  prefabDefinitionSchema,
  worldDefinitionSchema,
} from "./index";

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

  it("parses behavior components attached to objects", () => {
    const world = parseJsoncDocument(
      `{
        "id": "cozy_room",
        "mapId": "storybook_map",
        "name": "Cozy Room",
        "scopeType": "child",
        "width": 640,
        "height": 480,
        "background": {
          "skyColor": "#fff",
          "groundColor": "#eee",
          "accentColor": "#ddd"
        },
        "placements": [
          {
            "id": "room_controller",
            "prefabId": "world_controller",
            "x": 0,
            "y": 0,
            "parameterValues": {},
            "overrides": {
              "label": "Room controller",
              "targetWorldId": null,
              "hiddenUntilUnlockId": null
            },
            "components": [
              {
                "type": "behavior",
                "id": "enter",
                "trigger": { "type": "enter_world" },
                "actions": [{ "type": "set_flag", "flagKey": "entered", "value": true }]
              }
            ]
          }
        ]
      }`,
      worldDefinitionSchema,
    );

    expect(world.placements[0]?.components[0]?.type).toBe("behavior");
    expect(world.placements[0]?.components[0]?.actions[0]?.type).toBe(
      "set_flag",
    );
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
