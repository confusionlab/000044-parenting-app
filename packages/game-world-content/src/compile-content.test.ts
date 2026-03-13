import type { CompiledWorldManifest, MapDefinition } from "@repo/game-world-schema";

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
    logicRules: [],
    entryMessageTag: "entry",
  };
}

function createBundle(maps: MapDefinition[], worlds: CompiledWorldManifest[]): CompiledContentBundle {
  return {
    maps,
    prefabs: [],
    worlds,
    scriptPacks: [],
  };
}

describe("compileAuthoringGraph", () => {
  it("flattens prefabs into runtime manifests", async () => {
    const compiled = await compileAuthoringGraph();
    const home = compiled.worlds.find((world) => world.id === "home_base");
    const door = home?.objects.find((object) => object.id === "garden_door");
    const lantern = home?.objects.find((object) => object.id === "lantern_unlock");
    const demo = compiled.worlds.find((world) => world.id === "feature_playground");
    const sparkles = demo?.objects.find((object) => object.id === "gate_sparkles");
    const parameterSticker = demo?.objects.find(
      (object) => object.id === "parameter_sticker",
    );

    expect(home?.objects.length).toBeGreaterThan(0);
    expect(door?.components.some((component) => component.type === "navigation_link")).toBe(true);
    expect(lantern?.components.some((component) => component.type === "behavior")).toBe(true);
    expect(demo?.logicRules.some((rule) => rule.trigger.type === "item_used")).toBe(true);
    expect(
      demo?.objects.some((object) => object.id === "feature_controller"),
    ).toBe(true);
    expect(
      sparkles?.components.some((component) => component.type === "visibility_rule"),
    ).toBe(true);
    expect(parameterSticker?.parameterValues).toMatchObject({
      display_name: "Comet sticker",
      sticker_art: "storybook://comet-sticker",
      sparkle_mode: false,
    });
    expect(demo?.objects.find((object) => object.id === "cloud_cart")?.components.some((component) => component.type === "draggable")).toBe(true);
    expect(compiled.scriptPacks[0]?.characterId).toBe("spark");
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
