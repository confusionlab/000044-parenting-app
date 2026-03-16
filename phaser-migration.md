# Phaser Migration Proposal

Status: Proposed

This document proposes an alternative migration path for the child experience:

- keep the TypeScript / React / Convex / Clerk ecosystem
- move the child runtime to a full-screen Phaser game
- ship that game inside a thin native iPad shell

This proposal is intentionally separate from the Unity proposal. It exists because the product goals point toward a higher-fidelity child experience, while the team's preferred ecosystem still leans strongly toward TypeScript and web-native tooling.

If accepted, the implementation plan and related architecture docs should be updated to reflect this path instead of the current React Native child renderer direction.

## Recommendation

Adopt Phaser for the child experience if the product wants:

- a `Sago Mini World`-style 2D toy-world experience on iPad
- strong TypeScript ergonomics
- direct Convex and Clerk integration without heavy custom native bridges
- a path that feels more native than a browser tab, while staying in the web ecosystem

Use the following architecture:

- `apps/web` stays the parent web app
- React Native stays the parent mobile app
- the child runtime becomes a full-screen Phaser game
- the child game runs inside a thin native shell on iPad
- Convex remains the shared backend and source of truth for family, progression, approvals, and child state
- Clerk remains the auth provider
- R2 remains the content and asset host

Do not pursue the path where the child world continues to be built from React Native views.

If Phaser is chosen, treat it as a real runtime decision, not a small rendering swap.

## Why Consider Phaser

This path tries to optimize for both of these truths:

- the child product likely needs more game-like fidelity than the current React Native renderer direction comfortably provides
- the broader product team and backend architecture benefit from staying inside the TypeScript / React / Convex / Clerk ecosystem

Phaser is compelling here because it gives a real 2D engine with:

- scenes
- cameras
- tweens
- animation systems
- touch input
- drag interactions
- particles
- masks
- shaders
- audio

while still letting the child runtime remain TypeScript-first.

That is the main strategic appeal of Phaser over Unity in this project.

## Critical Position

This proposal is a good fit only if all of the following are true:

- the target experience is 2D and interaction-rich, not deep 3D
- the team values TypeScript and browser-native tooling enough to accept weaker engine/editor maturity than Unity
- the child runtime can live inside a full-screen web surface without feeling compromised
- the team is willing to run a real native-shell integration around the game

This proposal is not a good fit if:

- the game requires Unity-grade editor tooling out of the box
- the quality bar depends heavily on complex authored animation pipelines better served by a mature game engine
- the team does not want to own browser/runtime quirks on iPad

## What This Proposal Rejects

This proposal explicitly rejects the following directions:

- continuing to build the child world primarily from React Native views
- using RN itself as the game engine
- using a WebView only for small embedded game sections inside otherwise native child UI
- keeping two equal child runtimes
- pushing Unity integration into the stack only because the current renderer is uncomfortable

The clean Phaser version is:

- one dedicated child game runtime
- one clear native shell
- one backend
- one main authoring path

## Target Architecture

```mermaid
flowchart LR
    PW["Parent Web"] --> API["Convex"]
    PN["Parent Native (RN)"] --> API
    NS["Native iPad Shell"] --> GAME["Phaser Child Runtime"]
    GAME --> API
    GAME --> R2["R2 Asset / Content Hosting"]
    CLERK["Clerk"] --> NS
    NS --> GAME
    PE["Phaser Editor + TS Tooling"] --> BUILD["Build + Pack + Publish"]
    BUILD --> R2
    BUILD --> CONTRACTS["Shared TS Contracts / Manifests"]
    CONTRACTS --> API
    CONTRACTS --> PW
    CONTRACTS --> PN
```

### Core Principle

Phaser owns the child runtime.

The native shell owns app lifecycle, auth handoff, push registration, and platform packaging.

Convex owns live state.

R2 owns remote asset and content delivery.

### What “Native Shell” Means

The child experience should be a full-screen game surface inside a native app container.

The good version is:

- the child only sees the game
- navigation chrome is hidden
- launch, resume, orientation, status bar, and audio behavior feel native
- parent auth and platform-specific integrations happen in the shell

The bad version is:

- a normal app with one game tab inside it
- lots of shell UI around the game
- frequent transitions between web content and native content

