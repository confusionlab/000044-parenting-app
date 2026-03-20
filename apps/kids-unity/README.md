# Grow Kids Unity Project

This Unity project is the child runtime.

## Current setup

- Unity version is pinned in `ProjectSettings/ProjectVersion.txt`.
- Static product assets, prefabs, scenes, and small world-facing child HUD elements should live in Unity.
- The Unity runtime owns the world, the floating `Map` button, and in-world dialog overlays.
- The detached full-screen `Menu` surface now lives in the iOS shell as a React Native brownfield screen.
- The iOS shell stays focused on auth, session, Convex, runtime switching, and launching Unity.
- Shared runtime/editor code lives in the local UPM package at:

```text
unity-packages/com.confusionlab.grow.runtime
```

- iOS export is copied into:
  The export pipeline builds a real device `UnityFramework.framework` from Unity's generated Xcode project and copies it, along with `Data/`, into:

```text
apps/kids-native-shell/Vendor/Unity
```

## Export the iOS library

```bash
pnpm --filter @repo/kids-unity export:ios
```

Set `UNITY_BIN` if your Unity LTS install is in a non-default location.

## Runtime data inside Unity

The native child shell writes the live child bootstrap snapshot to disk, and Unity exposes it through:

```text
ConfusionLab.Grow.Runtime.SnapshotStore
```

Use `SnapshotStore.Instance` from world scripts to:

- check unlocks
- read balances
- read active, queued, completed, and canceled quests
- read selected character and other parent-configured values
- inspect ticket and action availability
- read synced child and family config/state that should come from Convex
- submit ticket requests
- submit action-credit requests

`SnapshotStore` is the read-only live player/config layer. Static product content stays Unity-authored.
Quest lifecycle is editable in Convex, but quest progress is derived from logged family history on the backend and should not be recalculated or persisted by Unity.

For toy-world persistence that should stay on a single device, use:

```text
ConfusionLab.Grow.Runtime.LocalWorldStateStore
```

Use `LocalWorldStateStore.Instance` for per-device state such as:

- dragged prop positions
- lamp toggles
- local room clutter
- lightweight scene inventory state

That local state lives under `Application.persistentDataPath/grow-local-state/...` and does not sync back to Convex.

## World-building primitives

The local UPM runtime package now includes the first reusable world-building components:

- `UnlockGate`
  - show or hide referenced world objects based on an unlock id from Convex
- `WorldStateBool`
  - bind a persisted boolean in device-local world state and toggle it from Unity
- `PersistedPosition2D`
  - restore and save a 2D transform position into device-local world state
- `TapInteractable`
  - simple tap/click interaction hook for world objects
- `Draggable2D`
  - simple drag behavior for 2D world objects
- `CharacterMover2D`
  - tap-to-move controller with bouncy jump motion and persisted settle position
- `TapToMoveSurface`
  - background/world surface that routes empty-ground taps to the active character
- `CharacterSpawnPoint`
  - scene marker that defines where the reusable main character should appear and which world-state keys and bounds it should use
- `PersistentMainCharacterBootstrap`
  - bootstrap-owned loader that instantiates the selected character prefab once and repositions it per scene
- `MiniGameSessionManager`
  - lightweight scene-to-scene mini-game session and result boundary
- `MiniGameScenePortal`
  - tap/click portal that launches an isolated mini-game scene
- `MiniGameReturnButton`
  - reusable UI button that returns to the scene that launched the mini game
- `MiniGameStateStore`
  - generic per-mini-game local persistence wrapper on top of `LocalWorldStateStore`
- `BirdFlightLevelDefinition`
  - scene-authored level root for hand-built obstacle layouts
- `BirdFlightGameController`
  - reusable controller for the demo flying game with multiple authored levels
- `SandCastleBuilderController`
  - persistent builder-toy controller that saves custom layouts locally

`TapInteractable` and `Draggable2D` expect the object to have a collider so Unity can hit-test touches.

Recommended usage:

- put static art, prefabs, scenes, and authored object behavior in Unity
- use `UnlockGate` to gate authored objects with backend unlock ids
- use `WorldStateBool`, `PersistedPosition2D`, collectibles, and inventory for lightweight device-local toy-world state
- use `MiniGameScenePortal`, `MiniGameSessionManager`, and `MiniGameStateStore` as the base pattern for isolated mini games
- author level-based mini games directly in scene roots with `BirdFlightLevelDefinition`-style scene structure
- author builder toys around reusable prefabs plus `MiniGameStateStore` instead of bespoke JSON files
- use `SnapshotStore.Instance` directly from custom scripts when a prefab needs richer data than the stock components expose
- use `LocalWorldStateStore.Instance` when the state is nice to keep on this iPad but okay to lose on reinstall/device change

The native shell now pushes live bootstrap updates and runtime error messages into Unity while the game is running, so parent-side config, unlocks, balances, and character changes can update without restarting the app.

The old UI Toolkit overlay has been removed. Unity now builds only a small non-Toolkit world HUD for `Map` and dialog, and the `Menu` button emits a native bridge intent so the iOS shell can pause Unity and present the React Native menu using the same live Convex-backed snapshot.

## Running in the Unity Editor

For normal Unity-side iteration:

1. Open `apps/kids-unity` in Unity Hub using the version from `ProjectSettings/ProjectVersion.txt`.
2. Run `Grow > Seed Demo Bootstrap` if you want local child data while playing in the editor.
3. Open `Assets/Scenes/Bootstrap.unity`.
4. Press Play.

That flow gives the editor a local bootstrap snapshot in `Application.persistentDataPath/grow-bridge/unity-bootstrap.json`, so the demo scene can use:

- child profile data
- unlock ids
- balances
- synced Convex snapshot data
- local device toy-world persistence
- inventory-backed toy interactions
- the cat base sprite as the main character
- tap empty ground to make the cat hop around the room

Helpful editor utilities:

- `Grow > Seed Demo Bootstrap`
- `Grow > Clear Demo Bootstrap`
- `Grow > Clear Local World State`
- `Grow > Open Persistent Data Folder`
- `Grow > Sync Authored Narrative Content`

`Clear Demo Bootstrap` removes the seeded child snapshot used to simulate Clerk/Convex data in the editor.
`Clear Local World State` removes device-local toy-world persistence like inventory, toggles, and dragged object positions.
`Open Persistent Data Folder` opens the shared root folder that contains both the bootstrap files and the local world-state files.

World layout and toy interactions are still Unity-authored, but the old authored narrative/script content now has a temporary bridge back into Unity:

- the compiled JSON from `packages/game-world-content/compiled/index.json`
- a synced Unity `TextAsset` at `Assets/Resources/Grow/game_world_content.json`
- runtime lookups for main-character and prefab interaction scripts

Run `Grow > Sync Authored Narrative Content` after updating the JSONC-authored script content.

That bridge is intentionally narrow and temporary. Scenes, prefabs, materials, and art under `Assets/` are still the source of truth for the Unity world itself.

Character setup is now:

- shared structure in `Assets/Characters/Base/CharacterBase.prefab`
- character-specific prefabs in `Assets/Characters/*`
- bootstrap-owned character loader in `Assets/Scenes/Bootstrap.unity` via `PersistentMainCharacterBootstrap`
- scene-authored spawn marker in `Assets/Scenes/ToyBoxDemo.unity` via `CharacterSpawnPoint`

Right now the demo ships with `cat`, backed by:

- `Assets/Characters/Cat/CatCharacter.prefab`
- `Assets/Characters/Cat/base.png`

To add another character later, create another character prefab under `Assets/Characters/<Name>/`, then add its `characterId -> prefab` mapping on `PersistentMainCharacterBootstrap` in `Assets/Scenes/Bootstrap.unity`.

Use `Assets/Scenes/Bootstrap.unity` when you want the full data-backed runtime path. That scene now boots into `Assets/Scenes/Beach.unity`, which is the current mini-game hub demo.

Current demo scenes:

- `Assets/Scenes/Beach.unity`
  - main mini-game hub scene
  - contains two tappable objects that launch the demo mini games
- `Assets/Scenes/BirdFlight.unity`
  - flying mini game
  - contains multiple hand-authored level roots using `BirdFlightLevelDefinition`
- `Assets/Scenes/SandCastleBuilder.unity`
  - builder-toy mini game
  - saves custom layouts locally through `MiniGameStateStore`
- `Assets/Scenes/ToyBoxDemo.unity`
  - older toy-world sandbox scene, still available from the build settings map
