# textures

![urbanodx/textures: our own textures, gradients, image effects and Void Gacha's materials](docs/banner.jpg)

**See everything: https://labs.urbanodx.com/textures/gallery.html**

Our own texture stock, gradients, image effects and Void Gacha's materials, for any UrbanoDX project. Everything is drawn from
code and seeds (no source image, nothing of anyone else's, nothing to pay), except the Kenney particle sprites (CC0,
credited). Started 2026-12-02 instead of paying for a texture site (Urbano: "create our own stock of similar looks and
not pay, then store them somewhere so we can reuse them in other projects").

Status and history: [LOGBOOK.md](LOGBOOK.md). Gallery of everything: `gallery.html` (see "Look at it" below).

| What | Where |
|---|---|
| 18 textures: black SVGs used as CSS masks, most seamless tiles | `src/urbanodx_textures/assets/stock/` |
| `textures.css`: one class each, fades, motion, two colour-only looks | `src/urbanodx_textures/assets/textures.css` |
| 9 image effects: halftone, dither (Bayer, Floyd, Atkinson, blue noise), ASCII, contour, riso, CRT, mosaic, stipple, duotone | `textures effect ...` |
| [10 gradients](#gradients-with-a-light-source), coloured from a site's accent and ground | `textures gradient ...`, pictures in `examples/gradients/` |
| 34 Void Gacha materials as plain three.js, a ball and a 1200 x 630 hero frame each | `src/urbanodx_textures/assets/void/` |
| Kenney Particle Pack sprites (CC0) used in Void Gacha | `src/urbanodx_textures/assets/sprites/` |
| Living letters: nine scenes or your photo as moving ASCII (WebGL2 demo, live on labs.urbanodx.com/textures/) | `living/` |

The 18 textures at full strength (on a site they sit one step off the background colour):

![The 18 textures: contour, contour-ridge, drift, hatch, rings, scanlines, halftone-edge, halftone-bloom, dot-grid, stipple, stipple-even, grain, grain-riso, dither-edge, dither-blue, dither-noise, mosaic, glyphs](docs/textures.png)

## Gradients with a light source

![The ten gradients in three colour pairs: limb, silk, halo, plume, current, ember, sheets, reeded, ridges, dusk](docs/gradients.jpg)

```bash
uvx --from git+https://github.com/urbanodx/textures@v0.4.1 textures gradient silk web/static/band.webp --accent '#0e7490' --ground '#0b0c10'
textures gradient list       # the ten looks
```

One picture from two colours: the site's accent and its ground (dark ground: light on dark; light ground: ink on paper).
A second hue beside the accent, the shadows and the lights are chosen from the accent, so a picture holds two or three hues.
The seed comes from the accent, so two sites with different accents never get the same picture. Options: `--size
1600x900`, `--flip` (the calm side goes right), `--seed`, `--grain`, `--max-kb 120` (WebP and JPEG quality falls until it
fits). It prints the lowest text contrast on the left, right, top and bottom part: put text only where it says 4.5:1 or more.

- What makes them work: colour across the whole frame, shadows in deep violet or petrol instead of black, crisp edges next
  to soft ones, and grain you can see. `--grain 1` is the drawn strength, 0 is smooth.
- `limb`, `silk`, `halo`, `sheets`, `ridges` and `plume` keep the left side quiet for a title; the other four fill the frame.
- One per page, never behind a form, a table or numbers. `dusk` in blue or purple is the blob every AI site has: skip it.
- A site with a dark and a light theme needs two files, one per ground.

Started 2026-12-26 from [a post by Lutz](https://x.com/lutzvis/status/2136499992290578812) (gradientarchive.com, whose free
gradients are for personal use only). Drawn from our own maths and colours; nothing of theirs is in here. The gallery
shows the ten as part of our own stock: not for sale, and not a gradient library or editor.

## Use it in a site (CSS)

```bash
uvx --from git+https://github.com/urbanodx/textures textures install --to backend/src/web/static/tex contour grain
```

That copies the chosen SVGs into `<dir>/stock/` and writes `<dir>/textures.css` with only their classes (every url
carries `?v=<hash>`, so a changed file never hides behind a week of cache). Link it, then:

```html
<div class="hero tx tx-contour tx-fade-r">...</div>
```

![The same hero with tx-contour and tx-grain in a light and a dark theme](docs/in-use.jpg)

```css
/* the site's own CSS, per theme */
.hero{--tx-ink:var(--rule-2);--tx-alpha:1}
@media (prefers-color-scheme:dark){.hero{--tx-ink:#22353f}}
```

`.tx` paints a `::before` layer behind the content in `--tx-ink` (default: the text colour) at `--tx-alpha` (default:
the texture's own `--tx-a`), cut by the SVG as a mask. One file serves every theme, and a strict CSP allows it (no
inline style, images from `'self'`). Modifiers: `tx-fade-r`, `-l`, `-t`, `-b`, `tx-corner` (the colour runs out toward
one side), `tx-move` (drifts one tile in `--tx-speed`, default 120 s; off under reduced motion; not for `no-repeat`
textures). Sped up here; the tiles are seamless, so the loop never jumps:

![tx-glyphs, tx-mosaic and tx-hatch drifting with tx-move](docs/motion.gif)

In a React or Vite app: `npm i git+https://github.com/urbanodx/textures.git#pro` (uses your git login), then
`import '@urbanodx/textures/textures.css'`. Bun cannot fetch this private repo (its `github:` and `git+https` paths
fail without a token); in a bun repo run the npm line once or copy the files with `textures install`.

Rules from the first use (Host Managers, 2026-12-02):
- Keep textures out of charts, tables and anything with numbers. Contour lines are noise, never a map of a real place.
- Fade them away from text; grain at alpha .04 to .08; lines one step off the background colour, never full ink.
- A full-width texture on a centred block needs `main{overflow-x:clip}` (or the box-shadow full-bleed trick), or it
  adds a sideways scrollbar.

## Effects on a picture

<img src="docs/effects.gif" width="420" align="right" alt="The sample picture through each effect, one after another">

```bash
uvx --from git+https://github.com/urbanodx/textures textures effect halftone photo.jpg out.svg --cols 90
textures effect dither photo.jpg out.png --method blue --scale 3      # bayer2/4/8, floyd, atkinson, blue, noise
textures effect riso photo.jpg out.jpg --inks '#0078bf,#ff48b0'
textures effect duotone photo.jpg out.webp --inks '#0b2a3a,#f4d9a8'
textures effect contour "text:Dubai" out.svg --levels 14 --blur 9    # any effect on a word instead of a picture
```

All take `--ink`, `--paper` and `--width` (working width, default 1200); see `effects.py` for each one's options. SVG
out stays sharp at any size; PNG, JPG or WebP for photos. Run them only on pictures we have the rights to: our own
photos and renders, never a listing's or another company's photo.

<br clear="right">

![The sample picture through every effect: halftone, blue noise dither, ASCII, contour, riso, CRT, duotone, stipple, mosaic, Bayer dither and contour on a word](docs/effects.jpg)

## Void Gacha materials (three.js)

![Six Void Gacha materials turning: Aurora, Cosmic-Foam Drift, Solar-Flare, Matrix Cascade, Chrome, Dimension-rift](docs/void.gif)

```js
import * as THREE from 'three'
import { voidMaterial, VOID_SHADERS } from '@urbanodx/textures/void'

const mat = voidMaterial(THREE, { shader: 'aurora', color: '#00e5ff', color2: '#ff0099' })
mesh.material = mat          // each frame: mat.uniforms.uTime.value = clock.getElapsedTime()
```

`VOID_SHADERS` lists all 34 (name, rarity, GLSL mode, iridescence, glitch, transparency, glow, wireframe). Any other
option sets the uniform of that name (`uPatternScale`, `uFresnelPower`, `uBlendMode`, ...). The game is the source:
after its shaders change, `textures void-sync ~/GitHub/urbanodx/void-gacha`, then
`uv run --with websocket-client --with pillow python tools/bake_void.py` to bake the balls and hero frames again
(headless Chrome with WebGL; three.js from jsDelivr).

All 34, as the baked balls in `assets/void/balls/`:

![All 34 Void Gacha materials as balls, with their names](docs/void-all.jpg)

## Living letters (WebGL2)

**Live: https://labs.urbanodx.com/textures/living/** (served by the private `urbanodx/textures-site`, which rebuilds from
this repo's `pro` a few times a day; the gallery is at `/textures/gallery.html`).

![Nine scenes drawn with letters that turn with the motion: grass, wheat, fire, sea, aurora, rain, snow, smoke, galaxy](docs/living.jpg)

A scene drawn with ASCII letters that move: each cell picks a letter by brightness and turns it to follow the motion
under it, so from afar it reads as the picture and up close it is all moving letters. Our own take on the idea behind
`yusen-dev/living-ascii` (MIT), written from scratch: plain WebGL2, `living/index.html` plus `living/app.js`, no
build, nothing to install.

```bash
cd ~/GitHub/urbanodx/textures && python3 -m http.server 8964 --bind 127.0.0.1
# http://127.0.0.1:8964/living/
```

Scenes (keys 1 to 9, 0): grass, wheat at sunset, fire, a sunset sea, an aurora over a lake, rain on a town at night
with lightning, snow in a pine forest, a stick of incense, a spiral galaxy, and your own photo (drop it on the page;
grass, fur, hair and wheat work best, faces and buildings smear). Move the mouse or drag a finger to push the scene:
it bends grass and flames, ripples water, blows smoke and snow aside, and bends light round a small black hole in
the galaxy.

The panel: four looks (Color, Green and Amber screens, Ink on paper; key L), letters on or off (M), Compare (C, the
plain picture and the letters side by side), Pause (Space), Tour (T, a new scene every 14 s), Sound (S, quiet sound
made in the browser for each scene, off by default, remembered), Full screen (F), Save picture, Record 6 s (MP4
where the browser can), Copy link (the scene and every slider ride in the link, e.g. `?scene=rain&look=amber&size=14`),
Hide (H). On a phone the panel starts folded. When frames run slower than 26 a second, the page steps itself down to
a lighter setting (smaller field, fewer strands, lower pixel ratio) and says "lighter" next to the frame rate.
`?scene=fire&t=11&ui=0` opens a scene at a moment with no panel; that is how `docs/living.jpg` and the link picture
`living/og.jpg` were taken (headless Chrome, `--use-angle=metal`).

How it works, three passes a frame:

1. **Field:** the scene's colour and the direction of motion at every pixel. Grass, wheat and photos are about 190k
   instanced strands whose tips lag their roots in the wind; a photo's strands follow its own texture (structure
   tensor). The other scenes are full-screen shaders.
2. **Cells:** 3 x 3 samples per letter cell; a letter from the scene's set by brightness; colours solved so the cell
   still averages back to the picture (the letter at most 3.2x the picture's colour, the rest goes into a glow). Ink
   on paper turns this round: dark parts get the dense letters, in the picture's hue, on a paper background.
3. **Letters:** each cell's letter turned to the heading. Up letters (`| ! l`) stand along the motion, side letters
   (`- ~ =`, stretched to the cell width) lie along it. A scene may tag pixels for a second set: sky, lake, street and
   snow use side letters.

0.8 to 2.3 ms a frame at 1024 x 768 on this Mac's GPU (grass 1.8, fire 2.0, smoke 2.3, galaxy 0.8). Letter mode keeps
75 to 94% of the picture's brightness; fire loses the most, since its white core cannot get brighter than white.

## Look at it

```bash
cd ~/GitHub/urbanodx/textures && python3 -m http.server 8962 --bind 127.0.0.1
# http://127.0.0.1:8962/gallery.html
```

## Change or add something

```bash
uv run textures build        # redraw the stock and textures.css
uv run textures check        # exits 1 when the committed stock is not what the code draws
uv run textures examples     # redraw examples/
uv run textures gallery      # rewrite gallery.html
uv run --with websocket-client --with pillow python tools/readme_media.py   # redraw this README's pictures in docs/
```

A texture is one function in `stock.py` under `@texture(name, w, h, use, look, repeat=, position=, alpha=, group=)`
that returns an SVG drawn in black; the CSS class comes from that line. Seeds are fixed, so a rebuild gives the same
bytes. Look at it in the gallery in light and dark, run `check`, bump the version in `pyproject.toml`, `package.json`
and `__init__.py`, and add a LOGBOOK entry. Branch `pro` only; no CI, nothing deploys from here.

## Layout

```text
src/urbanodx_textures/
  stock.py      the textures and the CSS generator      fields.py   noise fields, blue noise, marching squares
  gradients.py  accent + ground -> picture
  effects.py    picture -> look                         void.py     void-sync from the game
  gallery.py    gallery.html                            cli.py      the `textures` command
  assets/       what sites copy: stock/, textures.css, void/, sprites/
examples/       each effect on the sample picture (drawn by `textures sample`, ours)
docs/           this README's pictures and GIFs (tools/readme_media.py from tools/readme.html)
tools/          bake_void.py, void-bake.html, readme_media.py, readme.html (dev only)
living/         index.html, app.js, og.jpg: the living letters demo (WebGL2, not part of the package)
```
