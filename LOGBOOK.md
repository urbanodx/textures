---
# Status block, read by https://pulse.urbanodx.com/projects every 10 minutes.
# Update it with every logbook entry. Contract: urbanodx/monorepo docs/CONVENTIONS.md, Project status.
status: active
goal: 'One shared stock of textures, image effects and game materials that every UrbanoDX project uses instead of paying a texture site'
now: 'v0.2.0 on GitHub (public) since 2026-12-02: 18 textures, 9 effects, 34 Void Gacha materials, Kenney sprites; README shows them in pictures and GIFs; first user Host Managers (its own copy of contour, halftone-edge, grain). Since 2026-12-11 also living/: a WebGL2 demo of moving ASCII letters (grass, wheat, fire, water, aurora, your photo)'
next:
  - 'When a site next wants a texture, install it from here (textures install) and note the site in this logbook'
  - 'If Void Gacha adds or changes a shader: textures void-sync, then tools/bake_void.py'
  - 'If a site wants the living letters as a hero: a poster frame plus click to play, never an autoplay loop (landing media contract)'
waiting_on_urbano: []
recheck: []
updated: 2026-12-11
---

# textures · Logbook

What happened to the library and why. Newest entry first. How to use it: [README.md](README.md).

## 2026-12-11: living letters demo (grass, wheat, fire, water, aurora, your photo)

Urbano, after an X post about `yusen-dev/living-ascii` (a still image turned into swaying ASCII grass, MIT): "replicate,
do a demo for me, add different stuff like fire, water, grass". Their repo was read, not copied: `living/index.html`
is our own, plain WebGL2 in one file. How it works and how to run it: README "Living letters".

Six scenes: grass (190k strands combed by wind, drifting light pools), wheat at sunset with perspective, a campfire
(five flames carved by rising noise, coals, embers), a sunset sea (13 waves, sun sparkles on small facets), an aurora
over a lake that mirrors it, and your own photo (strands follow its texture). Each scene has its own letter set; a
second set covers sky and lake, and side letters (`- ~ =`) lie along the motion where up letters (`| ! l`) stand on it.

Checked in the browser pane (Chrome, 1728 x 1080 at 1x) and in headless Chrome for `docs/living.jpg`:
- No console errors in any scene; scene buttons, the letter size slider and the per-scene strength label work.
- GPU time a frame (render, then a 1-pixel readPixels to wait for the GPU, 12 frames): grass 2.0 ms, wheat 2.3,
  fire 3.0, water 1.1, aurora 2.5.
- Letter mode against the plain picture, mean pixel brightness: grass 0.94, wheat 0.77, fire 0.75, water 0.82,
  aurora 0.86 (first build: 0.54 to 0.68, fixed with bolder letters and a brighter glow).
- Mouse push: sweeping the pointer across the grass changed that spot by 11.5 green levels on average, a far corner 0.
- Photo mode on `examples/source.jpg` (a flat drawing, the worst case): runs; hard edges smear, as expected.

Not checked: the frame rate on a real screen (the pane was hidden, so Chrome throttled it); pressing Record and Save
picture (this Chrome reports MP4 recording support); a 2x retina screen; Safari and Firefox.

Decisions:
- Wrote our own over cloning theirs: real letters turned to any angle (they draw 32 fixed stroke shapes), fire, water
  and aurora besides photos, and no npm, three.js or ffmpeg to install.
- In `living/`, outside the npm `files` and the Python package, so installs and the 0.2.0 version stay as they were.
- A letter may be at most 3.2x the picture's colour, the rest goes into the glow: higher boosts turned strokes neon.
- Over-bright colours fade toward white keeping their hue (`roll`), instead of clipping to lime around the suns.
- Photo strands get gentler shading than the drawn scenes, so pale yellows stay yellow instead of going olive.
- Status block said the repo is private; GitHub says public (checked 2026-12-11), so the line now says public.

## 2026-12-02: pictures and GIFs in the README

Urbano: "add images and gifs to the description". GitHub's repo "About" line takes text only, so the pictures went into
the README: a banner, the 18 textures at full strength, one hero in light and dark, three textures drifting with
`tx-move`, the sample picture through each effect (a GIF and a sheet), six Void Gacha materials turning and all 34 balls.

