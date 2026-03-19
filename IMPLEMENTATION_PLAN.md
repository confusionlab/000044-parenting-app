# Parenting App Implementation Plan

## Current Architecture Note

The child-side architecture in this repository has changed.

Current asset-storage note: older references in this document to Cloudflare R2 or CDN-hosted game-world assets are obsolete. The current repo uses Unity-authored assets for the child world, local `packages/game-world-content/assets-source` image files for authored-content validation during compile, and Convex storage for user-uploaded images.

Use [unity-migration.md](./unity-migration.md) and [UNITY_IMPLEMENTATION_PLAN.md](./UNITY_IMPLEMENTATION_PLAN.md) as the source of truth for:

- the separate child app
- the native iOS shell hosting Unity
- the native `Clerk -> Convex -> Unity` bridge
- the retirement of the old in-app React kid renderer and standalone web world editor

This document still describes the broader product and parent/backend scope, but any older references here to `kid mode`, the React child renderer, or the web `world-editor` should be treated as historical context rather than the current architecture.

## Purpose

This plan is the execution entry point for implementing the product defined in [concept.md](./concept.md) and [spec.md](./spec.md).

Use [AGENTS.md](./AGENTS.md) as the repository-level execution guidance for framework selection, official-doc-first behavior, software practices, UI tone, and testing defaults.

The target is straightforward:

- implement v1 end-to-end
- include everything already decided
- exclude only explicitly deferred v2 items
- do not rely on mock data, fake flows, placeholder TODO paths, or half-wired features
- build the system as if it is intended to ship after real testing and bug fixing

The user will configure external service credentials and project setup for Convex, Clerk, and related providers separately. Implementation should still wire the real integration boundaries, real schemas, and real runtime flows.

---

## Product Scope

Implement all decided v1 functionality:

- parent auth through Confusion Lab / Clerk-backed accounts
- family-scoped tenancy
- multiple parents per family
- multiple children per family
- child-app launch from a parent-authenticated session
- parent-controlled child-app exit/switching with PIN protection
- parent web dashboard
- parent native app
- separate child app with native shell + Unity runtime
- parent quick-add actions
- child-submitted action requests with parent approval/rejection
- points, tickets, quests, and history
- append-only event model with correction flows
- child world-first experience
- personal and shared family progression
- product-authored `game_world` content
- non-Unity script/config tooling that still supports parent/backend systems
- parent-configurable `game_world` parameters
- character runtime with hybrid authored/scripted/LLM blocks
- prepared character message generation and replacement
- Cloudflare R2 asset pipeline
- mini-game bridge boundary

Do not implement v2/deferred items:

- PostHog
- Sentry
- parent editing generated character lines
- unrestricted parent world authoring
- arbitrary embedded scripting in authored content

---

## Delivery Rules

The implementation agent should treat these as hard requirements:

- no mock data for core flows
- no fake local JSON pretending to be backend state once real Convex integration exists
- no placeholder pages that imply a feature exists when it does not
- no leaving major flows half-connected behind TODO comments

If external credentials are missing:

- wire the integration for real
- keep startup/runtime failures explicit and honest
- do not replace the real system with mock fallbacks

---

## Architecture Targets

### Monorepo

Use a Turborepo monorepo with clear package boundaries.

Recommended top-level structure:

- `apps/web`
- `apps/native`
- `apps/kids-native-shell`
- `apps/kids-unity`
- `packages/domain`
- `packages/convex`
- `packages/kids-contracts`
- `packages/ui-web`
- `packages/ui-native`
- `packages/design-tokens`
- `packages/game-world-schema`
- `packages/game-world-content`
- `packages/tooling`

### App responsibilities

- `apps/web`
  - parent-only surface in v1
  - dashboard, config, approvals, history, family management
- `apps/native`
  - parent-only mobile surface
  - launches the separate child app when needed
- `apps/kids-native-shell`
  - native child-app host
  - auth, Convex bridge, lifecycle, and native integrations
- `apps/kids-unity`
  - Unity child runtime and primary child-content authoring surface

### Shared packages

- `packages/domain`
  - pure domain types, commands, event payload types, validation, progression rules
- `packages/convex`
  - Convex schema, queries, mutations, actions, auth helpers, read models
- `packages/kids-contracts`
  - child bootstrap payloads and native-to-Unity bridge contracts
- `packages/game-world-schema`
  - temporary shared schemas for generated exports and parent/backend-facing configuration
- `packages/game-world-content`
  - temporary shared content catalogs, manifests, and non-Unity configuration that still support parent/backend flows

---

## Locked Technical Decisions

These should be treated as settled, not revisited during implementation:

