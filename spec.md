# Kids Reward & Adventure System - Architecture Spec

## 1. Purpose

This document translates the product concept in `concept.md` into a system architecture spec.

The core requirement is to support two parallel motivational systems from the same real-life activity stream:

- real-world rewards via points and tickets
- permanent game-world growth via quests and unlocks

[These systems must remain conceptually and technically separate, while sharing a common action history.]()

---

## 2. Architecture Goals

### Goals

- Preserve strict separation between reward economy and world progression.
- Keep historical action data immutable and auditable.
- Let parents configure behavior shaping quickly without breaking past data.
- Let the product own the game-content library while parents define quest conditions.
- Support multiple clients with consistent shared state across parent and kid experiences.
- Allow AI-assisted setup without making AI the source of truth.

### Non-goals

- Fully open-ended world authoring by parents.
- Direct child freeform control over rewards, balances, or unlock grants.
- Tight coupling between mini-games and the core progression engine.
- Microservice decomposition in the first version.

---

## 3. Recommended System Shape

Start with a **modular monolith backend** and **two client surfaces**:

- `Parent app`: configuration, action logging, approvals, reward management, quest queue management
- `Kid app`: world map, character, quest progress, earned unlocks, ticket visibility if desired
- `Backend API`: authentication, config management, event ingestion, derived read models
- `Progression engine`: evaluates logs into balances, quest progress, achievements, and world state
- `Content library`: product-authored unlock definitions, world nodes, character assets, copy metadata
- `AI assistant`: generates draft config only; parents review before publish

This gives clean boundaries without the operational overhead of multiple services.

---

## 4. Core Architectural Principles

### 4.1 Config, events, and derived state are separate

The system should maintain three layers:

- `Config`: current parent-authored definitions such as actions, point types, ticket rewards, quests
- `Events`: immutable history such as action completions, ticket purchases, quest completions
- `Read models`: computed views such as current balances, active quest progress, world map state

This separation keeps editing safe and allows the system to recompute state when rules evolve.

### 4.2 Immutable action history is the source of truth

When a parent logs an action, the system writes an append-only event containing a snapshot of the action definition at that moment.

The event must store enough data to evaluate rewards and quests later without depending on mutable config names or references.

### 4.3 Reward economy and world progression share input, not currency

Both loops observe the same action log, but they output to different ledgers:

- `Reward ledger`: point balances and purchased ticket records
- `World progression ledger`: quest progress, achievement grants, unlock grants

No feature may let points buy achievements or let achievements mint spendable tickets.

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

- manage action definitions, point types, ticket catalog, quest queue
- log or approve child actions
- publish config changes
- review AI-generated setup drafts

### Kid app responsibilities

- render the current world state and unlocked nodes
- show active quests and progress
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

All config, logs, balances, and world state are family-scoped, with most progression child-scoped.

### 6.2 Parent-authored config entities

- `point_type`
  - id, family_id, name, icon, status
- `action_definition`
  - id, family_id, name, point_type_id, points_awarded, tags, status, sort_order
- `ticket_definition`
  - id, family_id, name, point_type_id, cost_points, status
- `quest_definition`
  - id, family_id, name, template_type, template_params, scale, optional_timebox, status
- `quest_queue_entry`
  - id, family_id, quest_definition_id, position, activation_rule

Config rows are mutable, but changes should be versioned for auditability.

### 6.3 Product-authored content entities

- `unlock_definition`
  - id, theme, size_class, world_node_type, asset_refs, narrative_copy
- `unlock_pool`
  - grouping of unlocks eligible for a quest scale or theme
- `world_layout_definition`
  - graph/tree metadata for map structure and navigation

These entities are owned by the product, not the parent.

### 6.4 Immutable event entities

- `action_logged`
  - event_id, family_id, child_id, occurred_at, action_snapshot, source, actor_id, idempotency_key
- `points_adjusted`
  - for admin corrections only; rare and explicitly audited
- `ticket_purchased`
  - ticket definition snapshot, point_type snapshot, cost snapshot, purchased_at
- `quest_completed`
  - quest definition snapshot, completed_at
- `unlock_granted`
  - unlock definition id, granted_at

### 6.5 Read model entities

- `point_balance_view`
- `ticket_catalog_view`
- `ticket_history_view`
- `active_quest_progress_view`
- `child_world_view`
- `recent_activity_view`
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
- the child and family scope
- local and canonical timestamps

