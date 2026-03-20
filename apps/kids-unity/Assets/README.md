This is the Unity-authored child content root.

Use these top-level folders:

- `Characters`
  - character-specific prefabs, art, and assets
- `Worlds`
  - world scenes plus world-specific prefabs, materials, and authored resources
- `MiniGames`
  - one folder per mini game with that game's scenes, scripts, prefabs, materials, and future animations/audio
- `Shared`
  - only cross-project assets such as fonts, bootstrap scenes, screenshots, and editor helpers

Keep feature-specific content with the feature that owns it. Only reusable cross-cutting content should live under `Shared` or the shared runtime package.
