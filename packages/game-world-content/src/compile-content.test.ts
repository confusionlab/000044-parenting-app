import { describe, expect, it } from "vitest";

import { compileAuthoringGraph } from "./compile-content";

describe("compileAuthoringGraph", () => {
  it("flattens prefabs into runtime manifests", async () => {
    const compiled = await compileAuthoringGraph();
    const home = compiled.worlds.find((world) => world.id === "home_base");
    const door = home?.objects.find((object) => object.id === "garden_door");
    const demo = compiled.worlds.find((world) => world.id === "feature_playground");

    expect(home?.objects.length).toBeGreaterThan(0);
    expect(door?.components.some((component) => component.type === "navigation_link")).toBe(true);
    expect(compiled.logicPacks.some((logicPack) => logicPack.id === "core_world")).toBe(true);
    expect(demo?.logicRules.some((rule) => rule.trigger.type === "item_used")).toBe(true);
    expect(demo?.objects.find((object) => object.id === "cloud_cart")?.components.some((component) => component.type === "draggable")).toBe(true);
    expect(compiled.scriptPacks[0]?.characterId).toBe("spark");
  });
});