This protects history from later action edits or deletions.

### Point balances

Current balances are derived from logged actions and audited adjustments.

Do not store a mutable balance as the only truth source.
Caching a balance table is fine, but it must be derivable.

### Ticket purchases

When points are spent on a real-life reward, the system writes a `ticket_purchased` event.

That event is the durable record that the reward was chosen and should happen in real life. It is not separate from the reward concept; the ticket is the reward artifact.

The purchase event must snapshot:

- ticket name
- point type id and display name
- point cost
- child and family scope
- purchase timestamps

Changing or deleting a current ticket definition must not alter past purchased tickets.

### Quest progress

Quest progress is derived from immutable action events against the quest template and parameters active for that child.

Quest completion writes a durable `quest_completed` event and an `unlock_granted` event. The granted unlock is permanent.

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
- detect quest completion exactly once
- select and grant an unlock from the appropriate content pool
- update read models for balances, ticket history, quest progress, and world state
- emit character reaction context for the kid app

### Evaluation model

Recommended approach:

1. Persist event.
2. Enqueue a lightweight progression job.
3. Recompute only the affected child and affected quest/read models.
4. Write derived updates transactionally where possible.

This keeps the ingest path simple while avoiding full-world recalculation on every action.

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

Each template has a typed parameter schema.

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

### 9.3 Unlock assignment

Parents choose the quest condition and scale.
The system chooses the unlock.

Recommended unlock selection inputs:

- quest scale: small, medium, large
- current world theme or region
- already granted unlocks
- child personalization tags if enabled

The unlock grant must resolve to a concrete `unlock_definition_id` at completion time and be persisted.

---

## 10. Reward Architecture

The reward loop is:

- actions earn points in a point type
- points are spent to purchase a ticket
- the purchased ticket is the durable system record of the real-life reward event

This means a ticket is both:

- the user-facing reward object
- the backend record that the reward was selected and should be fulfilled in real life

### Recommended model

- `ticket_definition` is mutable parent-authored catalog/config
- `ticket_purchased` is immutable history
- point balances are derived from `action_logged`, `points_adjusted`, and `ticket_purchased`

There is no separate redemption concept in the core model. If the product later needs fulfillment tracking, that should be modeled as ticket status metadata on the purchased ticket record, not as a second reward artifact.

---

## 11. APIs and Module Boundaries

### Write-side commands

- `create/update/archive point type`
- `create/update/archive action definition`
- `create/update/archive ticket definition`
- `create/update/archive quest definition`
- `publish config version`
- `log action`
- `purchase ticket`
- `reorder or activate quest queue`
- `approve/reject pending action` if approvals are supported

### Read-side queries

- parent dashboard summary
- child balances by point type
- ticket catalog with affordability state
- purchased ticket history
- active quest list with progress
- world map state and unlocked nodes
- recent activity feed
- character context payload

### Internal modules

- `config`
- `events`
- `progression`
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

### Kid app

The kid app can be read-optimized:

- local cache of published config and read models
- polling or push-based refresh
- no direct mutation of core state except narrow allowed flows like mini-game completion

### Consistency model

Eventual consistency is acceptable if progression updates are fast.
Target a visible refresh within a few seconds after an action is logged.

---

## 13. AI Assistant Boundaries

The AI assistant is a config generator, not a runtime decision maker.

### Allowed responsibilities

- convert parent goals into draft actions, point types, rewards, and quests
- suggest quest scales and queue composition
- generate kid-facing copy variations using approved personalization inputs

### Disallowed responsibilities

- directly granting rewards or unlocks
- mutating balances outside normal command paths
- inventing unsupported quest logic

### Integration contract

The AI assistant should output structured config proposals matching the same schemas used by manual configuration.

Parent review and explicit publish are required.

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
- immutable action log
- derived balances by point type
- quest template engine with 2-3 templates
- unlock grants and basic world map rendering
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
- whether each child has an isolated world, a shared family world, or both
- exact streak semantics across time zones, late-night usage, and missed-day grace periods

---

## 19. Summary

The recommended architecture is a modular monolith with:

- parent-managed config
- immutable action/event history
- deterministic progression evaluation
- product-authored unlock content
- derived read models for fast kid and parent experiences

The key architectural decision is to treat real-life rewards and world progression as separate ledgers reacting to the same action stream. That preserves the product's core design principle while keeping the system extensible.
