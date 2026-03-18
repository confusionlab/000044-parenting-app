# Game Engine Plan

## Current Architecture Note

This document is historical context from the pre-Unity child-runtime direction.

Use [unity-migration.md](./unity-migration.md) and [UNITY_IMPLEMENTATION_PLAN.md](./UNITY_IMPLEMENTATION_PLAN.md) as the source of truth for the current child-app architecture.

Any references here to kid mode, the React child renderer, or the web world editor are superseded.

## Goal

Upgrade the current kid-world stack from a strong prototype into a durable game-engine foundation that can support:

- persistent world state across sessions
- richer object interactions and mini-game loops
- content-safe world evolution as authored content changes
- higher-fidelity native presentation
- scalable expansion across many worlds, prefabs, and mini-games

This branch targets an end-to-end vertical slice, not just architecture notes.

## Current Strengths

- clear package boundaries for schema, content, runtime, renderer, backend, and editor
- content-driven world model with compiled manifests
- append-only progression/event model already separated from world rendering
- native kid mode already wired to Convex and compiled world content
- world editor already previews authored content

## Current Gaps

- world interaction state is local UI state, not persisted backend state
- runtime state mixes persistent data with transient presentation cues
- world saves have no content revision awareness
- mini-games are hardcoded smoke tests instead of a real bridge
- audio/animation cues are metadata only
- renderer API is not yet designed around save/load, cue delivery, and external orchestration
- editor preview and native runtime do not share a full session lifecycle

## Branch Outcomes

This branch will implement:

1. content revisions on compiled world manifests
2. persistent world-state serialization and restore/sanitize logic
3. runtime support for mini-game completion events
4. a more extensible mini-game bridge in the renderer
5. Convex persistence for per-owner per-world state
6. native kid-mode save/load wiring with debounced persistence
7. native world cue handling for audio and tactile feedback
8. editor preview updates so authored logic can exercise the new engine loop
9. updated sample content to demonstrate the new engine path

## Architecture Direction

### 1. World state model

Split runtime state into two conceptual layers:

- persistent state
  - object positions
  - flags and authored state keys
  - inventory
  - revealed and hidden objects
  - processed unlocks
  - visit counts and durable world metrics
- transient state
  - currently shown line
  - queued audio cue
  - queued animation cue
  - requested navigation target
  - active mini-game session

Only persistent state is stored in Convex.

### 2. Content revision safety

Each compiled world manifest should expose a stable `contentRevision`.

Saved world state will store the revision it was produced against. On restore:

- invalid object references are pruned
- positions are clamped to the current world
- stale state survives when still valid
- new authored objects are initialized safely

This keeps authored content mutable without making saves brittle.

### 3. Engine lifecycle

The runtime session flow should be:

1. load compiled manifest
2. restore persisted state if present
3. sanitize against current manifest revision
4. run enter-world logic
5. run any newly granted unlock logic
6. render and interact locally
7. emit persistent-state snapshots upward
8. debounce-save snapshots to Convex

### 4. Mini-game bridge

Mini-games should be launched by authored logic but rendered by a registry owned by the app/runtime layer.

The engine contract should support:

- authored launch via `launch_mini_game`
- renderer lookup through a mini-game registry
- completion callback into runtime
- authored follow-up logic through `mini_game_completed`

This preserves separation between sandbox world content and isolated mini-games.

### 5. Native cue handling

The renderer should expose world cues rather than owning platform-specific playback.

The native app should translate cues into:

- short sound playback for supported cue keys
- haptic feedback
- future animation hooks

This keeps the renderer platform-agnostic and extensible.

## Implementation Slices

### Slice A: Contracts and runtime

- add `contentRevision` to compiled world manifests
- add persistent world-state types and serialization helpers
- add restore/sanitize helpers
- add `mini_game_completed` trigger support
- add runtime helpers for completing mini-games and acknowledging cues

### Slice B: Backend persistence

- add Convex table for world states
- return world-state snapshots from kid-home queries
- add mutation for saving per-world state
- validate ownership and scope before writes

### Slice C: Renderer session API

- allow renderer initialization from persisted state
- emit persistent-state changes upward
- use a mini-game registry instead of one hardcoded overlay path
- improve cue objects so repeated cues can be replayed reliably

### Slice D: Native orchestration

- keep in-memory world-state cache by `ownerScope/worldId`
- debounce-save snapshots to Convex
- load correct snapshot on world switch
- handle audio and haptics from emitted cues

### Slice E: Editor parity

- update preview runtime to load and complete mini-games through the same runtime APIs
- support any new authored trigger/action variants used in branch content

### Slice F: Demo content

- upgrade at least one player-facing world to use the new loop
- make mini-game completion produce authored follow-up behavior
- ensure persistence is visible from real interaction, not just tests

## Quality Bar

- state restore must be deterministic
- save payloads must be serializable and version-safe
- engine helpers must be unit-tested
- sample content must compile cleanly
- kid mode must function without mock data
- the system must fail explicitly when required env or services are missing

## Out Of Scope For This Branch

These remain follow-up items even after this branch:

- Skia renderer migration
- true multiplayer/co-present child play
- production-grade asset streaming and texture atlasing
- physics engine integration
- authored cutscene/timeline editor
- large content library authoring throughput tooling

## Success Criteria

The branch is successful when:

- a child can enter kid mode
- a world restores prior state from Convex
- interacting with objects updates persistent state
- switching worlds preserves local changes
- a mini-game can launch and complete through authored logic
- native cue playback is real enough to validate the bridge
- world editor preview exercises the same runtime loop