If Phaser is chosen, the child side should feel like a game app, not a web page embedded in an app.

## Repo Impact

### Keep

- `apps/web`
- parent-focused portions of `apps/native`
- `packages/convex`
- `packages/domain`
- `packages/design-tokens`
- `packages/ui-web`
- `packages/ui-native`
- `packages/character-runtime` if backend-prepared messaging remains part of the product
- `packages/tooling`

### Replace Or Narrow

- `apps/world-editor`
- `packages/game-world-renderer-react`
- child-world-specific runtime code in `apps/native`
- parts of `packages/game-world-runtime`

### Potentially Keep In Narrowed Form

- `packages/game-world-schema`
- `packages/game-world-content`

These may still be useful if the product chooses to export shared manifests or parent-visible metadata from the child content pipeline.

### Proposed Future Shape

```text
apps/web
apps/native
apps/kids-game
packages/convex
packages/domain
packages/character-runtime
packages/content-contracts
packages/tooling
```

Where:

- `apps/kids-game` is the Phaser runtime, likely using Vite or another minimal web bundler
- `apps/native` remains the thin native host for parent mode and child-mode entry
- `packages/content-contracts` contains shared TypeScript definitions, generated manifests, and stable content IDs used across backend, parent surfaces, and the game

## Runtime Strategy

### Child Runtime

The child runtime should be a real Phaser app, not a React app trying to animate into a game.

Recommended responsibilities:

- world rendering
- touch interaction
- drag/drop
- object animations
- sound and ambient loops
- in-world UI
- character presence and reactions
- mini-games

### React Usage

React can still exist around the game, but it should not drive the main child interaction model.

Acceptable React responsibilities:

- developer tools
- release dashboards
- parent/admin surfaces
- shell-side auth surfaces
- narrow overlays outside the main game runtime

Avoid building the core child experience as Phaser plus a large React UI around it.

## Authoring Model

### Recommended Direction

Use Phaser Editor as the primary child-world authoring environment if the team wants a visual workflow.

That means:

- scenes are authored in Phaser Editor
- prefab-like reusable content is authored there
- user components and object metadata live with the scene authoring flow
- TypeScript remains the scripting layer

This is the strongest reason to take Phaser seriously instead of treating it as just a lower-level rendering library.

### Role Of The Current World Editor

The current web `world-editor` should not remain the main source of truth for child world layout if Phaser is chosen.

It should be either:

- retired, or
- narrowed into a publishing / inspection / metadata tool

Good responsibilities for a narrowed web editor:

- inspect generated manifests
- inspect stable IDs
- review parent-facing content metadata
- manage release promotion
- inspect what unlocks and configurations exist

Bad responsibilities:

- scene layout
- interaction layout
- animation-heavy object configuration

### Shared Content Contracts

Even if Phaser Editor becomes the primary authoring tool, the rest of the product still needs stable content IDs.

The child content pipeline should export generated manifests for:

- scene IDs
- world IDs
- unlock IDs
- customization IDs
- ticket-related display metadata if needed
- parent-visible labels
- content release metadata

This keeps backend and parent surfaces aligned without forcing the entire game to be represented as raw JSONC source files.

## Data Boundary With Convex

### Convex Owns

- families
- parents
- children
- auth/session identity
- points and balances
- tickets and ticket requests
- approvals
- quests and progression
- unlock grants
- child customization selections
- parent-configured settings
- child session state
- notification workflows
- active content release selection

### Phaser Owns

- visual world composition
- interaction timing
- in-world motion and effects
- ambient presentation
- object-level presentation state
- toy-like feel

### Rule Of Separation

Convex should tell the child game:

- what the child has unlocked
- what customization choices are active
- what quests are active
- what balances and tickets exist
- what release or manifest version is active
- what prepared character content exists

Convex should not tell the child game:

- the exact authored scene structure
- how scenes are laid out internally
- how animation graphs are arranged

### Snapshot Model

The Phaser runtime should fetch a child snapshot on:

- first launch
- resume
- entering a new child session
- after important writes

Example snapshot fields:

- `childId`
- `familyId`
- `unlockedContentIds`
- `activeQuestIds`
- `pointBalances`
- `ticketCatalog`
- `selectedCustomizations`
- `preparedCharacterMessages`
- `activeContentRelease`

