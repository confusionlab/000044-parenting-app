# Unity Migration Proposal

Status: Accepted Direction, foundation implemented

Current asset-storage note: older references in this proposal to Cloudflare R2 or remote Unity content are obsolete for the current repo. The implemented path is Unity-authored world assets, local `packages/game-world-content/assets-source` validation during compile, and Convex storage for user-uploaded images.

Detailed delivery plan: [UNITY_IMPLEMENTATION_PLAN.md](./UNITY_IMPLEMENTATION_PLAN.md)

This document proposes a strategic pivot for the child experience from the current React Native renderer path to a Unity-first architecture.

This is intentionally a proposal, not a silent override of existing implementation assumptions. If accepted, the implementation plan and related product architecture docs should be updated to match it.

## Recommendation

Adopt Unity for the child experience.

Use the following architecture:

- `apps/web` stays the parent web app.
- React Native stays the parent mobile app.
- the child product becomes a separate Unity-based mobile app.
- a thin native iOS/Android shell hosts the Unity runtime for the child app.
- the native shell owns Clerk auth, Convex integration, lifecycle, notifications, and platform APIs.
- Unity becomes the primary child client and the primary child-content authoring environment.
- Convex remains the shared backend and source of truth for family, progression, approvals, balances, and child state.
- Cloudflare R2 remains the remote content host, but shifts from loose asset hosting to Unity remote content hosting.

Do not pursue the hybrid path where Unity is embedded inside the existing Expo-based parent app and treated like just another screen. That path is the most likely to become fragile, operationally awkward, and expensive to maintain.

## Why Make This Change

The quality target for the child experience is closer to `Sago Mini World` than to a standard app with a cute layer on top.

That target changes the core engineering problem.

The hard part is no longer forms, list views, or simple overlays. The hard part becomes:

- tactile interaction quality
- animation timing
- scene composition
- object states and transitions
- polished touch feedback
- audio and ambient loops
- content authoring for toy-like environments
- scalable prefab-driven world building

React Native can ship a good child app, but it is not naturally optimized for this kind of product. Chasing that quality bar in React Native would likely lead to building a custom mini-engine over time.

Unity is better suited to the actual problem if the child product is fundamentally a toy-like world.

## Critical Position

This is a large architectural pivot.

It is worth doing only if all of the following are true:

- the child experience is the product's magic
- the quality bar is genuinely high
- the team is willing to commit to Unity as a first-class platform
- the world is mainly product-authored, not user-authored
- the team accepts that some current child-side work will be replaced

This is not worth doing if the actual shipped child experience is still closer to a lightweight app with a few game elements.

## What This Proposal Rejects

This proposal explicitly rejects the following directions:

- keeping two equal child runtimes in React Native and Unity
- keeping the current web world editor as the primary world-authoring tool
- making Convex the source of truth for scene structure
- embedding Unity inside the current Expo app as the default architecture
- trying to preserve the current React child renderer for backward compatibility

The value of the migration comes from simplification, not coexistence.

## Target Architecture

```mermaid
flowchart LR
    PW["Parent Web"] --> API["Convex"]
    PN["Parent Native (RN)"] --> API
    KU["Kids App (Unity)"] --> API
    API --> STATE["Family / Child / Progression State"]
    API --> NOTIFY["Parent Notifications"]
    KU --> R2["R2 Remote Content"]
    UE["Unity Editor"] --> BUILD["Content Export + Addressables Build"]
    BUILD --> R2
    BUILD --> MANIFESTS["Generated Shared Manifests"]
    MANIFESTS --> API
    MANIFESTS --> PN
    MANIFESTS --> PW
```

### Core Principle

Unity owns presentation and authored kid content.

Convex owns live state.

R2 owns remote content delivery.

### Recommended Client Split

Preferred end state:

- parent surfaces remain in web and React Native
- child surface is a dedicated Unity-based app
- the Unity app is hosted by a thin native shell on iOS and Android

The cleanest version of this decision is a dedicated child client surface, not a Unity module buried inside the existing Expo runtime.

The native shell is not a fallback or temporary compromise. It is the recommended systems layer for:

- Clerk auth
- Convex connectivity
- token handling
- push registration
- app lifecycle integration
- platform APIs

If the business later requires a single binary, that should be treated as a separate product decision with additional host-app complexity. It should not be the default migration target.

## Repo Impact

### Keep

