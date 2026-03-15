# Script Architecture V1

## Goals

- Make scripts occasion-first.
- Decouple scripts from character identity.
- Keep authored scripts as stored recipes.
- Resolve one full occasion run per request.
- Support branching with convergence.
- Keep scripts presentation-only.

## Occasion Model

V1 supports exactly these occasions:

- `app_open`
- `character_tap`
- `prefab_interaction`

`app_open` and `character_tap` live in global main-character script files.
`prefab_interaction` lives directly on a prefab definition.

Scripts always speak through the selected main character. Prefabs never speak as separate actors.

## Authoring Model

There are two authored script surfaces:

1. Global main-character scripts
   - File location: `packages/game-world-content/scripts/*.script.jsonc`
   - Purpose: author `app_open` and `character_tap`

2. Prefab interaction scripts
   - File location: embedded in each prefab JSON
   - Purpose: author `prefab_interaction`

Global scripts are not tied to a character id. Character-specific flavor comes from character variables.
Each top-level main-character script file owns exactly one occasion.

## Shared Variable Model

Variables are not a beat type. Any authored string may contain template variables in `{{token}}` form.

Examples:

- line text
- AI prompt recipe
- fallback text
- branch labels

The runtime exposes a single interpolation layer that any text-bearing field can use.

## Script Definition Schema

### Global Main Character Script

```jsonc
{
  "id": "main_character_app_open",
  "occasion": "app_open",
  "entryBeatId": "open_intro",
  "beats": [
    {
      "id": "open_intro",
      "type": "line",
      "text": "Hi {{childName}}. {{characterName}} is ready.",
      "nextBeatId": "open_branch"
    },
    {
      "id": "open_branch",
      "type": "branch",
      "mode": "condition",
      "routes": [
        {
          "id": "recent_action",
          "condition": { "type": "has_done_action_today" },
          "nextBeatId": "open_action_comment"
        },
        {
          "id": "default",
          "condition": { "type": "always" },
          "nextBeatId": "open_wrap"
        }
      ]
    },
    {
      "id": "open_action_comment",
      "type": "ai_line",
      "prompt": "Write one short playful line about {{latestActionName}}.",
      "fallbackText": "You already started your day with something great.",
      "nextBeatId": "open_wrap"
    },
    {
      "id": "open_wrap",
      "type": "line",
      "text": "Let’s explore.",
      "nextBeatId": null
    }
  ]
}
```

Each occasion has its own file under `packages/game-world-content/scripts/`.
Occasions never converge because there is no shared top-level beat graph.

### Prefab Interaction Script

```jsonc
{
  "entryBeatId": "inspect_start",
  "beats": [
    {
      "id": "inspect_start",
      "type": "line",
      "text": "{{characterName}} thinks this looks cozy.",
      "nextBeatId": null
    }
  ]
}
```

## Beat Types

### `line`

- plain authored text
- supports variables
- may point to `nextBeatId`

### `ai_line`

- prompt recipe authored in the script
- supports variables
- resolves on demand during the occasion run
- may specify:
  - `fallbackText`
  - `skipOnFailure`
- may point to `nextBeatId`

### `branch`

- chooses exactly one outgoing route
- may be nested through later beats
- may converge by routing multiple paths to the same later beat

Branch modes:

- `condition`
- `random`

## Branch Schema

### Condition Branch

```jsonc
{
  "id": "branch_id",
  "type": "branch",
  "mode": "condition",
  "routes": [
    {
      "id": "route_a",
      "condition": { "type": "has_active_quests" },
      "nextBeatId": "quests_line"
    },
    {
      "id": "route_default",
      "condition": { "type": "always" },
      "nextBeatId": "default_line"
    }
  ]
}
```

### Random Branch

```jsonc
{
  "id": "branch_id",
  "type": "branch",
  "mode": "random",
  "routes": [
    { "id": "a", "weight": 2, "nextBeatId": "line_a" },
    { "id": "b", "weight": 1, "nextBeatId": "line_b" }
  ]
}
```

## Allowed Condition Set

V1 conditions:

- `always`
- `has_done_action_today`
- `has_any_points_today`
- `has_active_quests`
- `prefab_id_is`
- `world_id_is`
- `has_recent_unlock`

`random_chance` is intentionally not a separate condition type in v1. Random choice belongs in `branch.mode = "random"`.

## Context Contract

The resolver receives a small explicit context object. Scripts cannot query arbitrary backend state.

```ts
type ScriptContext = {
  version: "v1";
  familyId: string;
  childId: string;
  childName: string;
  selectedCharacterId: string;
  characterVariables: Record<string, string>;
  worldId: string | null;
  prefabId: string | null;
  occasion: "app_open" | "character_tap" | "prefab_interaction";
  activeQuestCount: number;
  hasAnyPointsToday: boolean;
  totalPointsToday: number;
  pointsBreakdownToday: string;
  latestActionName: string | null;
  recentActionNames: string[];
  recentUnlockName: string | null;
}
```

## Resolution Model

The runtime resolves a full occasion run in one request.

1. Build the explicit context.
2. Load the authored script recipe.
3. Start at the occasion entry beat.
4. Walk the graph until `nextBeatId` is `null`.
5. Evaluate branch nodes on the server.
6. Resolve `ai_line` beats on the server.
7. Return one complete resolved run.

Resolved runs are not durable product state.

## Returned Run Shape

```ts
type ResolvedScriptRun = {
  runId: string;
  occasion: "app_open" | "character_tap" | "prefab_interaction";
  status: "completed";
  generatedAt: string;
  lines: Array<{
    beatId: string;
    text: string;
    source: "line" | "ai_line";
  }>;
};
```

V1 always returns `status: "completed"`. The shape leaves room for later staged delivery if needed.

## Runtime Rules

- Scripts never mutate world or progression state.
- Graphs must be acyclic in v1.
- Every branch node must resolve exactly one route.
- `app_open` blocks `character_tap` until the run finishes.
- Prefab interaction runs are separate occasion runs.
- AI happens on demand inside the run.
- AI output is not stored as durable content.

## Client Orchestration

Kid mode keeps one main character speech lane.

### On entering kid mode

1. Log `kid_session_opened`.
2. Request `app_open`.
3. Render the returned lines through the character bubble.

### On tapping the character

- Ignore if `app_open` is still running.
- Otherwise request `character_tap`.

### On tapping an interactive prefab

1. Run world interaction locally as usual.
2. If the prefab has a `prefab_interaction` script, request that occasion with the prefab id and active world id.
3. Render the returned lines through the main character bubble.

## Refactor Plan

1. Replace the old block-based schema with graph beats.
2. Remove character-specific script binding from global scripts.
3. Add prefab-authored interaction scripts.
4. Replace prepared-message storage and preparation jobs with on-demand occasion resolution.
5. Update native kid mode to request runs instead of loading prepared messages.
6. Update the world editor from block lists to graph authoring.
7. Migrate demo JSON content to the new shape.
8. Remove old compile/runtime/editor paths.

## Explicit V1 Non-Goals

- Streaming or partial AI fill
- Stored prepared messages
- Side effects inside scripts
- Parallel branch execution
- Cycles or looping graphs
- Production run logging
- Occasion-specific timeout policy