- backend is Convex
- auth is Clerk-backed Confusion Lab account identity
- family is the tenancy boundary
- web is parent-first only in v1
- native parent app is parent-only and launches the separate child app
- child runtime is Unity hosted inside a thin native shell
- Unity Editor is the child-content authoring source of truth
- v1 is online-only
- `map -> game_world` is the world structure
- `game_world` is the free-movement loaded unit
- Rive is optional for character/hero objects, never the source of truth
- product-authored `game_world` content is mutable, with stable IDs and explicit migrations for breaking changes
- content lives in repo, heavy assets publish to Cloudflare R2
- Unity-authored content exports generated manifests for backend and parent surfaces
- prefabs are flattened at compile time for runtime
- preview should use exported/compiled output where applicable
- child action requests require parent approval
- ticket requests require parent approval
- parent notes are passed verbatim in v1, subject only to length limits
- parent notes are always relevant character context in v1
- character output is hybrid:
  - literal pools
  - weighted random authored variants
  - template lines with variable substitution
  - live scripted fact blocks
  - tightly bounded LLM blocks
- LLM use is cheap/fast and heavily scaffolded, not open-ended creative generation
- ordinary action logs do not trigger LLM preparation by default
- high-signal events do trigger preparation refresh
- preparation jobs are debounced briefly, but action/note submission is never debounced
- there is one current prepared message pack per child and occasion/reason, plus immutable served-message history
- v1 ships one primary character, but architecture must support future multiple characters
- quests begin counting only after activation/announcement
- streaks use family local date boundaries and reset at 12:00 a.m. local time in v1
- co-op behavior exists only at the quest layer, not the action layer

---

## V1 Build Order

Implementation should proceed in this order so every layer stays real and integrated.

### Phase 0: Repo and toolchain foundation

Deliverables:

- initialize the monorepo from official Turborepo scaffolding rather than hand-assembling the initial workspace
- check the latest official Turborepo documentation first
- prefer the official `create-turbo@latest` path
- prefer the official React Native example if it still matches the current latest stable Expo/Next stack well enough for this repo
- otherwise use the base official `create-turbo@latest` scaffold and add the required apps/packages intentionally
- set package manager and workspace config
- set TypeScript project references
- set lint/format/test toolchain
- set shared config packages
- configure web/native/editor app shells
- configure minimal CI-quality scripts

Done when:

- workspace installs cleanly
- all apps/packages typecheck
- task graph works through Turbo

### Phase 1: Domain model and content contracts

Deliverables:

- implement shared domain types for family, child, points, tickets, quests, approvals, events, balances, and progression
- define stable IDs and content versioning rules
- define `game_world` authoring schemas
- define script-pack schemas
- define compile contracts from authored JSONC to runtime manifests

Done when:

- all core models are validated from shared schema packages
- compile contracts are explicit and test-covered
- no app invents its own duplicate domain types

### Phase 2: Convex backend core

Deliverables:

- Convex schema for config, events, read models, approvals, prepared messages, served-message logs, parent PIN state, family membership, and configurable parameter values
- real mutations/queries/actions for:
  - family bootstrap
  - child profile selection
  - parent quick-add actions
  - child action submission
  - parent approval/rejection
  - notes
  - tickets
  - quests
  - kid session open
  - prepared message generation
- deterministic progression engine wiring
- idempotency support

Done when:

- every core product write path exists as a real Convex command
- every child/parent surface can be backed by a real read model
- no core product state is stored only in local component state

### Phase 3: Auth and tenancy integration

Deliverables:

- Clerk integration boundaries for web/native
- family membership resolution from authenticated parent
- invite flow model and acceptance flow
- kid-mode handoff and parent PIN model
- route guards / surface guards

Notes:

- external Clerk/Convex project setup is user-supplied
- implementation should still include the real auth plumbing and guarded runtime paths

Done when:

- unauthorized access is blocked at query/mutation boundaries
- parent/kid surface switching respects family scope and PIN rules

### Phase 4: Parent product surfaces

Deliverables:

- web parent dashboard
- native parent dashboard
- quick-add flow
- action list, points, tickets, quests config panels
- AI personalization panel
- family/child management
- approvals inbox for actions and tickets
- history and correction flows

UI direction:

- minimal
- clear
- low-copy
- simple labels
- no decorative verbosity

Done when:

- parent can fully operate the product from real backend data
- no panel is present without full write/read functionality

### Phase 5: Kid product surfaces

Deliverables:

- kid-mode shell in native app
- child selector handoff from parent surface
- parent PIN exit
- world-first home
- overlay with points, quests, tickets
- ticket request flow
- recent activity and reward history visibility where required

Done when:

- kid can enter and use the real progression state without admin UI leakage

### Phase 6: `game_world` runtime

