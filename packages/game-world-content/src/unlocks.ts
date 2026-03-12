import type { UnlockDefinition } from "../../domain/src/index";

export const unlockDefinitions: UnlockDefinition[] = [
  {
    id: "unlock_garden_lantern",
    name: "Garden lantern",
    sizeClass: "small",
    theme: "home",
    worldId: "home_base",
    objectId: "lantern_unlock",
    narrativeCopy: "A lantern now twinkles beside the house.",
  },
  {
    id: "unlock_garden_banner",
    name: "Garden banner",
    sizeClass: "small",
    theme: "garden",
    worldId: "shared_garden",
    objectId: "main_fountain",
    narrativeCopy: "The family garden gets a brave little banner.",
  },
  {
    id: "unlock_cloud_boat",
    name: "Cloud boat",
    sizeClass: "medium",
    theme: "sky",
    worldId: "shared_garden",
    objectId: null,
    narrativeCopy: "A fluffy cloud boat appears above the garden.",
  },
  {
    id: "unlock_playground_slide",
    name: "Playground slide",
    sizeClass: "large",
    theme: "play",
    worldId: "shared_garden",
    objectId: null,
    narrativeCopy: "A bright new slide curls into the family world.",
  },
  {
    id: "unlock_demo_statue",
    name: "Demo statue",
    sizeClass: "small",
    theme: "lab",
    worldId: "feature_playground",
    objectId: "unlock_statue",
    narrativeCopy: "The feature lab statue appears so you can test unlock-bound objects.",
  },
];
