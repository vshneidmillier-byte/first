# Pixel art: how an agent draws it here

For any AI agent (or person) adding pictures to a game in this project.
Worked example: the Gem Mines game (`art/mines/`, `components/mines-view.ts`).

## The idea

An agent cannot paint, but it can type a grid of letters. So a sprite is a
text file: one letter per pixel, the letters named in one palette file.
`tools/pixelart/px.py` turns the text into a sprite sheet and into an
enlarged preview picture. **Look at the preview** (open the PNG with your
image-reading tool): it is the only way to see what you drew.

```
art/<game>/palette.txt   one palette for the whole game
art/<game>/*.px          the sprites, as text
        |  python3 tools/pixelart/px.py build art/<game> public/sprites/<game>
        v
public/sprites/<game>.png + <game>.json   what the game loads
```

Needs Python 3.9+ and Pillow (`pip install pillow`). Nothing else.

## The loop

Run from the project root.

```bash
python3 tools/pixelart/px.py lint art/mines
python3 tools/pixelart/px.py preview art/mines /tmp/preview.png --scale 8
python3 tools/pixelart/px.py build art/mines public/sprites/mines
```

1. Write or change a `.px` file.
2. `lint`: wrong row length, unknown letters and duplicate names are reported
   with file and line. It also lists the frames, the animations and the
   palette letters nobody uses.
3. `preview`, then open the PNG and judge it. `--only gem,bomb` shows a few
   frames larger. Each frame is shown on a dark and on a light background.
4. Fix, repeat 2 and 3. Expect two or three rounds per sprite.
5. `build`. Never edit the `.png` or `.json` in `public/sprites/` by hand:
   they are rebuilt from the text.

## File format

`palette.txt`: one character, then a colour. `//` starts a comment.

```
. none          // exactly one transparent entry is required
k #1a1c2c       // outlines
y #ffcd75
```

A `.px` file:

```
size 16 16                 // width height, before the first frame
outline k                  // optional: add a 1 px edge in colour k ('outline off' stops it)

frame gem_0 500            // name, then how long it shows, in milliseconds
................
....cccccccc....
(16 rows of 16 letters)

frame coin_3 90 = coin_1 flipx                    // a frame made from another one
frame tile_hover 100 = tile_hidden swap a w swap d a
frame miner_cheer_1 160 = miner_cheer_0 shift 0 -1
```

- Frames named `name_0`, `name_1`, … become the animation `name`.
- Operations for a derived frame, any number, left to right:
  `flipx`, `flipy`, `shift dx dy` (pixels pushed out are lost),
  `swap a b` (recolour letter a to b).
- `outline k` fills every transparent pixel that touches a drawn one. Leave a
  free 1 px border in the grid or the outline is cut off.
- Different sizes go in different `.px` files (one `size` per file is the
  simple rule). All files of the folder land in one sheet.

## What comes out

The JSON is the format Aseprite exports ("JSON hash"), which PixiJS reads
directly: `frames[name].frame`, `frames[name].duration` (ms), `animations`
(name → frame names) and `meta.frameTags`.

## Using the sheet in PixiJS 8

See `components/mines-view.ts`. The parts that matter for pixel art:

```ts
TextureSource.defaultOptions.scaleMode = "nearest"   // BEFORE Assets.load
const app = new Application()
await app.init({ antialias: false, roundPixels: true, /* … */ })
app.canvas.style.imageRendering = "pixelated"

const sheet = await Assets.load<Spritesheet>("/sprites/mines.json")
const tile = new Sprite(sheet.textures["tile_hidden"])
tile.scale.set(4)                                     // whole numbers only

// an animation with the frame times from the .px files
const frames = sheet.data.animations!["gem"].map((name) => ({
  texture: sheet.textures[name],
  time: (sheet.data.frames[name] as { duration?: number }).duration ?? 100,
}))
const gem = new AnimatedSprite(frames)
gem.play()
```

Rules that keep it looking like pixel art:

- One whole-number scale for the whole scene (Mines: 4, so a 16 px tile is
  64 px). A bigger sprite is fine (8 for the mascot), 2.5 is not.
- Whole-pixel positions. Screen shake moves by whole sprite pixels.
- No blur, no smooth scaling, no rotation by odd angles. Movement, flashes,
  palette colours and frame animation do the work instead.
- Effects drawn in code (sparks, flashes) use the palette's colours and
  squares the size of one sprite pixel.
- Text: a pixel font (`Press_Start_2P` from `next/font/google`, sizes in
  multiples of 8) or it looks pasted on.
- Do not destroy the sheet's textures when a view is destroyed
  (`app.destroy(true, { children: true })`, no `texture: true`): the sheet
  lives in the Assets cache and the next mount needs it.

## Drawing tips that worked

- **Pick a known palette, do not invent colours.** Here: Sweetie 16. A
  palette built from ramps (dark → light of one hue) makes shading a matter
  of picking the next letter of the ramp.
- **Sizes**: 16 × 16 for items and tiles, 32 × 32 for a hero piece. Smaller
  is easier to get right; 16 × 16 is 256 letters you can hold in view.