Deliverables:

- compiled manifest loader
- configurable parameter application
- React Native `game_world` renderer
- camera/pan behavior
- visibility/state logic
- object interaction system
- base behavior module library
- map navigation between `game_world`s
- support for personal and shared progression state

Initial behavior module targets:

- state toggle
- open/close
- reveal/hide
- move between points
- game-world item gate
- use item on target
- navigation link
- play animation

Done when:

- authored `game_world` content renders from compiled manifests
- interactions work through declarative logic, not hardcoded per-screen JSX

### Phase 7: Character runtime and prepared messages

Deliverables:

- script-pack compiler/runtime
- literal pool selection
- weighted randomization
- template variable substitution
- live fact blocks
- bounded LLM blocks
- prepared message storage and replacement
- served-message logging
- recurring and event-triggered preparation jobs
- debounce of preparation jobs

High-signal triggers:

- parent note
- quest completion
- unlock grant
- ticket purchase
- streak/milestone events

Done when:

- child open always resolves to either a prepared pack or a truthful fallback
- no open-ended LLM output mutates progression state

### Phase 8: World editor and content pipeline

Deliverables:

- localhost web editor
- local Node file API
- load/save authored JSONC content
- map and `game_world` management
- prefab authoring
- placement editing
- behavior component editing
- configurable parameter editing
- script-pack authoring
- compile pipeline
- preview pipeline using compiled manifests
- R2 publish tooling for assets

Done when:

- a new `game_world`, prefab, behavior setup, or script pack can be authored in UI, saved to repo, compiled, previewed, and consumed by runtime

### Phase 9: Mini-game bridge

Deliverables:

- narrow session payload contract
- result submission contract
- backend validation path

Done when:

- mini-games can be launched from `game_world` objects without bypassing progression rules

### Phase 10: Hardening and ship pass

Deliverables:

- end-to-end tests for core flows
- unit tests for progression and compilers
- integration tests for key Convex functions
- content validation checks
- error states and empty states with minimal UI copy
- performance cleanup
- docs for local run commands

Done when:

- critical flows are test-covered
- repo can be run locally without hidden manual steps besides provider credentials

---

## Testing Strategy

Testing is part of implementation, not post-work.

### Unit tests

- domain rules
- progression calculations
- idempotency behavior
- quest template evaluation
- ticket approval and balance deduction logic
- script-pack assembly
- `game_world` compile pipeline
- declarative logic evaluation

### Integration tests

- Convex commands and queries
- auth/tenancy guards
- family membership behavior
- parent note to prepared-message regeneration
- child action approval flow

### App tests

- parent quick-add
- child action submission
- ticket request approval
- kid-mode handoff and PIN exit
- `game_world` interaction basics

### Content validation

- schema validation on authored JSONC
- asset reference validation
- script-pack validation
- prefab/placement/link validation

---

## Implementation Quality Rules

### Domain and state

- keep business logic out of components
- keep Convex functions thin where possible and route deterministic logic into shared packages
- centralize schema validation
- use stable identifiers everywhere
- preserve append-only event history for user actions and approvals

### UI

- keep copy short
- keep labels direct
- avoid explanatory paragraphs in screens
- avoid over-designed styling
- keep components small and replaceable
- preserve a friendly tone without adding fluff

### `game_world` and editor

- no arbitrary eval or embedded scripting
- no renderer-specific logic in content files
- keep content files deterministic and diff-friendly
- compile once, render many

### AI

- keep prompts small and structured
- bound outputs tightly
- keep model usage replaceable
- do not let the model mutate progression state
- prefer deterministic scripted assembly over generation whenever possible

---

## Definition Of Done

The project should be considered done for v1 only when all of the following are true:

- every decided v1 feature from the spec exists in working code
- all core flows are connected to real backend paths
- no core feature depends on mock data
- authored `game_world` and character content can be created through the editor and consumed by runtime
- parent and kid experiences work against the same real family-scoped state
- approvals, corrections, progression, and prepared messages are end-to-end
- local developer setup is documented
- test coverage exists for the major risk areas

---

## Explicit Non-Goals During Implementation

Do not spend time on:

- analytics setup
- monitoring setup
- cosmetic UI polish beyond a clean usable baseline
- speculative v2 features
- premature renderer abstraction beyond what is needed to preserve the `game_world` contract
- extra service decomposition

---

## First Execution Task

The first implementation pass should:

1. bootstrap the monorepo and package structure
2. encode the shared domain and schema contracts
3. stand up the real Convex package structure
4. establish the `game_world` content schema/compile pipeline
5. create the minimal real app shells for web, native, and world editor

No feature UI should be built before the shared contracts and backend package boundaries are in place.
