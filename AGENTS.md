# Repository Guidance

## Execution Defaults

- Do not use mock data, fake backend modes, or placeholder feature flows for core product behavior.
- Prefer real wiring, real schemas, real runtime paths, and explicit failures when external credentials are missing.

## Change Policy

- Prefer clean breaks over backward compatibility while this product is pre-production.
- Do not add compatibility shims, legacy code paths, adapters, fallbacks, or dual old/new schemas unless explicitly requested.
- When a model, API, schema, or content structure changes, migrate the codebase and authored content fully to the new shape in the same change.
- Remove superseded paths and update all callers, tests, and tooling to match the new state instead of preserving the old behavior.
- Assume there are no production compatibility constraints unless the user explicitly says otherwise.

## Framework And Dependency Policy

- Always use the latest stable framework/library version that is appropriate at implementation time.
- Always check official documentation first before choosing commands, templates, upgrade paths, or framework-specific patterns.
- Prefer official docs over blog posts, examples, or memory.
- When using search for technical decisions, prioritize primary sources only:
  - official framework docs
  - official library docs
  - official release notes or changelogs
- If an official starter or scaffold exists and materially reduces setup risk, prefer it over manual repo assembly.

## Software Practice

- Keep strong separation of concerns.
- Keep business logic out of UI components.
- Prefer composable and reusable modules over tightly coupled feature code.
- Centralize validation and shared contracts.
- Preserve deterministic data flow and append-only history where the spec requires it.

## UI Guidance

- Keep UI minimal, clean, and friendly.
- Keep copy short.
- Avoid long descriptions in screens, buttons, forms, labels, and helper text.
- Do not add decorative prose to make the UI feel “complete”.

## Unity Workflow Guidance

- Prefer Unity workflows where the user can edit the source of truth directly in the Unity editor and the agent can also edit that same source through code.
- Prefer shared prefabs, scenes, serialized assets, and editor-visible components over runtime-only UI or gameplay structure that exists only because code constructs it dynamically.
- Avoid introducing important Unity UI or content structure that is effectively invisible in the editor unless there is a strong technical reason.
- When runtime code must generate or bind Unity content, keep the visual shell and editable structure in prefabs or serialized assets whenever practical.
- When adding Unity systems, aim for a workflow where user edits in the editor and agent edits in code stay aligned on the same assets most of the time.
- Treat C# view scripts as binding/behavior only: wiring references, applying content, handling interaction, and runtime/editor refresh logic.
- Do not hardcode prefab-owned visual values in C# just to match a design. If a spacing, size, font size, padding, or placement value matters, author it in the prefab.