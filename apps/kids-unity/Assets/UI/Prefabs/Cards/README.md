Put shared and screen-specific card prefabs here.

Start from the `CardView` menu item, assign a 9-slice frame sprite and a tileable paper texture, then save variants in this folder.

Current variants:

- `ui_card_sm.prefab`: small card surface used by the Figma-aligned action card grid
- `ui_card_lg.prefab`: legacy larger card surface kept for explicit large usage
- `ui_action_card_sm.prefab`: small action card matching the current Figma grid
- `ui_action_card_lg.prefab`: legacy action card kept as the large variant

Authoring note:

- Edit `ui_action_card_sm.prefab` directly for action card structure and layout.
- `ActionCardView.cs` should only handle runtime binding and visuals, not rebuild the prefab hierarchy.