All of it is drawn by the library itself: `tools/readme.html` lays each picture out with the real `textures.css`,
`tools/readme_media.py` screenshots it in headless Chrome (WebGL on SwiftShader for the materials) and writes `docs/`.
`void-bake.html` gained `frame(slug, t)`, which turns a ball once and swings its time there and back so the GIF loops
without a jump. Stills are 1600 px wide (sharp on a retina screen); 7 MB in all, most of it the two looping GIFs.
Rerun the script after a texture, effect or material changes.

## 2026-12-02: v0.2.0, its own repo, Void Gacha's materials

Urbano: "do another round of improvements then create a library to share in github urbanodx", then mid-way: "we also
have tons of textures in the game that we made long time ago void gacha". Moved out of monorepo
`templates/textures` (v0.1, written the same day) into `urbanodx/textures`.

Improvements over v0.1:
- A Python package with a `textures` command (`list`, `install`, `effect`, `sample`, `build`, `check`, `examples`,
  `gallery`, `void-sync`), installable with `uvx --from git+https://github.com/urbanodx/textures`, and a `package.json`
  so React and Vite apps take the CSS and the three.js materials with `npm i git+https://github.com/urbanodx/textures.git#pro`
  (checked: installs, `voidMaterial` builds a ShaderMaterial; bun's GitHub fetch cannot read a private repo).
- `textures.css` is now generated from the catalogue: each texture has a default strength (`--tx-a`, so a plain
  `class="tx tx-grain"` already looks right), every url carries `?v=<file hash>` against week-long caches, and
  `tx-move` drifts a texture one tile at a time (off under reduced motion).
- Blue noise (void-and-cluster, 64 x 64, checked: low-frequency power about 1% of high): two new textures,
  `dither-blue` and `stipple-even`, and `--method blue` in the dither effect.
- Effects: any effect runs on a line of text (`text:Homes`: contour type, halftone type), a `duotone` effect, WebP out.
- `textures check` fails when the committed stock is not what the code draws.
- Gallery: each texture shown in use (heading over it, light and dark, default strength) and at full strength, gzip
  sizes, the effects, the materials and the sprites.

Void Gacha (`urbanodx/void-gacha`, mid-2026): its 34 holographic shaders (`HolographicMaterial.tsx`, one GLSL program
with 34 modes) and the shader catalogue (`shaderCatalog.ts`) are copied word for word by `textures void-sync` into
`assets/void/` (`void.vert`, `void.frag`, `shaders.json`) and wrapped as `voidMaterial(THREE, {shader})` in
`void-material.js`, so any three.js project gets the game's look without React Three Fiber. `tools/bake_void.py`
renders each in headless Chrome (WebGL on SwiftShader): a 512 px ball and a 1200 x 630 hero frame (orb right, space
for a headline left). The game's particle sprites are the Kenney Particle Pack (CC0), copied with their credit.

Checks: `uvx --from git+https://github.com/urbanodx/textures textures install` works from GitHub; `textures check` passes; `textures list`, `install` (three files and only their classes, refuses an unknown
name) and every effect ran; all 18 textures, 13 effect examples, 34 balls and the sprites looked at in the gallery at
1440 px. Tiling seams were checked on the v0.1 textures with a tile corner in mid swatch; the two new blue-noise
textures repeat because the map is toroidal.

Decisions made:
- Its own private repo in the org, like the other 79 private repos, not public: share inside UrbanoDX first. Undo or go
  public: `gh repo edit urbanodx/textures --visibility public --accept-visibility-change-consequences`.
- CSS generated from the catalogue instead of hand-kept: the classes can never drift from the files. Undo: none needed.
- Void Gacha keeps its own shader file; this repo holds a synced copy and `void-sync` refreshes it, so the game does
  not depend on this repo at build time.
- No CI and no tests: nothing deploys from here, and `textures check` is the guard to run before a commit.
- The Kenney sprites are not ours but CC0; kept with the credit file because Void Gacha uses them and other games may.
