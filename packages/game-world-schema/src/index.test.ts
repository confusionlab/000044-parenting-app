import { describe, expect, it } from "vitest";

import {
  materializeCompiledWorldObject,
  prefabDefinitionSchema,
  worldDefinitionSchema,
} from "./index";
import { parseJsoncDocument } from "./jsonc";

describe("game world schema", () => {
  it("parses JSONC authoring files", () => {
    const prefab = parseJsoncDocument(
      `{
        // a simple test prefab
        "id": "door",
        "name": "Door",
        "defaultWidth": 120,
        "defaultHeight": 180,
        "components": [{ "id": "hotspot", "type": "interaction_hotspot", "label": "Open" }]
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
            "components": [
              {
                "type": "behavior",
                "id": "enter",
                "trigger": { "type": "enter_world" },
                "actions": [{ "type": "set_state", "stateKey": "mood", "value": "entered" }]
              }
            ]
          }
        ]
      }`,
      worldDefinitionSchema,
    );

    expect(world.placements[0]?.components[0]?.type).toBe("behavior");
    const behavior = world.placements[0]?.components.find(
      (component) => component.type === "behavior",
    );
    expect(behavior?.actions[0]?.type).toBe("set_state");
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
            "id": "draggable",
            "type": "draggable",
            "axis": "x",
            "snapToPath": true
          },
          {
            "id": "path",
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

  it("materializes parameter bindings into concrete component values", () => {
    const object = materializeCompiledWorldObject({
      id: "parameter_sticker",
      prefabId: "parameter_sticker",
      x: 0,
      y: 0,
      width: 144,
      height: 112,
      components: [
        {
          id: "label",
          type: "label",
          text: {
            kind: "parameter",
            key: "sticker_display_name",
            valueType: "text",
          },
          tone: "soft",
        },
        {
          id: "draggable",
          type: "draggable",
          axis: "both",
          snapToPath: {
            kind: "parameter",
            key: "sticker_snap_to_path",
            valueType: "toggle",
          },
          pathObjectId: null,
        },
        {
          id: "path",
          type: "movement_path",
          points: [
            { key: "rest", x: 0, y: 0, label: null },
            {
              key: "glow",
              x: {
                kind: "parameter",
                key: "sticker_path_target_x",
                valueType: "number",
              },
              y: 10,
              label: null,
            },
          ],
        },
        {
          id: "sticker_state",
          type: "state_value",
          stateKey: "mode",
          value: "rest",
        },
      ],
      parameterValues: {
        sticker_display_name: "Comet sticker",
        sticker_snap_to_path: false,
        sticker_path_target_x: 1885,
      },
    });

    const label = object.components.find((component) => component.type === "label");
    const draggable = object.components.find(
      (component) => component.type === "draggable",
    );
    const movementPath = object.components.find(
      (component) => component.type === "movement_path",
    );

    expect(label?.type === "label" ? label.text : null).toBe("Comet sticker");
    expect(
      draggable?.type === "draggable" ? draggable.snapToPath : null,
    ).toBe(false);
    expect(
      movementPath?.type === "movement_path"
        ? movementPath.points.find((point) => point.key === "glow")?.x
        : null,
    ).toBe(1885);
  });
});
