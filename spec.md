# Kids Reward & Adventure System - Architecture Spec

## 1. Purpose

This document translates the product concept in `concept.md` into a system architecture spec.

The core requirement is to support two parallel motivational systems from the same real-life activity stream:

- real-world rewards via points and tickets
- permanent game-world growth via quests and unlocks

These systems must remain conceptually and technically separate, while sharing a common action history.

---

## Core Parent Flow

This architecture should optimize first for the parent's everyday workflow, not for deep configuration.

### Dashboard-first interaction

When the parent opens the app, the primary surface should be a **quick add dashboard** for logging actions.

The default parent flow is:

1. open app
2. tap a visible action from the dashboard
3. choose the recipient child or children if needed
4. commit the action quickly

Deeper setup should live behind a separate **Configure** entry.

### Configuration model

The configuration area should be organized into **four core panels** and **two deeper personalization panels**:

1. `Action List`
2. `Points`
3. `Tickets`
4. `Quests`
5. `AI Personalization`
6. `World Personalization`

The first four panels are the operational core.
The last two panels provide optional depth and personalization.

### Architecture implications

- The parent dashboard needs a dedicated quick-add read model, not just a generic actions table.
- Actions and tickets both need category support and optional subcategory hierarchy.
- Actions and tickets both need optional rate-limit rules.
- Quests need modular condition templates, size/scale, queue state, and default/generated fallback support.
- AI personalization needs structured family-safe context storage.
- World personalization needs structured text inputs plus referenced media assets.

---

## Core Child Flow

The child experience should be world-first, character-first, and UI-light.

### World-first interaction

When the child opens the app, the default surface should be the main world, not a dashboard or menu.

The default child flow is:

1. open app
2. land directly in the current world
3. receive a character greeting contextualized to the day and recent progress
4. optionally open a simple UI overlay for points, quests, and tickets
5. return to exploring the world

### Child UI model

The child-facing overlay should stay intentionally small and consist of three core panels:

1. `Points`
2. `Quests`
3. `Tickets`

The world remains the primary canvas.

### Character-runtime implications

- The runtime character system should be based on pre-authored script templates, not fully freeform generation.
- The system should support a rotating day-based script calendar with holiday and milestone overrides.
- Runtime prompts should combine authored script scaffolding with structured child/family context.
- Parent free-form notes should be available as optional contextual inputs for shout-outs and affirmations.
- Repeat app openings should be context-aware so the greeting can adapt when it is not the first visit of the day.

### Child-world implications

- The world should be a simple 2D / 2.5D pannable environment.
- Large world growth should be navigated through a map between modular regions rather than one infinite continuous space.
- Interactive objects may launch isolated full-screen mini-games.
- World content should be fetched through data-driven content definitions so regions and objects can scale over time.

---

## 2. Architecture Goals

### Goals

- Preserve strict separation between reward economy and world progression.
- Keep historical action data immutable and auditable.
- Let parents configure behavior shaping quickly without breaking past data.
- Let the product own the game-content library while parents define quest conditions.
- Support multiple clients with consistent shared state across parent and kid experiences.
- Keep the data model forward-compatible with future multi-child families, including child-specific progression and shared family progression.
- Allow AI-assisted setup without making AI the source of truth.

### Non-goals

- Fully open-ended world authoring by parents.
- Direct child freeform control over rewards, balances, or unlock grants.
- Tight coupling between mini-games and the core progression engine.
- Microservice decomposition in the first version.

---

## 3. Recommended System Shape

Start with a **modular monolith backend** and **two client surfaces**:

- `Parent app`: quick-add action logging, configuration panels, reward management, and quest queue management
- `Kid app`: world-first experience, character greetings, simple overlay panels, quest progress, and recent reward activity
- `Backend API`: authentication, config management, event ingestion, derived read models
- `Progression engine`: evaluates logs into balances, quest progress, achievements, and world state
- `Character runtime`: composes authored script templates with structured context and produces child-facing greetings
- `Content library`: product-authored unlock definitions, world nodes, character assets, copy metadata
- `AI assistant`: generates draft config only; parents review before publish

