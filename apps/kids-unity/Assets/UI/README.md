This folder is the home for reusable runtime UI art.

Recommended layout:

- `Sprites/Shapes`
  - 9-slice source sprites for cards, panels, bubbles, pills, and masks
- `Sprites/Textures`
  - looping surface textures such as paper grain, speckle, cloth, foil, and noise overlays
- `Sprites/Icons`
  - reusable UI icons, badges, checkmarks, tabs, and currency marks
- `Fonts`
  - imported UI font assets that should act as the project source of truth for typography
- `Prefabs`
  - optional prefab-based UI shells that are intentionally still authored as GameObjects
- `Resources/UI/Toolkit`
  - the active kid overlay UXML, USS, panel settings, and reusable Toolkit templates

For cards, keep the rounded shape/frame and the paper texture as separate assets:

- the frame sprite handles corner preservation through 9-slicing
- the paper texture stays tileable so it can repeat at a fixed scale on any card size

Suggested naming:

- `ui_shape_card_soft_01`
- `ui_tex_paper_warm_01`
- `ui_icon_check_fill_01`
- `ui_font_nunito_bold`
- `ui_card_task_default`
