Put shared baked card and button shapes here.

Current variants:

- `card-sm.png`: 160 x 160, 9-slice, `48px` border on all sides
- `card-lg.png`: legacy large card source
- `button-sm-normal.png` / `button-sm-pressed.png`: 176 x 72, horizontal 3-slice, `32px` left and right borders
- `button-lg-normal.png` / `button-lg-pressed.png`: legacy large button sources

These sprites should usually:

- have clean transparent corners
- be imported as `Sprite (2D and UI)`
- use `Mesh Type = Full Rect`
- use full 9-slice borders for cards
- use horizontal cap borders for pill buttons so they behave like 3-slice shapes