This gives clean boundaries without the operational overhead of multiple services.

---

## 4. Core Architectural Principles

### 4.1 Config, events, and derived state are separate

The system should maintain three layers:

- `Config`: current parent-authored definitions such as actions, point types, ticket rewards, quests, AI personalization, and world personalization
- `Events`: immutable history such as action completions, parent notes, ticket requests/purchases, kid session opens, and quest completions
- `Read models`: computed views such as current balances, active quest progress, world map state

This separation keeps editing safe and allows the system to recompute state when rules evolve.

### 4.2 Append-only action history is the source of truth

When a parent logs an action, the system writes an append-only event containing a snapshot of the action definition at that moment.

The event must store enough data to evaluate rewards and quests later without depending on mutable config names or references.

Mistakes should be handled by follow-up correction events, not by mutating or deleting committed history rows.

### 4.3 Reward economy and world progression share input, not currency

Both loops observe the same action log, but they output to different ledgers:

- `Reward ledger`: point balances and ticket purchase records
- `World progression ledger`: quest progress, achievement grants, unlock grants

No feature may let points buy achievements or let achievements create any additional point-like reward value.

### 4.4 Product-authored content, parent-authored conditions

Parents define what behavior matters.
The product defines what world content can be unlocked.

Quests are therefore composed from:

- a parent-selected condition template and parameters
- a system-selected unlock payload from the content library

### 4.5 Read-heavy kid experience, write-heavy parent experience

The kid app should mostly consume derived views.
The parent app is where most writes happen.

This reduces accidental mutation paths and keeps child-facing complexity low.

---

## 5. High-Level Component Model

```mermaid
flowchart LR
    P["Parent App"] --> API["Backend API"]
    K["Kid App"] --> API
    API --> CFG["Config Module"]
    API --> EVT["Event Store / Ledger"]
    API --> ENG["Progression Engine"]
    ENG --> READ["Read Models"]
    CFG --> ENG
    LIB["Content Library"] --> ENG
    AI["AI Config Assistant"] --> CFG
    READ --> API
    MG["Mini-games"] --> API
```



### Parent app responsibilities

- render the quick-add dashboard
- manage action definitions, point types, ticket catalog, quest queue, and personalization panels
- log or approve child actions with explicit recipient selection
- capture optional free-form notes/shout-outs that can feed the child-facing character context
- publish config changes
- review AI-generated setup drafts

### Kid app responsibilities

- render the child's personal world and, where applicable, the shared family world
- request and display character greetings on entry
- open a simple three-panel overlay for points, quests, and tickets
- show active quests and progress
- submit ticket requests for parent approval
- present character reactions and lightweight narrative
- launch optional mini-games

### Backend responsibilities

- enforce family/child authorization
- persist config and events
- evaluate progression rules
- expose stable read APIs for both apps

---

## 6. Domain Model

### 6.1 Core tenancy entities

- `family`
- `parent_user`
- `child_profile`
- `family_world`

All config, logs, balances, and world state are family-scoped, with most progression child-scoped plus an additional shared family-world scope.

### 6.2 Parent-authored config entities

- `catalog_category`
  - id, family_id, panel_type, name, parent_category_id, sort_order, status
- `point_type`
  - id, family_id, name, icon, status
- `action_definition`
  - id, family_id, name, point_type_id, points_awarded, category_id, tags, rate_limit_policy, dashboard_visibility, status, sort_order
- `ticket_definition`
  - id, family_id, name, point_type_id, cost_points, category_id, rate_limit_policy, status, sort_order
- `quest_definition`
  - id, family_id, name, scope_type, template_type, template_params, scale, optional_timebox, source_type, status
- `quest_queue_entry`
  - id, family_id, owner_scope_type, owner_scope_id, quest_definition_id, position, activation_rule, manual_priority_override