- **Outline first, then fill, then one highlight and one shadow.** Light
  from the top left: lighter letters there, darker bottom right.
- **Silhouette test**: in the preview, squint. If the shape is not clear as
  one blob, no shading will save it.
- **Mnemonic letters** (`k` black, `w` white, `r` red) make a grid readable
  as text, so mistakes can be seen before the preview.
- **Animate with very few frames**: a highlight that moves across a gem
  (3 frames), a blink (2 frames, one long and one short), a 1 px bounce
  (`shift 0 -1`), a spin from `flipx`. Give the rest frame a long time
  (500–1400 ms) and the action frames short ones (60–160 ms).
- **States by recolour**: hover, disabled and team colours are a `swap`,
  not a new drawing.
- **Tiles that repeat** (a wall, a floor): keep the detail sparse and away
  from the edges, then preview several next to each other.
- **Round or noisy shapes** (explosion, glow, planet) are tedious by hand:
  print them with a few lines of Python and paste the result, then touch up.

  ```python
  import math
  def ring(size, r_outer, bands):          # bands: [(radius, letter)], inner first
      c = (size - 1) / 2
      for y in range(size):
          row = ""
          for x in range(size):
              d = math.hypot(x - c, y - c)
              row += next((ch for r, ch in bands if d <= r), ".") if d <= r_outer else "."
          print(row)
  ring(16, 6, [(2, "w"), (4, "y"), (6, "o")])
  ```
- **A lobby thumbnail** can be composed from the sprites themselves:
  `art/mines/thumbnail.py` imports `px.py` as a module (`px.read_dir`,
  `px.render`) and pastes frames onto a canvas with Pillow.
- Common mistakes seen in previews: eyes in a colour too close to the skin,
  stray single pixels in corners, an outline cut off at the grid edge,
  a highlight on the shadow side.

## Aseprite and other editors

Aseprite itself is **not installed** on the preparation laptop (it is paid,
and not in Homebrew), so nothing here needs it. The hand-over works both
ways through plain PNG:

- Person → agent: draw in Aseprite, Piskel or Photopea, export a PNG, then

  ```bash
  python3 tools/pixelart/px.py import drawing.png --palette art/mines/palette.txt --size 16x16
  ```

  prints `.px` text (every pixel snapped to the nearest palette colour, a
  sheet cut into frames of `--size`). Paste it into a `.px` file.
- Agent → person: `public/sprites/<game>.png` opens in any editor.
- If Aseprite is installed, its command line can export the same JSON
  format directly. These commands come from Aseprite's documentation and
  were **not run here**:

  ```bash
  aseprite -b hero.aseprite --sheet hero.png --data hero.json --format json-hash --list-tags
  aseprite -b hero.aseprite --scale 4 --save-as hero-big.png
  ```

  A sheet made that way loads in PixiJS exactly like the ones from `px.py`.

## A bigger scene: what the duck game added

Second worked example: Duck Out! (`art/duck/`, `components/duck-view.ts`),
about 45 frames plus scrolling scenery. What made that size manageable:

- **Build a character from layers.** The duck is one body frame plus wing
  frames, goggles, scarf, helmet, sunglasses and "shocked eyes", all drawn
  on the same 24 × 24 grid and stacked in one PixiJS `Container`. Three wing
  frames give the flight; every costume is one tiny frame. Drawing each
  combination whole would have been dozens of frames.
- **A second character for free**: the goose is the duck, `flipx` and
  recoloured with `swap`.
- **Tint for a state**: struck by lightning = `sprite.tint = 0x1a1c2c` on
  the body layers, with the white "shocked eyes" layer left untinted.
- **Write the grids with a script when there are many**
  (`art/duck/draw.py`): small sprites as `(column, letters)` runs per row,
  which avoids counting dots; round things (clouds, saucer, parachute,
  helmet) from circle maths. The script writes ordinary `.px` files.
- **Scenery is generated straight to PNG** with Pillow, in palette colours:
  a 192 × 600 sky whose colour bands are blended by ordered (Bayer 4 × 4)
  dithering, and hill and pond strips built from sine waves whose periods
  divide the width, so they repeat without a seam in a `TilingSprite`.
  Dithering between two palette colours is what makes a gradient look like
  pixel art and not like a blur.
- **Depth is parallax**: sky fixed, hills at 0.25 × speed, clouds at
  0.4–1.3 ×, pond at 0.9 ×, a few clouds in front of the hero.
- **Two coordinate systems**: the art lives in a container scaled × 3 and
  is placed in art pixels; texts (HUD, speech bubble, banner) are outside
  it in screen pixels, or the letters turn to mush.
- **Rotate in quarter turns only** (a tumbling duck, a cow in space).
- **A translucent palette entry** (`h #73eff738`) gives glass.
- **A `demo()` method on the view** that stages any state (each ending, a
  multiplier of 30) is what made checking by screenshot possible: waiting
  for a real round to reach space would take a minute and a lot of luck.
- A semi-transparent PNG colour does not survive `px.py import` (it snaps
  to the nearest solid colour).
