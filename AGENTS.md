# Repository Guidance

## Execution Defaults

- Treat [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md), [concept.md](./concept.md), and [spec.md](./spec.md) as the source of truth for implementation.
- Implement the full decided v1 scope end-to-end.
- Exclude only explicitly deferred v2 items.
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

## Monorepo Bootstrap Policy

- Prefer starting from official Turborepo scaffolding instead of hand-creating the initial monorepo shape.
- First choice: use the official `create-turbo@latest` flow.
- For this repository, prefer starting from the official Turborepo React Native example if it still matches the current latest stable Expo/Next setup well enough.
- If the React Native example is outdated or structurally mismatched, fall back to the official base `create-turbo@latest` scaffold and add apps/packages intentionally.
- After scaffolding, reshape the repo to match the implementation plan rather than forcing the implementation plan to match the scaffold.

## Software Practice

- Keep strong separation of concerns.
- Keep business logic out of UI components.
- Prefer composable and reusable modules over tightly coupled feature code.
- Centralize validation and shared contracts.
- Preserve deterministic data flow and append-only history where the spec requires it.
- Build with long-term maintainability in mind, especially for `game_world`, progression, and character systems.

## UI Guidance

- Keep UI minimal, clean, and friendly.
- Keep copy short.
- Avoid long descriptions in screens, buttons, forms, labels, and helper text.
- Do not add decorative prose to make the UI feel “complete”.
- Aim for a simple usable baseline, not a final visual skin.
- Keep the tone cute, calm, and child-friendly where appropriate.
- Do not spend implementation cycles on high-polish visual design; the user will do major UI redesign later.

## Unity Workflow Guidance

- Prefer Unity workflows where the user can edit the source of truth directly in the Unity editor and the agent can also edit that same source through code.
- Prefer shared prefabs, scenes, serialized assets, and editor-visible components over runtime-only UI or gameplay structure that exists only because code constructs it dynamically.
- Avoid introducing important Unity UI or content structure that is effectively invisible in the editor unless there is a strong technical reason.
- When runtime code must generate or bind Unity content, keep the visual shell and editable structure in prefabs or serialized assets whenever practical.
- For reusable Unity UI, prefer prefab-driven composition with thin binding/setup code rather than large one-off code paths that fully build the interface at runtime.
- When adding Unity systems, aim for a workflow where user edits in the editor and agent edits in code stay aligned on the same assets most of the time.
- For Unity UI, treat prefabs as the source of truth for sizing, spacing, layout, typography values, image placement, and other visual authoring values.
- Treat C# view scripts as binding/behavior only: wiring references, applying content, handling interaction, and runtime/editor refresh logic.
- Do not hardcode prefab-owned visual values in C# just to match a design. If a spacing, size, font size, padding, or placement value matters, author it in the prefab.
- When inspecting or editing prefab structure or prefab-authored values, prefer Unity MCP and the Unity editor view of the asset over direct hand-editing of serialized `.prefab` YAML.

## Testing Guidance

- Prefer real environment separation over mock backend modes.
- Use deterministic seeds, fixtures, and reset scripts instead of fake product data paths.
- Test domain logic separately from backend integration.
- Run backend integration against real local or preview Convex environments.
- Keep authored `game_world` content and script packs testable through schema validation and compile checks.