- `ai_personalization_profile`
  - id, family_id, tone_prefs, communication_prefs, child_context, special_days, safety_status, updated_at
- `world_personalization_profile`
  - id, family_id, themed_preferences, text_inputs, image_asset_refs, updated_at

Config rows are mutable, but changes should be versioned for auditability.

### 6.3 Product-authored content entities

- `unlock_definition`
  - id, theme, size_class, world_node_type, asset_refs, narrative_copy
- `unlock_pool`
  - grouping of unlocks eligible for a quest scale or theme
- `character_script_template`
  - id, day_key, season_key, holiday_key, lifecycle_phase, script_scaffold, tone_rules
- `world_region_definition`
  - id, world_scope_type, region_key, map_position, theme, asset_refs, navigation_rules
- `world_object_definition`
  - id, region_key, object_type, interaction_type, asset_refs, unlock_binding
- `world_layout_definition`
  - graph/tree metadata for map structure and navigation

These entities are owned by the product, not the parent.

### 6.4 Immutable event entities

- `action_logged`
  - event_id, family_id, recipient_scope, occurred_at, action_snapshot, source, actor_id, idempotency_key
- `action_voided`
  - original_event_id, family_id, recipient_scope, voided_at, reason, actor_id
- `parent_note_logged`
  - event_id, family_id, recipient_scope, note_type, note_text, created_at, actor_id
- `kid_session_opened`
  - event_id, family_id, child_id, opened_at, local_date, session_sequence
- `points_adjusted`
  - for admin corrections only; rare and explicitly audited
- `ticket_purchase_requested`
  - request_id, family_id, child_id, ticket_definition_snapshot, point_type_snapshot, requested_at
- `ticket_request_rejected`
  - request_id, family_id, child_id, rejected_at, actor_id, reason
- `ticket_purchased`
  - request_id, ticket_definition_snapshot, recipient_scope, point_type_snapshot, cost_snapshot, purchased_at, actor_id
- `quest_completed`
  - quest definition snapshot, owner_scope, completed_at
- `unlock_granted`
  - unlock definition id, owner_scope, granted_at

### 6.5 Read model entities

- `quick_add_actions_view`
- `child_home_view`
- `point_balance_view`
- `ticket_catalog_view`
- `ticket_request_status_view`
- `ticket_purchase_history_view`
- `active_quest_progress_view`
- `child_world_view`
- `world_map_view`
- `family_world_view`
- `recent_activity_view`
- `parent_config_summary_view`
- `pending_ticket_requests_view`
- `daily_character_context_view`
- `character_context_view`

Read models can be rebuilt from config and events.

---

## 7. Source of Truth Rules

### Action logging

`action_logged` is the authoritative record of a completed behavior.

Each event must snapshot:

- action name
- point type id and display name
- points awarded
- relevant tags or category metadata
- the recipient scope and family scope
- local and canonical timestamps

This protects history from later action edits or deletions.

### Recipient scope

Parents need to be able to log an action for:

- one child
- multiple explicitly selected children
- all children in the family

The system should not treat "for multiple children" as a vague label. It should expand into explicit per-recipient attribution so each child's balances and personal quest progress remain deterministic.

Recommended model:

- UI allows multi-select recipient entry
- backend writes one `action_logged` event per recipient child
- shared/co-op quest evaluation can observe the same batch through a shared submission id if needed

The quick-add dashboard should be driven from `quick_add_actions_view`, which can prioritize frequently used actions, category grouping, and recipient selection state without changing the underlying action definition model.

### Parent notes

Parents should be able to record free-form notes and shout-outs alongside action logging.

These notes should be stored as append-only contextual events, for example `parent_note_logged`.

Important constraint:

- parent notes may influence character dialogue
- parent notes must not directly change points, quest progress, or unlocks

### Action corrections

Parents will sometimes log actions that did not actually happen.

The correction model should be:

- keep `action_logged` append-only
- record `action_voided` when a committed action should no longer count
- optionally let the UI do “replace” as `action_voided` plus a new `action_logged`

