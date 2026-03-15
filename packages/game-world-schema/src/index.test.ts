import { describe, expect, it } from "vitest";

import {
  buildAssetDeliveryUrl,
  getWorldObjectCollisionBounds,
  getWorldObjectCollisionBoundsAtPosition,
  materializeCompiledWorldObject,
  prefabDefinitionSchema,
  worldDefinitionSchema,
} from "./index";
import { parseJsoncDocument } from "./jsonc";

describe("game world schema", () => {
  it("builds asset delivery URLs from fully qualified base URLs", () => {
    expect(
      buildAssetDeliveryUrl(
        "https://grow-assets.confusionlab.com",
        "characters/cat/base.png",
      ),
    ).toBe("https://grow-assets.confusionlab.com/characters/cat/base.png");
  });

  it("adds https to host-only asset base URLs", () => {
    expect(
      buildAssetDeliveryUrl(
        "grow-assets.confusionlab.com",
        "characters/cat/base.png",
      ),
    ).toBe("https://grow-assets.confusionlab.com/characters/cat/base.png");
  });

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
    expect(prefab.tags).toEqual([]);
    expect(prefab.components[0]?.type).toBe("interaction_hotspot");
  });

  it("parses prefab tags for authoring organization", () => {
    const prefab = parseJsoncDocument(
      `{
        "id": "door",
        "name": "Door",
        "defaultWidth": 120,
        "defaultHeight": 180,
        "tags": ["navigation", "progression", " doors "],
        "components": []
      }`,
      prefabDefinitionSchema,
    );

    expect(prefab.tags).toEqual(["navigation", "progression", "doors"]);
  });

  it("rejects fallback color and overlay text on image sprites", () => {
    expect(() =>
      parseJsoncDocument(
        `{
          "id": "photo_frame",
          "name": "Photo Frame",
          "defaultWidth": 120,
          "defaultHeight": 120,
          "components": [
            {
              "id": "sprite",
              "type": "sprite",
              "asset": {
                "assetKey": "objects/frame",
                "kind": "image",
                "color": "#ffeeaa"
              },
              "width": 120,
              "height": 120,
              "text": "Hello"
            }
          ]
        }`,
        prefabDefinitionSchema,
      ),
    ).toThrow("Image sprites cannot define a fallback color.");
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

  it("parses prefab interaction scripts with graph beats", () => {
    const prefab = parseJsoncDocument(
      `{
        "id": "fountain",
        "name": "Fountain",
        "defaultWidth": 180,
        "defaultHeight": 160,
        "components": [],
        "interactionScript": {
          "entryBeatId": "intro",
          "beats": [
            {
              "id": "intro",
              "type": "branch",
              "mode": "condition",
              "routes": [
                {
                  "id": "default_route",
                  "condition": { "type": "always" },
                  "nextBeatId": "wrap"
                }
              ]
            },
            {
              "id": "wrap",
              "type": "line",
              "text": "Hello {{childName}}",
              "nextBeatId": null
            }
          ]
        }
      }`,
      prefabDefinitionSchema,
    );

    expect(prefab.interactionScript?.entryBeatId).toBe("intro");
    expect(prefab.interactionScript?.beats[0]?.type).toBe("branch");
  });

  it("parses collision prefab components", () => {
    const prefab = parseJsoncDocument(
      `{
        "id": "tree",
        "name": "Tree",
        "defaultWidth": 120,
        "defaultHeight": 160,
        "components": [
          {
            "id": "collision",
            "type": "collision",
            "insetTop": 24,
            "insetRight": 12,
            "insetBottom": 8,
            "insetLeft": 10,
            "margin": 6
          }
        ]
      }`,
      prefabDefinitionSchema,
    );

    expect(prefab.components[0]).toMatchObject({
      type: "collision",
      insetTop: 24,
      insetRight: 12,
      insetBottom: 8,
      insetLeft: 10,
      margin: 6,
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
        {
          id: "collision",
          type: "collision",
          insetTop: {
            kind: "parameter",
            key: "collision_inset_top",
            valueType: "number",
          },
          insetRight: 8,
          insetBottom: 12,
          insetLeft: 4,
          margin: {
            kind: "parameter",
            key: "collision_margin",
            valueType: "number",
          },
        },
      ],
      parameterValues: {
        sticker_display_name: "Comet sticker",
        sticker_snap_to_path: false,
        sticker_path_target_x: 1885,
        collision_inset_top: 16,
        collision_margin: 10,
      },
    });

    const label = object.components.find(
      (component) => component.type === "label",
    );
    const draggable = object.components.find(
      (component) => component.type === "draggable",
    );
    const movementPath = object.components.find(
      (component) => component.type === "movement_path",
    );
    const collisionBounds = getWorldObjectCollisionBounds(object);

    expect(label?.type === "label" ? label.text : null).toBe("Comet sticker");
    expect(draggable?.type === "draggable" ? draggable.snapToPath : null).toBe(
      false,
    );
    expect(
      movementPath?.type === "movement_path"
        ? movementPath.points.find((point) => point.key === "glow")?.x
        : null,
    ).toBe(1885);
    expect(collisionBounds).toEqual({
      left: 0 + 4 - 10,
      top: 0 + 16 - 10,
      right: 144 - 8 + 10,
      bottom: 112 - 12 + 10,
    });
    expect(
      getWorldObjectCollisionBoundsAtPosition(object, { x: 220, y: 140 }),
    ).toEqual({
      left: 220 + 4 - 10,
      top: 140 + 16 - 10,
      right: 220 + 144 - 8 + 10,
      bottom: 140 + 112 - 12 + 10,
    });
  });
});
