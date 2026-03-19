# Unity Implementation Plan

Status: In Progress, foundation scaffold implemented

Current asset-storage note: older references in this document to Cloudflare R2 or remote Unity content are obsolete for the current repo. The implemented path is Unity-authored world assets, local `packages/game-world-content/assets-source` validation during compile, and Convex storage for user-uploaded images.

This document is the execution plan for the Unity child-app direction described in [unity-migration.md](./unity-migration.md).

It assumes the following architectural decision has been made:

- parent products remain web and React Native
- the child product becomes a separate mobile app
- the child app is a native iOS/Android shell hosting a full-screen Unity runtime
- the native shell owns Clerk auth, Convex connectivity, push, lifecycle, and platform integrations
- Unity owns the child experience and child-content authoring

This plan supersedes the current React child-renderer direction for the child product. It should also be treated as the successor direction to the React-world-engine work described in [GAME_ENGINE_PLAN.md](./GAME_ENGINE_PLAN.md).

## Current State

The repo already contains the first full cutover pieces for this plan:

- `apps/kids-native-shell` exists as the iOS-native child shell
- `apps/kids-unity` exists as the Unity project scaffold
- `unity-packages/com.confusionlab.grow.runtime` exists for shared Unity runtime code
- `packages/kids-contracts` exists for child bootstrap payloads and native-to-Unity bridge contracts
- `packages/convex/convex/childApp.ts` exists for child bootstrap and mutation flows
- `apps/native` now launches the child app by deep link instead of rendering kid mode in-process
- `GrowSnapshotStore` in the Unity runtime now exposes unlocks, balances, world state, world parameters, tickets, and action requests directly from the native bootstrap payload
- the native shell now pushes live bootstrap updates and runtime errors into Unity while the runtime is active
- the Unity runtime package now includes first-pass world-building primitives for unlock gating, persisted bool state, persisted 2D positions, taps, and dragging
- the old React child renderer, runtime, character-runtime package, and world editor have been removed from the active workspace, with only narrow non-Unity config/export responsibilities still surviving in shared packages and tooling where needed

## Goals

Deliver a production-quality foundation for a separate child app that supports:

- Unity-driven child-world presentation and interactions
- native-feeling auth and lifecycle behavior
- reliable Convex-backed state and family coordination
- product-authored world content via Unity Editor
- remote content delivery through Cloudflare R2
- clean separation between platform systems and Unity gameplay code

## Non-goals

This plan does not target:

- a single-binary parent+child app
- preserving the current React child-world renderer
- keeping any standalone web `world-editor` as the primary world-authoring tool
- full parent-authored world layout editing
- deep backward compatibility with the current child-world packages

## Locked Decisions

Treat these as settled for this plan:

- child app is separate from the parent app
- child app uses a thin native shell plus Unity runtime
- native shell owns Clerk and Convex integration
- Unity does not own primary authentication flows
- Unity Editor is the primary child-content authoring tool
- Convex remains the source of truth for family state, progression, approvals, and unlock state
- R2 remains the content hosting layer
- Unity remote content uses a release-based pipeline
- the current React child renderer will be retired after cutover

## Success Criteria

This implementation is successful when:

- a parent can authenticate in the child app through native Clerk flows
- a child session can be selected and launched reliably
- Unity receives an authenticated child snapshot on launch and resume
- Unity can request backend mutations through a stable bridge
- ticket requests and other family workflows work end to end
- push notifications reach parent devices
- child content is authored in Unity Editor and published through a repeatable release pipeline
- the user experience feels like a native child app, not a bolted-on runtime

## Target Repo Shape

Preferred end state:

```text
apps/web
apps/native
apps/kids-native-shell
apps/kids-unity
packages/convex
packages/domain
packages/kids-contracts
packages/game-world-schema
packages/game-world-content
packages/tooling
unity-packages/com.confusionlab.grow.runtime
```

### Directory Intent

- `apps/web`
  - parent web app
- `apps/native`
  - parent native app
- `apps/kids-native-shell`
  - native iOS/Android child app host
  - Clerk auth
  - Convex native connectivity
  - push registration
  - Unity bridge
- `apps/kids-unity`
  - Unity project for child runtime and child content
- `packages/convex`
  - schema, queries, mutations, actions, notifications, read models