Derived balances, ticket purchasing power, and quest progress should all be computed from the net effect of active action events after voids are applied.

Do not rewrite or physically delete committed action history in normal product flows.

### Point balances

Current balances are derived from logged actions and audited adjustments.

Do not store a mutable balance as the only truth source.
Caching a balance table is fine, but it must be derivable.

### Rate limits and availability

Action definitions and ticket definitions may optionally include rate-limit rules.

These should be modeled as config, not hardcoded behavior.

Examples:

- once per day
- once per week
- max N times in a rolling window

Rate-limit validation should happen on the write path by checking recent relevant event history.
The UI should also expose current availability through read models so parents can see when an action or ticket is currently limited.

### Ticket requests and purchases

On the child side, selecting a ticket should create a `ticket_purchase_requested` event or equivalent pending request record.

That request is not yet the purchase.

The standard child flow should be:

1. child requests ticket
2. parent approves or rejects
3. on approval, points are spent and `ticket_purchased` is written

The purchase event is the durable record that the reward was chosen and should happen in real life. It is not separate from the reward concept; the ticket purchase is the reward artifact.

The purchase event must snapshot:

- ticket name
- point type id and display name
- point cost
- child and family scope
- request linkage if applicable
- purchase timestamps

Changing or deleting a current ticket definition must not alter past ticket request or purchase records.

Point deduction and purchase recording should occur atomically on approval.

### Quest progress

Quest progress is derived from immutable action events against the quest template and parameters active for that owner scope.

Quest completion writes a durable `quest_completed` event and an `unlock_granted` event. The granted unlock is permanent.

Owner scopes should support:

- `child`
- `family_shared`

This allows the product to support both individual quests and co-quests.

### Config publication

Parent edits should be saved as drafts and published as a new config version.
The kid app should consume only published config and derived state.

This avoids child-facing state jumping during partial edits.

---

## 8. Progression Engine

The progression engine is a deterministic domain module that reacts to new events.

### Responsibilities

- award points to the appropriate point-type ledger
- evaluate all active quests affected by a new action
- apply void/correction events to previously derived state
- detect quest completion exactly once
- select and grant an unlock from the appropriate content pool
- update read models for balances, ticket request state, ticket purchase history, quest progress, personal world state, and shared family world state
- emit structured character context for the kid app

### Evaluation model

Recommended approach:

1. Persist event.
2. Enqueue a lightweight progression job.
3. Recompute only the affected child and affected quest/read models.
4. Write derived updates transactionally where possible.

This keeps the ingest path simple while avoiding full-world recalculation on every action.

For multi-recipient action submissions, the engine should process all child-attributed events from the same submission batch together so co-op quest evaluation sees a consistent picture.

### Character runtime

The runtime character layer should consume structured context, not raw database state.

Recommended inputs:

- authored script template for the relevant calendar day
- holiday/seasonal overrides
- lifecycle/milestone markers
- recent actions and point gains
- quest and unlock events
- parent notes/shout-outs
- AI personalization profile

Recommended output:

- a bounded greeting payload for the child home screen
- optional badge/overlay presentation hints for achievements and celebrations

The runtime model should adapt authored scaffolding rather than generate the entire experience from scratch.

### Idempotency

All write-side commands must accept an `idempotency_key`.

This is required for:

- retry-safe parent quick logging
- flaky network conditions
- duplicate submit protection
- offline sync reconciliation

---

## 9. Quest Architecture

### 9.1 Quest template system

Quests should be created from a constrained template catalog, not arbitrary logic.

Initial templates:

- `action_count`
- `point_total_by_type`
- `streak_by_action`
- `timeboxed_action_count`
- `timeboxed_point_total`
- `co_action_count`
- `co_streak_by_action`

Each template has a typed parameter schema.

Quest definitions should also support:

- `source_type = parent_created`
- `source_type = system_generated_default`

This lets the product provide fallback quests when parents have not configured enough special quests yet.

Example:

