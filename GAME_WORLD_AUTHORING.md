# Game World Authoring

## Model

- `prefab`: reusable object template
- `world`: scene/container with placements
- `placement`: one prefab instance in a world
- `components`: the atomic building blocks on prefabs and placements
- `behavior`: declarative logic component attached to an object
- `controller object`: invisible object used for world-wide orchestration

Authoring rule:

- behavior lives on objects
- world-level coordination should be done with hidden controller objects
- placement overrides are sparse component overrides by matching component `id`
- parameters are runtime-resolved, typed inputs for parent-facing customization
- prefab `tags` are authoring-only library metadata for editor organization

Asset rule:

- file-backed authored image assets live in `packages/game-world-content/assets-source`
- the folder contents are the source of truth
- validate and compile authored content with `pnpm game-world:compile`
- keep `packages/game-world-content/manifests/assets.manifest.json` for non-image authored asset metadata such as shape colors

## Components

- `sprite`
  Visual surface with asset, width, height, and optional text overlay.

- `label`
  Simple text presentation with a `tone`.

- `interaction_hotspot`
  Author-facing interaction copy or prompt. This is descriptive, not a standalone behavior.

- `navigation_link`
  Static navigation component. Tapping it opens `targetWorldId` unless the object already defines an explicit tap behavior with `open_world`.

- `rive_actor`
  Rive-backed visual actor with asset/artboard/state-machine/animation metadata.

- `movement_path`
  Named points for drag snapping or scripted movement.

- `draggable`
  Makes an object draggable. Can constrain axis and optionally snap to a path.

- `collision`
  Marks an object as taking up space for character routing. Supports `insetTop`, `insetRight`, `insetBottom`, `insetLeft`, and `margin` so the solid area can be tighter or looser than the visual bounds.

- `state_value`
  Declares an object-owned state key and default value.

- `visibility_rule`
  Generic visibility gate. Use this for unlock gating, state gating, or any condition-based show/hide logic.

- `behavior`
  Trigger + conditions + actions. This is the main logic unit.

## Parameters

Supported parameter types:

- `text`
- `number`
- `image`
- `enum`
- `toggle`

Parameters are for curated runtime customization. Bind them directly into component properties. They are not generic instance overrides.

## Behavior Triggers

- `tap`
- `enter_world`
- `unlock_granted`
- `item_used`
- `state_changed`
- `mini_game_completed`

## Behavior Conditions

- `always`
- `state_equals`
- `unlock_granted`
- `has_item`
- `scope_matches`

## Behavior Actions

- `set_state`
- `toggle_state`
- `reveal_object`
- `hide_object`
- `move_object`
- `open_world`
- `grant_item`
- `consume_item`
- `show_line`
- `play_animation`
- `play_audio`
- `launch_mini_game`

## Common Patterns

- Door:
  `sprite` + `label` + `navigation_link` + `state_value` + `behavior`

- Unlockable prop:
  `sprite` + `label` + `visibility_rule` with `unlock_granted`

- Draggable prop:
  `sprite` + `movement_path` + `draggable`

- Solid prop:
  `sprite` + `collision`

- Invisible controller:
  `behavior` components only, optionally `state_value`

## Design Notes

- Prefer generic systems over one-off components.
- Use `visibility_rule` instead of bespoke unlock-only visibility components.
- Use controller-object state instead of global flags.
- Keep prefab behavior reusable; add placement behaviors only for world-specific variants.