- `packages/domain`
  - stable business rules and shared TypeScript contracts for backend and parent surfaces
- `packages/kids-contracts`
  - shared child bootstrap payloads and native-to-Unity bridge contracts
- `packages/game-world-schema`
  - temporary shared content/export schemas still used by parent/backend flows
- `packages/game-world-content`
  - temporary shared content catalogs and non-Unity configuration still used by parent/backend flows
- `packages/tooling`
  - release tooling, asset publishing scripts, contract generation helpers
- `unity-packages/com.confusionlab.grow.runtime`
  - reusable Unity runtime code

## What Stays, What Moves, What Goes Away

### Keep

- `apps/web`
- parent-facing code in `apps/native`
- `packages/convex`
- `packages/domain`
- `packages/kids-contracts`
- `packages/game-world-schema`
- `packages/game-world-content`
- general-purpose tooling and shared package infrastructure

### Replace Or Narrow

- `packages/game-world-schema`
- `packages/game-world-content`
- any remaining TypeScript-authored child-content assumptions that should be replaced by Unity exports

### Retire

- `apps/world-editor`
- `packages/game-world-runtime`
- `packages/game-world-renderer-react`
- `packages/character-runtime`
- React Native child-world presentation code
- React-only kid-world orchestration that exists solely for the current child runtime

### Package-Level Direction

#### `apps/world-editor`

Future state:

- retired
- if a web replacement is ever needed later, keep it as narrow release/config tooling rather than a child-world editor

#### `packages/game-world-schema`

Future state:

- replaced by Unity-exported manifest contracts
- may survive temporarily as a bridge until the Unity export pipeline is in place

#### `packages/game-world-content`

Future state:

- no longer the authored child-world source of truth
- may evolve into generated release metadata or contract outputs

#### `packages/game-world-runtime`

Future state:

- retired

## Architecture Overview

### High-Level System

```mermaid
flowchart LR
    CW["Child Native Shell"] --> CL["Clerk Native SDK"]
    CW --> CV["Convex Native Client"]
    CW --> UB["Unity Bridge"]
    UB --> U["Unity Runtime"]
    U --> UB
    CV --> BX["Convex Backend"]
    BX --> PN["Parent Notifications"]
    U --> R2["R2 Remote Content"]
    UE["Unity Editor"] --> CP["Content Export + Addressables Build"]
    CP --> R2
    CP --> CT["Generated Content Contracts"]
    CT --> BX
```

### Layer Responsibilities

#### Native Child Shell

Owns:

- native app lifecycle
- Clerk sign-in and token refresh
- Convex native client configuration
- push token registration
- app startup and resume behavior
- authenticated session bridging into Unity
- backend mutation execution on Unity's behalf
- background and foreground behavior

#### Unity Runtime

Owns:

- world rendering
- interactions
- animation
- audio presentation
- mini-games
- child UI
- visual unlock presentation
- content-authored behavior

#### Convex Backend

Owns:

- family state
- progression
- points and tickets
- approvals
- unlock grants
- selected customization state
- child session read models
- parent notifications
- active content release selection

## Auth And Session Strategy

### Principle

The child app should feel native and reliable because auth stays native.

Unity should not host the main sign-in system.

### Recommended Auth Flow

1. Child app launches into native shell.
2. Native shell checks existing Clerk session.
3. If needed, native shell presents native Clerk auth UI.
4. Parent selects the active child profile in the shell.
5. Native shell obtains the required token/session context.
6. Native shell initializes Convex connectivity.
7. Native shell loads the initial child snapshot.
8. Native shell launches Unity and passes the child session payload through the bridge.

### Session Ownership

Native shell is the owner of:

- parent auth session
- current active child session selection
- token refresh
- logout
- app resume revalidation

Unity is a consumer of the active child session.

### Why This Matters

This avoids:

- duplicating auth in C#
- fragile token ownership in Unity
- platform-specific session edge cases leaking into gameplay code

## Convex Connectivity Strategy

### Preferred Direction

Use official native Convex clients in the native shell where possible.

That means:

- Swift client on iOS
- Kotlin client on Android

Use official Clerk native SDKs for auth and token management in the shell.

### Fallback Direction

If a specific integration surface is awkward through the native Convex clients, use a narrow HTTP/OpenAPI layer for that slice only.

