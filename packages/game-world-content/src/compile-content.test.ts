import { describe, expect, it } from "vitest";

import { compileAuthoringGraph } from "./compile-content";

describe("compileAuthoringGraph", () => {
  it("flattens prefabs into runtime manifests", async () => {
    const compiled = await compileAuthoringGraph();
    const home = compiled.worlds.find((world) => world.id === "home_base");
    const door = home?.objects.find((object) => object.id === "garden_door");

    expect(home?.objects.length).toBeGreaterThan(0);
    expect(door?.components.some((component) => component.type === "navigation_link")).toBe(true);
    expect(compiled.scriptPacks[0]?.characterId).toBe("spark");
  });
});