- `action_count`
  - `action_definition_id`
  - `target_count`

### 9.2 Active quest queue

Each child should have a small active quest set, with queued quests waiting in backlog.

Recommended rules:

- max 5 active quests
- activation can be manual or automatic from queue order
- completion immediately frees a slot
- newly activated quests start from their activation timestamp unless explicitly marked retroactive

In multi-child families, the system should maintain:

- per-child active quest queues for personal progress
- a family/shared active quest queue for co-op progress

Default behavior:

- newly created quests enter the queue automatically
- parents may manually reorder or promote a quest when it is especially relevant

### 9.3 Unlock assignment

Parents choose the quest condition and scale.
The system chooses the unlock.

Recommended unlock selection inputs:

- quest scale: small, medium, large
- current world theme or region
- already granted unlocks
- child personalization tags if enabled

The unlock grant must resolve to a concrete `unlock_definition_id` at completion time and be persisted.

For shared/co-op quests, the unlock should declare its destination scope:

- child personal world
- shared family world

---

## 10. Reward Architecture

The reward loop is:

- actions earn points in a point type
- child requests a ticket
- parent approves the request
- points are spent and the ticket purchase is recorded

This means a ticket is both:

- the user-facing reward object
- the backend record that the reward was selected and should be fulfilled in real life

It is not an owned inventory object with a later spend step.

### Recommended model

- `ticket_definition` is mutable parent-authored catalog/config
- `ticket_purchase_requested` captures pending child intent
- `ticket_purchased` is immutable purchase history
- point balances are derived from `action_logged`, `points_adjusted`, and approved `ticket_purchased` events

There is no ticket-inventory concept in the core model. Once approved and purchased, the ticket is represented only as purchase history. If the product later needs fulfillment tracking, that should be modeled as metadata on the request/purchase flow, not as a stored ticket inventory.

---

## 11. APIs and Module Boundaries

### Write-side commands

- `create/update/archive catalog category`
- `create/update/archive point type`
- `create/update/archive action definition`
- `create/update/archive ticket definition`
- `create/update/archive quest definition`
- `save AI personalization profile`
- `save world personalization profile`
- `publish config version`
- `log action`
- `log parent note`
- `void action`
- `request ticket purchase`
- `approve/reject ticket purchase request`
- `record kid session open`
- `reorder or activate quest queue`
- `approve/reject pending action` if approvals are supported

### Read-side queries

- quick-add dashboard actions
- parent dashboard summary
- parent configuration panels
- child home view
- child balances by point type
- ticket catalog with affordability state
- ticket request status
- ticket purchase history
- active quest list with progress
- personal world map state and unlocked nodes
- shared family world state and unlocked nodes
- recent activity feed
- pending parent ticket requests
- daily character greeting payload
- character context payload

### Internal modules

- `config`
- `events`
- `progression`
- `character-runtime`
- `world-content`
- `read-models`
- `ai-assistant`
- `notifications`

Keep these as code modules inside one backend before considering service extraction.

---

## 12. Sync, Offline, and Multi-Client Consistency

### Parent app

Parent action logging should work in low-connectivity conditions.

Recommended client behavior:

- append pending action logs locally
- assign client-generated idempotency keys
- sync in order when online
- show sync status per entry

For multi-child logging, the queued payload should preserve the selected recipient list and expand deterministically on sync.

### Kid app

The kid app can be read-optimized:

- local cache of published config and read models
- polling or push-based refresh
- no direct mutation of core state except narrow allowed flows like ticket requests or mini-game completion

For multi-child families, the kid app should be able to render:

- the current child's personal world
- the shared family world
- personal quests and co-op quests with distinct labeling

On app open, the kid app should:

- record the open/session if needed for greeting context
- request a child home payload containing world state, overlay panel data, and the current greeting payload
- tolerate regeneration of greeting copy without changing progression state

### Consistency model

Eventual consistency is acceptable if progression updates are fast.
Target a visible refresh within a few seconds after an action is logged.