- `apps/web`
- parent-focused portions of `apps/native`
- `apps/kids-native-shell`
- `apps/kids-unity`
- `packages/convex`
- `packages/domain`
- `packages/design-tokens`
- `packages/ui-web`
- `packages/ui-native`
- `packages/kids-contracts`
- `packages/game-world-schema`
- `packages/game-world-content`
- `packages/tooling`

### Replace Or Narrow

- `packages/game-world-schema`
- `packages/game-world-content`
- any remaining TypeScript-authored child-content assumptions that should become Unity exports

### Retire

- `apps/world-editor`
- `packages/game-world-runtime`
- `packages/game-world-renderer-react`
- `packages/character-runtime`
- the React Native child-world renderer path
- child-world-specific runtime code that only exists to support the React renderer

### Proposed Future Shape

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

Notes:

- `apps/kids-native-shell` is the native iOS/Android host app for the child product.
- `apps/kids-unity` should be a real Unity project.
- reusable Unity runtime/editor code should live in local Unity packages, not only inside `Assets/`
- `packages/kids-contracts` is the current shared boundary for child bootstrap payloads and native-to-Unity bridge contracts
- `packages/game-world-schema` and `packages/game-world-content` remain active only as a temporary source of parent/backend-facing content catalogs until Unity exports replace them

## Authoring Model

### Primary Rule

Unity Editor becomes the primary authoring environment for child content.

That means the following become Unity-native:

- world layout
- scenes
- prefab composition
- animation setup
- audio setup
- interactive object wiring
- child UI
- mini-games
- scene dressing

### Replace The Current World Editor

The current web `world-editor` should not remain the primary editor.

That retirement has already started in the repo: the old web editor and React child renderer have been removed from the active workspace.

It should be either:

- retired entirely, or
- narrowed into a secondary admin/publishing tool

Good responsibilities for a narrowed web tool:

- browse generated content manifests
- inspect stable IDs and metadata
- review release state
- review parent-facing configuration options
- trigger publish workflows

Bad responsibilities for the web tool:

- editing scene layout
- editing prefab composition
- editing animation-heavy interaction graphs

### Shared Content Contracts

Even with Unity as the source of truth, the backend and parent surfaces still need stable identifiers.

Unity should export generated manifests into the repo for:

- unlock definition IDs
- scene IDs
- prefab IDs
- customization IDs
- parent-visible labels and metadata
- parent-configurable parameter definitions
- content release metadata

This keeps backend validation and parent UI honest without making TypeScript the source of truth for the world itself.

### Suggested Unity Authoring Assets

Use Unity-native assets such as:

- Scenes for world regions or room shells
- Prefabs for reusable interactable objects
- ScriptableObjects for unlock definitions, metadata, and configuration catalogs
- Addressables groups for runtime content packaging

Every unlockable thing that can be referenced by backend state should have a stable content ID authored in Unity and exported to shared manifests.

## Data Boundary With Convex

### Convex Owns

- families
- parents
- children
- auth/session records
- points and balances
- tickets and ticket requests
- approvals
- quests and progression
- unlock grants
- child customization selections
- parent-configured settings
- notification records
- active content release/channel

### Native Shell Owns

- Clerk authentication
- token retrieval and refresh
- Convex client/session wiring
- push token registration
- app lifecycle and background behavior
- bridging authenticated state into Unity
- any platform-native operations Unity should not own directly

### Unity Owns

- how the world looks
- how objects animate
- how objects sound
- how the child UI feels
- how interactions are presented
- how unlocks are revealed visually

### Rule Of Separation

Convex should tell Unity:

- what the child has unlocked
- what selections are active
- what quests are active
- what balances and requests exist
- which content release to load

Convex should not tell Unity:

- where every object in the scene lives
- how scene composition works
- how interaction animation graphs are structured

The native shell should be the layer that makes backend/auth state available to Unity in a controlled form.

Unity should not be the primary owner of:

- full authentication flows
- token refresh logic
- platform-specific notification registration
- deep platform lifecycle handling

### Child Runtime Snapshot

The child app should fetch a child snapshot on app start, resume, and key transitions.

Preferred direction:

- native shell owns authenticated Convex access
- native shell fetches and refreshes the core child/session snapshot
- Unity receives the currently active child session data through a narrow bridge

Alternative direction:

- native shell passes an authenticated token into a Unity-side data layer
- Unity fetches some data directly through a constrained API layer

The first option is the recommended reliability-first design.

Example snapshot fields:

