import {
  materializeCompiledWorldObject,
  type CompiledWorldManifest,
  type MapDefinition,
} from "@repo/game-world-schema";

import { describe, expect, it } from "vitest";

import { compileAuthoringGraph, validateNavigationTargets, type CompiledContentBundle } from "./compile-content";

function createWorld(id: string, mapId: string, scopeType: "child" | "family_shared"): CompiledWorldManifest {
  return {
    id,
    mapId,
    name: id,
    contentRevision: `${id}_rev`,
    scopeType,
    width: 640,
    height: 480,
    background: {
      skyColor: "#DCEEFF",
      groundColor: "#F5F0E4",
      accentColor: "#F0BA62",
    },
    objects: [],
    navigation: [],
    entryMessageTag: "entry",
  };
}

function createBundle(maps: MapDefinition[], worlds: CompiledWorldManifest[]): CompiledContentBundle {
  return {
    maps,
    prefabs: [],
    worlds,
    characters: [],
    scripts: [],
  };
}

describe("compileAuthoringGraph", () => {
  it("flattens prefabs into runtime manifests", async () => {
    const compiled = await compileAuthoringGraph();
    const home = compiled.worlds.find((world) => world.id === "home_base");
    const door = home?.objects.find((object) => object.id === "garden_door");
    const demo = compiled.worlds.find((world) => world.id === "feature_playground");
    const lantern = demo?.objects.find((object) => object.id === "lantern");
    const sparkles = demo?.objects.find((object) => object.id === "gate_sparkles");
    const parameterSticker = demo?.objects.find(
      (object) => object.id === "parameter_sticker",
    );
    const resolvedSticker = parameterSticker
      ? materializeCompiledWorldObject(parameterSticker)
      : null;
    const resolvedFeatureSign = demo?.objects.find((object) => object.id === "feature_sign")
      ? materializeCompiledWorldObject(
          demo.objects.find((object) => object.id === "feature_sign")!,
        )
      : null;
    const resolvedQuestBoard = home?.objects.find((object) => object.id === "quest_board")
      ? materializeCompiledWorldObject(
          home.objects.find((object) => object.id === "quest_board")!,
        )
      : null;
    const sharedGarden = compiled.worlds.find((world) => world.id === "shared_garden");
    const resolvedFountain = sharedGarden?.objects.find(
      (object) => object.id === "main_fountain",
    )
      ? materializeCompiledWorldObject(
          sharedGarden.objects.find((object) => object.id === "main_fountain")!,
        )
      : null;
    const secretBanner = demo?.objects.find((object) => object.id === "secret_banner");

    expect(home?.objects.length).toBeGreaterThan(0);
    expect(door?.components.some((component) => component.type === "navigation_link")).toBe(true);
    expect(lantern?.components.some((component) => component.type === "behavior")).toBe(true);
    expect(
      demo?.objects
        .find((object) => object.id === "locked_gate")
        ?.components.some(
          (component) =>
            component.type === "behavior" &&
            component.trigger.type === "item_used",
        ),
    ).toBe(true);
    expect(
      demo?.objects.some((object) => object.id === "feature_controller"),
    ).toBe(true);
    expect(
      sparkles?.components.some((component) => component.type === "visibility_rule"),
    ).toBe(true);
    expect(parameterSticker?.parameterValues).toMatchObject({
      sticker_display_name: "Comet sticker",
      sticker_path_target_x: 1885,
      sticker_frame_color: "#DDF4FF",
      sticker_snap_to_path: false,
    });
    const stickerLabel = resolvedSticker?.components.find(
      (component) => component.type === "label",
    );
    const stickerSprite = resolvedSticker?.components.find(
      (component) => component.type === "sprite",
    );
    const stickerPath = resolvedSticker?.components.find(
      (component) => component.type === "movement_path",
    );
    const stickerDrag = resolvedSticker?.components.find(
      (component) => component.type === "draggable",
    );
    const featureSignLabel = resolvedFeatureSign?.components.find(
      (component) => component.type === "label",
    );
    const questBoardLabel = resolvedQuestBoard?.components.find(
      (component) => component.type === "label",
    );
    const fountainSprite = resolvedFountain?.components.find(
      (component) => component.type === "sprite",
    );

    expect(stickerLabel?.type === "label" ? stickerLabel.text : null).toBe(
      "Comet sticker",
    );
    expect(
      stickerSprite?.type === "sprite" ? stickerSprite.asset.color : null,
    ).toBe("#DDF4FF");
    expect(
      stickerSprite?.type === "sprite" ? stickerSprite.asset.assetKey : null,
    ).toBe("stickers/comet/base");
    expect(
      stickerPath?.type === "movement_path"
        ? stickerPath.points.find((point) => point.key === "glow")?.x
        : null,
    ).toBe(1885);
    expect(
      stickerDrag?.type === "draggable" ? stickerDrag.snapToPath : null,
    ).toBe(false);
    expect(
      featureSignLabel?.type === "label" ? featureSignLabel.text : null,
    ).toBe("Tap every object");
    expect(
      questBoardLabel?.type === "label" ? questBoardLabel.text : null,
    ).toBe("Cozy quests");
    expect(
      fountainSprite?.type === "sprite" ? fountainSprite.asset.color : null,
    ).toBe("#A8D8FF");
    expect(demo?.objects.find((object) => object.id === "cloud_cart")?.components.some((component) => component.type === "draggable")).toBe(true);
    expect(
      secretBanner?.components.some(
        (component) => component.type === "visibility_rule",
      ),
    ).toBe(false);
    expect(compiled.characters.some((character) => character.id === "spark")).toBe(
      true,
    );
    expect(compiled.scripts[0]?.id).toBe("main_character");
    expect(
      compiled.prefabs.find((prefab) => prefab.id === "music_box")?.interactionScript
        ?.entryBeatId,
    ).toBe("music_intro");
  });

  it("rejects duplicate map nodes for the same world", () => {
    const storybookMap: MapDefinition = {
      id: "storybook_map",
      name: "Storybook Map",
      initialWorldByScope: {
        child: "home_base",
        family_shared: "shared_garden",
      },
      nodes: [
        { id: "node_home_a", worldId: "home_base", label: "Home Base", x: 120, y: 120, scopeType: "child" },
        { id: "node_home_b", worldId: "home_base", label: "Home Base Copy", x: 320, y: 120, scopeType: "child" },
        { id: "node_shared", worldId: "shared_garden", label: "Shared Garden", x: 220, y: 320, scopeType: "family_shared" },
      ],
    };

    const bundle = createBundle(
      [storybookMap],
      [
        createWorld("home_base", "storybook_map", "child"),
        createWorld("shared_garden", "storybook_map", "family_shared"),
      ],
    );

    expect(() => validateNavigationTargets(bundle)).toThrow('Map "storybook_map" must include world "home_base" exactly once.');
  });

  it("rejects map nodes that point to a world from another map", () => {
    const storybookMap: MapDefinition = {
      id: "storybook_map",
      name: "Storybook Map",
      initialWorldByScope: {
        child: "home_base",
        family_shared: "shared_garden",
      },
      nodes: [
        { id: "node_home", worldId: "home_base", label: "Home Base", x: 120, y: 120, scopeType: "child" },
        { id: "node_shared", worldId: "shared_garden", label: "Shared Garden", x: 220, y: 320, scopeType: "family_shared" },
        { id: "node_bonus", worldId: "bonus_world", label: "Bonus", x: 420, y: 320, scopeType: "child" },
      ],
    };

    const bonusMap: MapDefinition = {
      id: "bonus_map",
      name: "Bonus Map",
      initialWorldByScope: {
        child: "bonus_world",
        family_shared: "bonus_world",
      },
      nodes: [{ id: "node_bonus_map", worldId: "bonus_world", label: "Bonus", x: 180, y: 180, scopeType: "child" }],
    };

    const bundle = createBundle(
      [storybookMap, bonusMap],
      [
        createWorld("home_base", "storybook_map", "child"),
        createWorld("shared_garden", "storybook_map", "family_shared"),
        createWorld("bonus_world", "bonus_map", "child"),
      ],
    );

    expect(() => validateNavigationTargets(bundle)).toThrow('Map "storybook_map" cannot include world "bonus_world" from map "bonus_map".');
  });
});
