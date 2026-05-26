# Grow Kids Unity Project

This Unity project is the child runtime.

## Folder structure

The Unity project is now organized around ownership:

- `Assets/Characters`
  - character-specific prefabs, sprites, and character-only assets
- `Assets/Worlds`
  - authored world scenes and world-specific materials, prefabs, and resources
- `Assets/MiniGames`
  - one folder per mini game with that game's scenes, scripts, materials, prefabs, and future animations/audio
- `Assets/Shared`
  - shared fonts, bootstrap scene, screenshots, and Unity editor helpers
- `unity-packages/com.confusionlab.grow.runtime/Runtime/Core`
  - cross-project runtime systems such as bootstrapping, local state, native bridge, and snapshot access
- `unity-packages/com.confusionlab.grow.runtime/Runtime/Characters`
  - reusable character runtime components
- `unity-packages/com.confusionlab.grow.runtime/Runtime/World`
  - reusable world runtime components
- `unity-packages/com.confusionlab.grow.runtime/Runtime/MiniGames/Core`
  - reusable mini-game runtime components

Rule of thumb:

- keep feature-owned assets with the feature
- keep reusable runtime logic in the shared runtime package
- do not use `Assets/UI` or `Assets/UI Toolkit`; those legacy folders are no longer part of the project structure

## Current scenes

- `Assets/Shared/Scenes/Bootstrap.unity`
  - persistent runtime bridge/bootstrap scene
  - loads the main hub scene
- `Assets/Worlds/Beach/Scenes/Beach.unity`
  - current mini-game hub world
  - contains two tappable portal objects
- `Assets/MiniGames/BirdFlight/Scenes/BirdFlight.unity`
  - flying mini game scene shell
  - loads prefab-authored levels from its level catalog
- `Assets/MiniGames/SandCastleBuilder/Scenes/SandCastleBuilder.unity`
  - builder mini game with local save support
- `Assets/Worlds/ToyBox/Scenes/ToyBoxDemo.unity`
  - older sandbox world scene still available for iteration

## Runtime data

The native shell writes the live child bootstrap snapshot to disk, and Unity exposes it through `ConfusionLab.Grow.Runtime.SnapshotStore`.

Use `SnapshotStore.Instance` from runtime scripts to read:

- unlocks
- balances
- active, queued, completed, and canceled quests
- selected character and other parent-configured values
- ticket and action availability
- synced child and family config/state coming from Convex

For local device persistence that should stay on one install, use `ConfusionLab.Grow.Runtime.LocalWorldStateStore`.

Use `LocalWorldStateStore.Instance` for things like:

- dragged prop positions
- local toy-world state
- lightweight scene inventory state
- mini-game save data that should not sync to the backend

That local state lives under `Application.persistentDataPath/grow-local-state/...`.

## Reusable systems

Shared world and mini-game building blocks live in the runtime package, including:

- `UnlockGate`
- `WorldStateBool`
- `PersistedPosition2D`
- `TapInteractable`
- `Draggable2D`
- `CharacterMover2D`
- `TapToMoveSurface`
- `CharacterSpawnPoint`
- `PersistentMainCharacterBootstrap`
- `MiniGameSessionManager`
- `MiniGameScenePortal`
- `MiniGameReturnButton`
- `MiniGameStateStore`

Game-specific demo scripts now live with their mini games:

- `Assets/MiniGames/BirdFlight/Scripts`
- `Assets/MiniGames/SandCastleBuilder/Scripts`

Level-based mini games should follow this pattern:

- one Unity scene per mini game
- one prefab per hand-authored level
- one catalog asset that defines level order for that mini game

The Bird Flight demo now uses:

- `Assets/MiniGames/BirdFlight/Scenes/BirdFlight.unity`
- `Assets/MiniGames/BirdFlight/Prefabs/Levels`
- `Assets/MiniGames/BirdFlight/Data/BirdFlightLevelCatalog.asset`

Those Bird Flight assets are now the authored source of truth.
`Grow > Rebuild Mini Game Demo` only seeds the default Bird Flight content if it is missing.

Recommended usage:

- author worlds and mini games directly in scenes, prefabs, and serialized assets
- keep gameplay-specific scripts beside the feature they belong to
- use `MiniGameScenePortal`, `MiniGameSessionManager`, and `MiniGameStateStore` as the base pattern for isolated mini games
- use `SnapshotStore.Instance` when runtime behavior needs backend-backed child state
- use `LocalWorldStateStore.Instance` when persistence should stay local to the device

## Running in the Unity Editor

For normal Unity iteration:

1. Open `apps/kids-unity` in Unity Hub using the version from `ProjectSettings/ProjectVersion.txt`.
2. Run `Grow > Seed Demo Bootstrap` if you want local child data while playing in the editor.
3. Open `Assets/Shared/Scenes/Bootstrap.unity`.
4. Press Play.

Helpful editor utilities:

- `Grow > Seed Demo Bootstrap`
- `Grow > Clear Demo Bootstrap`
- `Grow > Clear Local World State`
- `Grow > Open Persistent Data Folder`
- `Grow > Export Authored Manifest`
- `Grow > Rebuild Mini Game Demo`

`Clear Demo Bootstrap` removes the seeded child snapshot used to simulate Clerk and Convex data in the editor.
`Clear Local World State` removes device-local persistence.

## Authored content

Authored content now lives in Unity:

- `Assets/Worlds/Shared/Resources/Grow/AuthoredManifestCatalog.asset`
- `Assets/Worlds/Shared/Resources/Grow/narrative_main_*.json`
- `Assets/Worlds/Shared/Resources/Grow/narrative_prefab_*.json`

Run `Grow > Export Authored Manifest` after updating the authored catalog so the backend and parent apps can read the generated manifest in `packages/game-world-content/src/generated.ts`.

## Characters

Character setup is:

- shared structure in `Assets/Characters/Base/CharacterBase.prefab`
- character-specific prefabs in `Assets/Characters/*`
- bootstrap-owned character loader in `Assets/Shared/Scenes/Bootstrap.unity` via `PersistentMainCharacterBootstrap`
- scene-authored spawn markers in world scenes such as `Assets/Worlds/ToyBox/Scenes/ToyBoxDemo.unity` via `CharacterSpawnPoint`

The demo currently ships with `cat`, backed by:

- `Assets/Characters/Cat/CatCharacter.prefab`
- `Assets/Characters/Cat/base.png`

To add another character, create another prefab under `Assets/Characters/<Name>/` and map its `characterId` in `PersistentMainCharacterBootstrap` on `Assets/Shared/Scenes/Bootstrap.unity`.

## Export the iOS library

```bash
pnpm --filter @repo/kids-unity export:ios
```

Set `UNITY_BIN` if your Unity install is in a non-default location.

The export pipeline copies Unity output into `apps/kids-native-shell/Vendor/Unity`.