Do not design the whole child app around ad hoc HTTP calls if the native client path is workable.

### Data Access Principle

Unity should not be the primary network client for backend state.

Preferred pattern:

- shell fetches or subscribes to child-facing read models
- shell forwards current state into Unity
- Unity emits intents
- shell performs authenticated mutations and returns results

## Native Shell To Unity Bridge

### Bridge Design Goals

The bridge must be:

- narrow
- explicit
- versioned
- testable
- platform-neutral at the contract level

Avoid a giant generic event bus with loosely typed payloads.

### Bridge API Surface

Recommended bridge categories:

- app/session initialization
- snapshot refresh
- mutations requested by Unity
- lifecycle updates
- release/content updates
- diagnostics

### Native To Unity Messages

Recommended payloads:

#### `InitializeSession`

Sent once when Unity boots or when a child session is entered.

Suggested fields:

- `bridgeVersion`
- `appVersion`
- `platform`
- `childId`
- `familyId`
- `contentReleaseId`
- `snapshot`

#### `SessionSnapshotUpdated`

Sent when child-facing state changes meaningfully.

Suggested fields:

- `snapshotVersion`
- `snapshot`
- `reason`

#### `LifecycleChanged`

Suggested fields:

- `state`
- `occurredAt`

Examples:

- `foreground`
- `background`
- `paused`
- `resumed`

#### `ContentReleaseChanged`

Suggested fields:

- `releaseId`
- `minimumAppVersion`
- `reloadRequired`

### Unity To Native Messages

Recommended payloads:

#### `RequestTicket`

Suggested fields:

- `ticketDefinitionId`
- `childId`

#### `SubmitActionRequest`

Suggested fields:

- `actionDefinitionId`
- `childId`

#### `SetCustomization`

Suggested fields:

- `slotId`
- `selectionId`
- `childId`

#### `RecordMiniGameCompletion`

Suggested fields:

- `miniGameId`
- `result`
- `childId`

#### `RefreshSnapshot`

Suggested fields:

- `reason`

### Bridge Responses

Avoid hidden fire-and-forget behavior for important writes.

Preferred response shape:

- `requestId`
- `status`
- `result`
- `errorCode`
- `errorMessage`

That lets Unity show:

- success
- failure
- retry prompts
- loading states

### Bridge Versioning

Add:

- `bridgeVersion` in the shell
- `minimumBridgeVersion` support in Unity if needed

Keep breaking changes explicit.

## Child Snapshot Contract

### Purpose

The child snapshot is the main backend-owned input into the Unity runtime.

It should be a purpose-built read model for the child experience, not a dump of raw backend tables.

### Recommended Snapshot Sections

- identity
- balances
- active quests
- unlock state
- available tickets
- pending requests summary
- selected customization state
- prepared character content
- content release metadata

### Example Snapshot Shape

```ts
type ChildSessionSnapshot = {
  child: {
    id: string;
    name: string;
    selectedCharacterId: string;
  };
  family: {
    id: string;
    localDate: string;
  };
  balances: Array<{
    pointTypeId: string;
    pointTypeName: string;
    value: number;
  }>;
  activeQuests: Array<{
    questId: string;
    questName: string;
    progressLabel: string;
    unlockId: string | null;
  }>;
  unlocks: {
    child: string[];
    familyShared: string[];
  };
  availableTickets: Array<{
    ticketDefinitionId: string;
    ticketName: string;
    pointCost: number;
    pointTypeId: string;
  }>;
  selectedCustomizations: Array<{
    slotId: string;
    selectionId: string;
  }>;
  preparedMessages: Array<{
    occasion: string;
    lines: string[];
  }>;
  contentRelease: {
    releaseId: string;
    manifestUrl: string | null;
    assetBaseUrl: string | null;
  };
};
```

### Snapshot Refresh Rules

Refresh the snapshot:

- on cold app start
- on app resume
- after successful important mutations
- after parent-side state changes that impact child state, where feasible

## Backend Workstreams

### 1. Child Read Model

Deliverables:

- child-session snapshot query
- stable child-facing response format
- content release selection read model

### 2. Child Mutation Surface

Deliverables:

- `requestTicket`
- `submitChildActionRequest`
- `setCustomizationSelection`
- `recordMiniGameCompletion`
- `recordChildSessionOpened`

