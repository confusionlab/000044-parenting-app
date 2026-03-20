Store shared scenes here.

Right now this folder is intentionally small:

- `Bootstrap.unity`
  - persistent runtime bridge/bootstrap scene
  - loads the main authored world scene by name

Feature-owned scenes now live with the feature that owns them:

- `Assets/Worlds/.../Scenes`
- `Assets/MiniGames/.../Scenes`