---

## 13. AI Systems Boundaries

The product uses two different AI roles:

- a `config assistant` for parent setup
- a `runtime character system` for child-facing greetings and reactions

### 13.1 Config assistant

The config assistant is a draft generator, not a runtime decision maker.

Allowed responsibilities:

- convert parent goals into draft actions, point types, rewards, and quests
- suggest quest scales and queue composition
- generate initial personalization suggestions

Disallowed responsibilities:

- directly granting rewards or unlocks
- mutating balances outside normal command paths
- inventing unsupported quest logic

Integration contract:

- output structured config proposals matching manual configuration schemas
- require parent review and explicit publish

### 13.2 Runtime character system

The runtime character system should personalize pre-authored content, not invent the whole experience from scratch.

Allowed responsibilities:

- adapt the authored daily script to the child’s context
- reference recent actions, point gains, quests, unlocks, and approved parent notes
- adjust greeting wording for repeat opens versus first open of the day
- present celebration copy for achievements and world changes

Disallowed responsibilities:

- changing points, quests, or unlock state
- inventing facts not present in structured context
- bypassing parent approval flows

Integration contract:

- prompt inputs come from structured context plus an authored script scaffold
- outputs should be bounded child-facing copy payloads, not open-ended world-state mutations

---

## 14. Mini-Game Integration

Mini-games should be isolated integrations, not peers of the progression engine.

Recommended model:

- mini-game receives a limited session payload from the backend
- mini-game can emit approved result events through a narrow API
- core backend validates those events before applying progression effects

Mini-games must never write balances, quest completion, or unlock grants directly.

---

## 15. Security and Privacy

### Requirements

- family-scoped authorization on every read and write
- minimal child PII
- audit trail for parent/admin adjustments
- secure storage for personalization inputs and generated assets
- role separation between parent controls and kid-facing access
- authorization checks for per-child data versus shared family-world data

### Safety notes

- AI personalization should use allowlisted profile inputs, not unrestricted child chat history
- character responses should be generated from structured context where possible
- image generation outputs should be stored as content assets, not treated as executable config

---

## 16. Suggested Persistence Strategy

Recommended initial stack:

- `PostgreSQL` for config, events, and read models
- `Object storage` for generated assets and content bundles
- `Background job queue` for progression recompute and notifications

### Why Postgres first

- strong transactional guarantees for command + event writes
- easy JSON support for quest params and snapshots
- simple path to materialized read models
- enough scale for an MVP and beyond

Avoid introducing separate event-store infrastructure unless replay volume or operational needs clearly justify it.

---

## 17. Implementation Phases

### Phase 1: core MVP

- family, parent, and child accounts
- point types, actions, rewards, quests CRUD
- append-only action log with correction events
- derived balances by point type
- quest template engine with 2-3 templates
- unlock grants and basic world map rendering
- child home flow with world-first entry and simple three-panel overlay
- parent-approved ticket request flow
- runtime character greetings based on authored script scaffolds plus structured context
- parent publish flow

### Phase 2: richer progression

- active quest queue automation
- character context and reactions
- offline-first parent logging
- basic mini-game bridge

### Phase 3: intelligence and content scale

- AI setup assistant
- personalization-driven unlock theming
- expanded content library
- live ops content updates

---

## 18. Open Decisions

These items should be resolved before implementation locks in:

- whether quests start tracking only after activation or can count historical actions
- whether parents log actions directly or children can submit actions for approval
- exact streak semantics across time zones, late-night usage, and missed-day grace periods
- whether a shared/co-op action requires one combined parent log, separate per-child confirmations, or either

---

## 19. Summary

The recommended architecture is a modular monolith with:

- parent-managed config
- append-only action/event history with correction events
- deterministic progression evaluation
- product-authored unlock content
- derived read models for fast kid and parent experiences

The key architectural decision is to treat real-life rewards and world progression as separate ledgers reacting to the same action stream. That preserves the product's core design principle while keeping the system extensible.