### 3. Notification Workflows

Deliverables:

- device token storage
- parent push fan-out
- backend workflow for ticket requests and approvals

### 4. Content Release Records

Deliverables:

- release metadata tables or documents
- active release selection per environment/platform
- release promotion flow

### 5. Character Integration

Deliverables:

- backend-prepared character payloads remain accessible to the child app
- triggers for refresh remain backend-driven where appropriate

## Native Shell Workstreams

### iOS And Android App Setup

Deliverables:

- standalone child app shell
- app icons, bundle IDs, package names
- basic launch and resume flow

### Clerk Integration

Deliverables:

- native sign-in
- session restore
- token retrieval
- logout/reset behavior

### Convex Integration

Deliverables:

- authenticated native client setup
- child snapshot loading
- mutation calls for Unity intents
- error handling and retries

### Push And Lifecycle

Deliverables:

- parent notification token registration where relevant
- lifecycle hooks that keep Unity state fresh
- foreground/background handling

### Unity Bridge

Deliverables:

- typed bridge contract
- request/response handling
- initialization path
- lifecycle event propagation

## Unity Workstreams

### Runtime Foundation

Deliverables:

- app bootstrap scene
- session initialization receiver
- snapshot ingestion layer
- mutation request interface back to shell

### World Runtime

Deliverables:

- navigation between child-world regions
- unlock-driven visibility
- customization application
- mini-game launch surface
- ticket request interaction path

### UI Layer

Deliverables:

- child-friendly overlay UI
- points/quests/tickets presentation
- loading, error, and reconnect states

### Audio And Animation

Deliverables:

- foundational audio system
- interaction animations
- reveal/unlock moments
- content-authored behavior timing

### Bridge Resilience

Deliverables:

- guardrails when snapshot is stale or missing
- user-safe fallback states
- no silent desynchronization between backend and Unity state

## Unity Authoring And Content Pipeline

### Primary Authoring Model

Author in Unity:

- scenes
- prefabs
- UI
- interaction objects
- audio hooks
- unlock presentation
- mini-games

### Shared Contract Export

Unity must export generated manifests for backend and parent surfaces.

Required exported data:

- unlock IDs and labels
- scene IDs
- customization slot IDs and selection IDs
- parent-configurable parameter definitions
- release metadata

### Authoring Rules

- every backend-visible content entity gets a stable content ID
- IDs must survive scene rearrangement
- exported contracts must be deterministic
- export step must fail loudly on duplicates or missing required metadata

### Remote Content Packaging

Deliverables:

- Addressables groups
- platform-specific remote build output
- release manifest generation
- upload to R2

### R2 Layout

Recommended structure:

```text
kids-content/dev/ios/{releaseId}/...
kids-content/dev/android/{releaseId}/...
kids-content/prod/ios/{releaseId}/...
kids-content/prod/android/{releaseId}/...
```

## Parent-App Responsibilities After Split

Parent web and parent native still own:

- family management
- child setup
- action definitions
- tickets
- points
- approvals
- quest setup and review
- child-mode-related admin where applicable

They do not need to share UI or runtime code with the child app.

They only need shared contracts and shared backend state.

## Detailed Delivery Phases

### Phase 0: Repository Preparation

Goals:

- create `UNITY_IMPLEMENTATION_PLAN.md`
- confirm the Unity migration direction
- freeze Phaser direction
- stop adding major new RN child-world features

Deliverables:

- repo docs updated
- phaser proposal removed
- Unity migration proposal linked to implementation plan

Exit criteria:

- engineering team works from one child-runtime direction

### Phase 1: Child App Shell Foundation

Goals:

- create `apps/kids-native-shell`
- establish native iOS and Android targets
- add Clerk native auth
- add app skeleton and launch flow

Deliverables:

- child app boots on iOS and Android
- parent can sign in
- child selection shell flow exists

Exit criteria:

- child shell can authenticate and choose a child session

### Phase 2: Convex Native Integration

Goals:

- wire Convex native clients in the shell
- implement child-session snapshot query
- implement core mutations
- handle token refresh cleanly

Deliverables:

- shell can fetch child snapshot
- shell can call authenticated mutations
- error/retry behavior is explicit

Exit criteria:

- authenticated shell talks to real Convex without mock paths

