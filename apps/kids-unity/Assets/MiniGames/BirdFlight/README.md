# Bird Flight

Bird Flight now uses one scene plus prefab-authored levels.

## Authoring layout

- `Scenes/BirdFlight.unity`
  - mini-game shell, player, camera, UI, and level mount
- `Prefabs/Levels`
  - one prefab per playable level
- `Data/BirdFlightLevelCatalog.asset`
  - ordered list of level prefabs

## Edit a level

1. Open a prefab in `Prefabs/Levels`.
2. Move `SpawnPoint` to change the bird start.
3. Move or resize `Obstacle_*` objects to shape the path.
4. Move `Goal` to change the finish.
5. Update the `BirdFlightLevelDefinition` fields on the prefab root.

## Add a level

1. Duplicate an existing prefab in `Prefabs/Levels`.
2. Rename it and edit its layout.
3. Add the new prefab to `Data/BirdFlightLevelCatalog.asset` in the order you want.

## Important

`Grow > Rebuild Mini Game Demo` now only seeds the Bird Flight demo content if it is missing.
The scene, level prefabs, and catalog asset are the authored source of truth after that.