- `childId`
- `familyId`
- `unlockedContentIds`
- `activeQuestIds`
- `pointBalances`
- `availableTicketDefinitions`
- `selectedCustomizations`
- `pendingApprovalsSummary`
- `activeContentRelease`
- `preparedCharacterMessages`

### Child Runtime Writes

Example Unity-to-Convex mutations:

- `submitChildActionRequest`
- `requestTicket`
- `markMiniGameCompleted`
- `setChildCustomization`
- `recordChildSessionOpened`

Notifications should be triggered by backend workflows after these writes succeed.

Recommended direction:

- Unity emits intents such as `requestTicket`
- native shell or a narrow bridge layer translates those into authenticated backend calls
- Convex remains authoritative for success/failure and downstream workflows

This keeps the game runtime focused on gameplay rather than backend ownership.

## Parent Notifications

The child client does not notify parents directly.

The flow should be:

1. Unity calls a Convex mutation such as `requestTicket`.
2. Convex validates the request and writes it to the event/state layer.
3. Convex schedules or triggers a notification action.
4. The backend sends push notifications to parent devices.
5. Parent apps update through their normal data flow.

This keeps family coordination logic centralized in the backend and works regardless of whether the child client is Unity or React Native.

## Native Shell Strategy

### Why A Native Shell Exists

The child app should not be "Unity alone."

It should be:

- a native mobile app
- with Unity as the primary child experience
- and native platform code as the systems layer underneath

This native shell is the recommended place for:

- Clerk SDK integration
- Convex native client integration
- session/token refresh
- push registration
- app lifecycle handling
- bridge APIs into Unity

### User Experience Goal

The shell should not feel visible to the child.

The child should feel like they are simply using the child app.

The shell exists to make the product reliable and native-feeling, not to put extra UI around the game.

### Reliability Position

This architecture is specifically recommended because it is more reliable than asking Unity to own auth and backend concerns directly in C#.

The product should treat:

- Unity as the child experience layer
- native shell as the systems layer
- Convex as the authoritative backend

## Content Distribution

### Keep R2

R2 should remain the remote content store.

What changes is the artifact shape.

Current direction:

- loose assets and manifests

Proposed Unity direction:

- Addressables catalogs
- Addressables hash files
- Addressables asset bundles
- release metadata

### Base Content Versus Remote Content

Ship the child app with enough built-in content for first launch and a reliable baseline experience.

Use R2 for:

- content updates
- optional downloadable regions
- revised assets
- seasonal content
- non-code content releases

Do not design the runtime around loading individual loose art files from R2 on demand as the primary content path.

### Release Structure

Recommended R2 path structure:

```text
kids-content/dev/android/{releaseId}/...
kids-content/dev/ios/{releaseId}/...
kids-content/prod/android/{releaseId}/...
kids-content/prod/ios/{releaseId}/...
```

Convex should store the currently active release per environment and platform.

That release record should include:

- `releaseId`
- `platform`
- `catalogUrl`
- `hashUrl`
- `publishedAt`
- `minimumClientVersion`
- `status`

### Publish Pipeline

Recommended publish flow:

1. Author content in Unity.
2. Run export tooling to generate shared manifests into the repo.
3. Build Addressables for target platforms.
4. Upload bundles and catalogs to R2.
5. Publish or promote the release in Convex.
6. Clients load the active release for their platform.

## Monorepo Strategy

Keep a single git monorepo.

The monorepo should contain:

- TypeScript backend and parent apps
- Node tooling
- the Unity project
- shared generated manifests
- Unity local packages

### Recommended Unity Placement

Place the Unity project at:

```text
apps/kids-unity
```

Keep reusable Unity code in local packages such as:

```text
unity-packages/com.confusionlab.kids.runtime
unity-packages/com.confusionlab.kids.editor
```

### Build Tooling

Use small wrapper scripts so Turbo can still orchestrate the repo.

Example future tasks:

- `content:export`
- `unity:validate`
- `unity:build-addressables`
- `unity:build-ios`
- `unity:build-android`
- `kids-shell:ios`
- `kids-shell:android`
- `content:publish`

The Unity project does not need to become a normal pnpm workspace package in the same sense as the TypeScript packages. It only needs enough wrapper tooling to participate in the repo workflow.

## What Happens To Current Packages

### `apps/world-editor`

End state:

- retired

Possible futures:

- bring back only a narrow inspector/release tool if needed later

### `packages/game-world-schema`

End state:

- replaced or narrowed into shared exported-manifest schemas

It should stop being the primary schema for authored world layout if Unity is the source of truth.

### `packages/game-world-content`

End state:

- no longer the main authored content home

It may evolve into:

- generated exported manifests
- release metadata
- shared ID catalogs

### `packages/game-world-runtime`

End state:

- retired

### `packages/game-world-renderer-react`

End state:

- retired

## Migration Plan

### Phase 0: Decision Freeze

Goals:

- confirm Unity is the chosen child platform
- confirm the team accepts Unity as the primary child authoring tool
- confirm product-authored worlds are acceptable
- confirm the separate child app strategy

Exit criteria:

- explicit architectural decision recorded

### Phase 1: Freeze New RN Kid-World Work

Goals:

- stop adding major new features to the current React Native child-world runtime
- keep only maintenance work on the existing path

Exit criteria:

- no major new investment continues in the React child renderer

### Phase 2: Establish Shared Contracts

Goals:

- define the minimal exported manifest format Unity will generate
- define stable content IDs
- define the Unity child snapshot and mutation contracts with Convex

Exit criteria:

- backend and Unity team can work against stable interfaces

### Phase 3: Stand Up Unity Child Client

Goals:

- create the native child shell
- create the Unity project
- establish Clerk integration in the native shell
- establish Convex integration in the native shell
- bridge authenticated child session data into Unity
- render one vertical slice of the child world

Exit criteria:

- one end-to-end world slice works with real backend data

### Phase 4: Authoring And Release Pipeline

Goals:

- implement Unity export to shared manifests
- implement Addressables build pipeline
- upload remote content to R2
- wire release selection in Convex

Exit criteria:

- content can be authored, built, published, and loaded remotely

### Phase 5: Parent Integration

Goals:

- ensure ticket requests, approvals, and notifications work end to end
- ensure parent-configurable settings flow into Unity runtime
- ensure backend state stays authoritative

Exit criteria:

- family coordination features work with the Unity child client

### Phase 6: Retirement

Goals:

- remove the React child renderer path
- retire or narrow the current world editor
- simplify the repo around the new architecture

Exit criteria:

- there is one child runtime and one primary child authoring path

## Risks

### Large Rewrite Cost

This will replace meaningful child-side work already done in React Native.

Mitigation:

- stop further RN child-world expansion immediately if this decision is accepted
- move fast toward a Unity vertical slice before rebuilding every feature

### Team Capability Risk

A Unity architecture only helps if the team can actually ship in Unity.

Mitigation:

- validate Unity workflow comfort early
- prove one polished vertical slice before broad migration

### Split-Client Product Complexity

Parent and child will no longer share a mobile client stack.

Mitigation:

- keep the split clean
- share backend contracts, not UI code

### One-Binary Requirement

If the product later changes direction and requires a single mobile binary, complexity rises significantly.

Mitigation:

- keep the separate child app as the default plan
- do not default into Unity-as-a-Library inside Expo

### Authoring Pipeline Complexity

Unity-first authoring plus shared manifest export adds tooling work.

Mitigation:

- keep the shared export minimal
- export only what backend and parent surfaces truly need

## Recommendation Validity Conditions

This proposal is a good idea if:

- the child app quality bar is truly high
- the child app is the strategic differentiator
- the team can invest in Unity seriously
- the world remains mainly product-authored
- a separate child app is acceptable

This proposal is a bad idea if:

- a single Expo-based app is non-negotiable
- the team is not prepared to own Unity and C#
- the actual child product is simpler than the stated ambition
- parents are expected to freely author or rearrange the child world in v1

## Open Questions

- How much of the current child-side character system should remain backend-driven versus Unity-native?
- How much runtime customization do parents really need?
- Which current child-world features are worth porting first versus redesigning?
- Should the current `apps/native` app be narrowed to parent-only and eventually renamed to `apps/parent-native`?
- How thin should the child native shell be in v1 versus later?

## Final Call

If the product is serious about a `Sago Mini World` quality bar, this migration is directionally correct.

The clean version is:

- React Native for parents
- a separate native child app with Unity as the experience layer
- Convex for state
- R2 for remote Unity content
- Clerk and Convex handled natively in the child shell
- Unity Editor as the primary child-content authoring tool

The messy version is trying to preserve too much of the current child React stack while also adopting Unity.

If this proposal is accepted, the next step should be a concrete implementation plan that maps the current repo to the target repo, package by package and phase by phase.