### Phase 3: Unity Project Foundation

Goals:

- create `apps/kids-unity`
- set up Unity local packages
- define the shell-to-Unity bridge contract
- ingest session initialization payload

Deliverables:

- Unity launches inside child shell
- Unity renders a bootstrap experience
- Unity receives real child-session data

Exit criteria:

- end-to-end launch from auth to Unity bootstrap works on device

### Phase 4: Vertical Slice

Goals:

- build one real room/region
- support unlock-driven content
- support points/quests/tickets overlay
- support one ticket request flow
- support one mini-game or tightly scoped interaction loop

Deliverables:

- polished child vertical slice
- one real family coordination loop

Exit criteria:

- product can be evaluated for feel, quality, and reliability

### Phase 5: Authoring Pipeline

Goals:

- establish Unity Editor authoring conventions
- implement shared contract export
- validate IDs and exported metadata
- define release artifact generation

Deliverables:

- repeatable authoring workflow
- generated content-contract outputs in repo

Exit criteria:

- backend and parent surfaces can consume Unity-authored metadata safely

### Phase 6: Remote Content Publishing

Goals:

- build Addressables content
- upload release assets to R2
- store release records in Convex
- load active release in child app

Deliverables:

- real publish pipeline
- dev and prod release paths
- release switching support

Exit criteria:

- content can be authored, published, and loaded remotely

### Phase 7: Full Family Workflow Integration

Goals:

- ensure ticket requests and approvals work end to end
- ensure customization updates persist correctly
- ensure parent-side changes flow to child snapshot reliably
- ensure notifications are live

Deliverables:

- production-grade family coordination flows

Exit criteria:

- parent and child apps interoperate without manual refresh hacks in core flows

### Phase 8: Retirement And Cleanup

Goals:

- retire React child renderer packages
- narrow or retire old world editor
- remove obsolete child-world runtime code
- update docs and scripts

Deliverables:

- simplified repo
- no dual-runtime ambiguity

Exit criteria:

- one child runtime remains

## Testing Strategy

### Native Shell Tests

- auth/session restoration
- Convex client initialization
- bridge request/response behavior
- lifecycle state transitions

### Backend Tests

- child snapshot query correctness
- mutation authorization
- notification trigger behavior
- release selection logic

### Unity Tests

- snapshot ingestion
- unlock visibility application
- customization application
- mutation request formatting
- bridge error handling

### Integration Tests

- sign in -> select child -> launch Unity
- request ticket -> parent notification -> parent approval flow
- app resume with refreshed snapshot
- content release load path

### Manual Device Validation

Required on real hardware:

- iPad launch/resume behavior
- audio behavior
- background/foreground transitions
- offline and recovery states
- long-session stability

## Quality Gates

Do not advance to broad migration unless all are true:

- Unity launch from authenticated shell is stable
- child snapshot loads without brittle timing hacks
- core mutations round-trip reliably
- user-visible errors are understandable and recoverable
- content export is deterministic
- release publishing works repeatably

## Cutover Strategy

### Before Cutover

- parent apps remain the same
- current React child-world path can remain in maintenance only

### During Cutover

- develop child app in parallel
- validate family workflow parity
- validate content authoring and release pipeline

### After Cutover

- child users use the dedicated child app
- parent users remain on existing parent apps
- React child renderer path is retired

## Risks And Mitigations

### Native Complexity

Risk:

- iOS and Android shell work adds complexity

Mitigation:

- keep shell thin
- keep game concerns out of shell

### Bridge Sprawl

Risk:

- bridge becomes an untyped catch-all

Mitigation:

- keep a strict contract
- version it
- add tests

### Backend Ownership Blur

Risk:

- Unity starts owning too much state logic

Mitigation:

- keep authoritative state in Convex
- keep Unity focused on experience and presentation

### Content Pipeline Drift

Risk:

- Unity-authored IDs drift from backend assumptions

Mitigation:

- export contracts automatically
- fail builds on contract violations

## Immediate Next Steps

1. Confirm this plan as the active child-runtime direction.
2. Create `apps/kids-native-shell`.
3. Create `apps/kids-unity`.
4. Define the first version of the bridge contract.
5. Implement the child-session snapshot query in Convex.
6. Build the first authenticated shell-to-Unity bootstrap flow.