### Runtime Writes

Example game-to-backend mutations:

- `submitChildActionRequest`
- `requestTicket`
- `recordMiniGameCompletion`
- `setCustomizationSelection`
- `recordSessionOpened`

This is a much more natural fit with Convex than a Unity client because the game remains inside the JavaScript ecosystem.

## Auth Strategy

### Preferred Direction

Do not make the Phaser game own full auth flows directly.

Instead:

- the native shell handles parent authentication with Clerk
- the shell selects the active child session
- the shell hands the game the auth/session context it needs

### Game Auth Handoff

Recommended flow:

1. Parent authenticates in the shell.
2. Parent selects child mode.
3. Shell obtains a Clerk-backed token or a short-lived child session token.
4. Shell passes that token into the game runtime at launch.
5. Phaser uses the Convex JavaScript client directly with that token.

This keeps the game runtime simple and avoids turning the game into a full identity host.

## Parent Notifications

The game should never notify parents directly.

The flow should be:

1. Phaser calls a Convex mutation such as `requestTicket`.
2. Convex validates and writes the request.
3. Convex triggers a notification workflow.
4. Parent devices receive push notifications.
5. Parent surfaces update through their normal data flow.

This remains the same regardless of whether the child runtime is Phaser or something else.

## Content Distribution

### Keep R2

R2 should stay the content host.

Unlike the Unity proposal, this path does not require Unity Addressables. That is a major simplification.

### Recommended Asset Model

Use R2 for:

- remote image and audio assets
- downloadable content packs
- versioned scene data exports if needed
- release manifests

### Recommended Release Shape

Suggested path structure:

```text
kids-game/dev/{releaseId}/manifest.json
kids-game/dev/{releaseId}/assets/...
kids-game/prod/{releaseId}/manifest.json
kids-game/prod/{releaseId}/assets/...
```

The game client should:

- ship with a local baseline experience
- fetch the currently active release manifest from Convex
- load remote assets for the active release from R2

### Keep The Runtime Honest

Do not over-design dynamic loading at the start.

The best first version is:

- core runtime code ships with the app
- essential starter assets ship with the app
- remote assets and content packs load from R2

This reduces startup fragility and keeps the first-release path sane.

## Native Shell Strategy

### Purpose Of The Shell

The native shell should be intentionally small.

It exists for:

- packaging for iPad
- auth/session handoff
- push token registration
- app lifecycle integration
- status bar/orientation/audio control
- parent-mode entry and exit

It should not become a second child runtime.

### Parent App Relationship

There are two viable end states:

1. Keep one native app containing parent shell flows and a dedicated full-screen child game surface.
2. Split into separate parent and child apps later if product strategy changes.

For now, the most practical path is probably one native shell app with a strict boundary:

- parent mode is native React/Expo
- child mode is a dedicated full-screen game surface

This is still much cleaner than making the child world itself out of RN views.

## Monorepo Strategy

Keep a single git monorepo.

This path works especially well with a monorepo because:

- backend stays TypeScript
- game stays TypeScript
- shared contracts stay TypeScript
- tooling stays Node/TypeScript

### Recommended Repo Shape

```text
apps/web
apps/native
apps/kids-game
packages/convex
packages/domain
packages/character-runtime
packages/content-contracts
packages/tooling
```

### Build Tooling

Turbo can continue orchestrating the repo.

Example future tasks:

- `kids-game:dev`
- `kids-game:build`
- `kids-game:test`
- `content:export`
- `content:publish`
- `shell:ios`

The Phaser path has a major advantage here: the child game can participate in the same TypeScript workspace and build graph without introducing a second language and engine toolchain as the primary runtime.

## What Happens To Current Packages

### `apps/world-editor`

End state:

- no longer the primary child world authoring surface

Possible futures:

- delete it
- keep it as a release/inspection tool
- keep a narrow metadata admin flow

### `packages/game-world-renderer-react`

End state:

- retired

### `packages/game-world-runtime`

End state:

- heavily narrowed or replaced

Anything that exists purely to support the current React child renderer should be removed.

Any product-rule logic that still has cross-client value should move into backend/domain contracts or be re-authored for the Phaser runtime.

### `packages/game-world-schema`

End state:

- narrowed into shared content-contract or exported-manifest definitions

### `packages/game-world-content`

End state:

- either replaced by the Phaser content pipeline
- or narrowed into generated content manifests and shared metadata

## Risks

### Browser Runtime Risk

Even inside a native shell, this is still a browser technology stack.

Risk:

- iPad-specific browser quirks
- WebGL behavior differences
- audio unlock and lifecycle edge cases

Mitigation:

- test only on real iPad hardware for decision-making
- do not rely on desktop browser confidence

### Tooling Gap Versus Unity

Phaser has a better editor story than many people assume, but it is still not Unity.

Risk:

- weaker authored animation tooling
- weaker general-purpose editor maturity
- more custom discipline needed around content structure

Mitigation:

- validate Phaser Editor on a real production-style slice
- keep the first content model small and opinionated

### Native Feel Risk

A web game can still feel webby if the shell and runtime are sloppy.

Mitigation:

- full-screen only
- no browser chrome
- tight launch/resume behavior
- careful input/audio/performance testing on device

### Split Runtime Complexity

Parent and child will still be different runtime stacks.

Mitigation:

- keep backend contracts shared
- avoid sharing UI code as a goal
- treat the split as intentional

## Migration Plan

### Phase 0: Decision Spike

Goals:

- prove whether Phaser can hit the target feel on iPad
- validate the native shell approach
- validate Convex and Clerk handoff in the game

Exit criteria:

- a polished vertical slice exists on real iPad hardware

### Phase 1: Freeze New RN Child-World Investment

Goals:

- stop major expansion of the current React child renderer
- keep only maintenance work there

Exit criteria:

- no major child-world feature work continues on the RN renderer

### Phase 2: Stand Up The Child Game Workspace

Goals:

- create `apps/kids-game`
- stand up Phaser runtime structure
- wire basic shell integration
- connect to Convex with authenticated child session data

Exit criteria:

- the game launches inside the shell and loads real child state

### Phase 3: Build The First Vertical Slice

Goals:

- one room or world
- rich touch interactions
- animation and audio
- unlock-driven content visibility
- ticket request flow

Exit criteria:

- one polished slice proves feel, performance, and backend integration

### Phase 4: Establish Authoring And Release Flow

Goals:

- define the Phaser Editor / content export workflow
- define shared manifest generation
- define R2 release packaging
- define Convex release selection

Exit criteria:

- content can be authored, published, and loaded cleanly

### Phase 5: Parent Integration

Goals:

- ensure approvals, notifications, and state updates work end to end
- ensure parent-configurable settings influence the child runtime where needed

Exit criteria:

- family coordination features work with the new child runtime

### Phase 6: Retirement

Goals:

- remove the React child renderer
- retire or narrow the current world editor
- simplify repo structure around the Phaser path

Exit criteria:

- there is one child runtime and one primary child authoring path

## Recommendation Validity Conditions

This proposal is a good idea if:

- the team wants to stay in TypeScript end to end
- the product target is 2D and iPad-first
- Phaser can prove the feel in a real device spike
- the team values Convex/Clerk/native-shell simplicity more than Unity editor maturity

This proposal is a bad idea if:

- a production spike feels noticeably webby
- the authored animation / content workflow is not good enough
- the team realizes it actually wants Unity-grade editor tooling
- performance on real iPad hardware is not comfortably strong

## Open Questions

- Should the child runtime use Phaser alone, or Phaser plus a small supporting UI layer?
- Should the parent and child stay in one native shell or split later?
- How much of the current character system should remain backend-prepared versus runtime-authored?
- How much child content should be shipped locally versus loaded from R2?
- Is Phaser Editor sufficient for the actual content team workflow?

## Final Call

If the product wants a `Sago Mini World`-style child experience but the team's center of gravity is still TypeScript, Convex, Clerk, and the web ecosystem, Phaser is the most promising alternative to Unity.

The clean version is:

- React / Expo for parent surfaces
- Phaser for the child game runtime
- a thin native shell for iPad distribution
- Convex for state and workflows
- Clerk for auth
- R2 for assets and release content

The real decision should not be made from docs alone.

If this proposal is taken seriously, the next step should be a short but real production-style spike on iPad hardware. That spike should decide the path, not abstract debate.
