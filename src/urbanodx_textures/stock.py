"""The texture stock: every texture is one function that returns an SVG drawn in black on transparent, registered with
its tile size, how it repeats and a default strength. build() writes the SVGs and textures.css (generated from this
catalogue, so the classes never drift from the files). Seeds are fixed: a rebuild gives the same bytes.

Use a texture as a CSS mask so the colour comes from the site's own tokens (one file for light and dark), or as a
plain background image at low opacity.
"""

from __future__ import annotations

import hashlib
import html
import math
import random
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

import numpy as np

from .fields import blue_noise, contour_lines, norm01, path_d, runs_svg, sample, svg, waves_field

ASSETS = Path(__file__).resolve().parent / "assets"


@dataclass
class Texture:
    name: str
    draw: Callable[[], str]
    w: int
    h: int
    use: str
    look: str
    repeat: str = "repeat"             # repeat, repeat-x or no-repeat
    position: str = "0 0"              # where the first tile sits: 0 0, 0 100% (an edge at the bottom), center
    alpha: float = .14                 # default strength with the default ink (the text colour)
    group: str = "lines"


CATALOGUE: dict[str, Texture] = {}


def texture(name: str, w: int, h: int, use: str, look: str, **kw):
    def wrap(fn):
        CATALOGUE[name] = Texture(name, fn, w, h, use, look, **kw)
        return fn
    return wrap


# ---------------------------------------------------------------- lines

def _contour(w, h, step, levels, seed, n=8, kmax=3, warp=.035, every=5, thin_w=1.0, thick_w=1.8):
    f = waves_field(w // step, h // step, seed, n=n, kmax=kmax, warp=warp)
    lo, hi = float(f.min()), float(f.max())
    lv = [lo + (hi - lo) * k / levels for k in range(1, levels)]
    thin, thick = [], []
    for k, (_, lines) in enumerate(contour_lines(f, lv, step), start=1):
        (thick if every and k % every == 0 else thin).append(path_d(lines))
    body = (f'<g fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round">'
            f'<path stroke-width="{thin_w}" d="{"".join(thin)}"/>'
            + (f'<path stroke-width="{thick_w}" d="{"".join(thick)}"/>' if thick else "") + "</g>")
    return svg(w, h, body)


@texture("contour", 1200, 720, "Hero bands, tiles, section backgrounds: land and place without a photo",
         "Signal Atlas (Contour Map)", alpha=.16)
def contour():
    """Calm topographic lines, every fifth heavier. Same seed as Host Managers' hero."""
    return _contour(1200, 720, 6, 30, 11)


@texture("contour-ridge", 960, 960, "Denser relief for dark panels, footers and posters",
         "Signal Atlas, tighter bands", alpha=.14)
def contour_ridge():
    return _contour(960, 960, 5, 44, 23, n=11, kmax=4, warp=.06, every=4, thin_w=.8, thick_w=1.5)


@texture("drift", 1200, 720, "Flowing parallel lines that never cross: calm motion behind text",
         "Drift Lines (Ink Current)", alpha=.14)
def drift():
    """Level sets of y + a smooth field: wavy lines at an even spacing that never cross. The field repeats across and
    the levels shift by a whole number down the tile, so it repeats both ways."""
    w, h, step, count = 1200, 720, 4, 54
    f = waves_field(w // step, h // step, 37, n=7, kmax=2, warp=.05)
    f = np.vstack([f, f[:1]])                       # the bottom edge is the top edge again
    rows = np.arange(f.shape[0])[:, None] / (f.shape[0] - 1) * count
    g = rows + 7.0 * (f - f.mean()) / np.abs(f - f.mean()).max()
    lines = contour_lines(g, [k + .5 for k in range(-12, count + 12)], step, wrap_x=True, wrap_y=False, passes=2)
    body = ('<path fill="none" stroke="#000" stroke-width="1.1" stroke-linecap="round" d="'
            + "".join(path_d(ls) for _, ls in lines) + '"/>')
    return svg(w, h, body)


@texture("hatch", 480, 480, "Engraving shade: banknote and old-map feel for headers and cards",
         "Graphite Plate, Silver Hound", alpha=.12)
def hatch():
    """Diagonal lines every 8 px where a smooth field is dark, crossed the other way where it is darker. Lines and
    field both repeat every 480 px, so the tile joins."""
    w = h = 480
    sp = 8                                          # divides 480, so every line meets its own copy at the edge
    f = norm01(waves_field(96, 96, 41, n=7, kmax=2, warp=.05))
    paths = []
    for sign, cut in ((1, .38), (-1, .66)):
        d = []
        for c in range(-h, w + h + 1, sp):
            run = []
            for x in range(0, w + 1, 2):
                y = x - c if sign == 1 else c - x
                if 0 <= y <= h and sample(f, x, y, w, h) > cut:
                    run.append((x, y))
                elif run:
                    d.append(run)
                    run = []
            if run:
                d.append(run)
        paths.append("".join(f"M{r[0][0]} {r[0][1]}L{r[-1][0]} {r[-1][1]}" for r in d if len(r) > 1))
    body = (f'<g fill="none" stroke="#000" stroke-linecap="round"><path stroke-width="1.1" d="{paths[0]}"/>'
            f'<path stroke-width="1" d="{paths[1]}"/></g>')
    return svg(w, h, body)


@texture("rings", 800, 800, "A single moire bloom for a hero corner or an empty state (do not repeat)",
         "Silver Moire", repeat="no-repeat", position="center", alpha=.14)
def rings():
    w = h = 800
    a = "".join(f'<circle cx="400" cy="400" r="{r}"/>' for r in range(6, 400, 7))
    b = "".join(f'<circle cx="452" cy="371" r="{r}"/>' for r in range(6, 420, 7))
    body = (f'<g fill="none" stroke="#000" stroke-width="1.2">{a}</g>'
            f'<g fill="none" stroke="#000" stroke-width="1.2" opacity=".75">{b}</g>')
    return svg(w, h, body)


@texture("scanlines", 4, 3, "CRT screen lines over a dark panel or an image", "CRT Screen, Phosphor Bloom", alpha=.18)
def scanlines():
    return svg(4, 3, '<rect width="4" height="1"/>')


# ---------------------------------------------------------------- dots

def _halftone_band(cell: int, rows: int) -> str:
    w, h = cell * 2, cell * rows
    dots = []
    for r in range(rows):
        t = (r + .5) / rows
        rad = cell * .72 * (t ** 1.35)
        if rad < .35:
            continue
        y = (r + .5) * cell
        xs = (cell * .5, cell * 1.5) if r % 2 == 0 else (0, cell, cell * 2)
        dots += [f'<circle cx="{x:g}" cy="{y:.2f}" r="{rad:.2f}"/>' for x in xs]
    return svg(w, h + 2, f'{"".join(dots)}<rect y="{h}" width="{w}" height="2"/>')


@texture("halftone-edge", 18, 65, "A band of print dots from specks to solid: where a page meets a dark block",
         "Press Screen", repeat="repeat-x", position="0 100%", alpha=1, group="dots")
def halftone_edge():
    """Same as Host Managers' footer edge: a 45 degree screen, 9 px cells, 7 rows."""
    return _halftone_band(9, 7)


@texture("halftone-bloom", 640, 640, "Dots that swell toward the centre: a sun or spotlight behind a figure",
         "Halftone Field, Zero Bloom", repeat="no-repeat", position="center", alpha=.14, group="dots")
def halftone_bloom():
    w = h = 640
    cell = 12
    dots = []
    for j in range(-1, h // cell + 2):
        for i in range(-1, w // cell + 2):
            x = (i + (.5 if j % 2 else 0)) * cell
            y = j * cell * .866
            d = math.hypot(x - w / 2, y - h / 2) / (w / 2)
            t = max(0.0, 1 - d) ** 1.6
            rad = cell * .62 * t
            if rad >= .4 and 0 <= x <= w and 0 <= y <= h:
                dots.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rad:.2f}"/>')
    return svg(w, h, "".join(dots))


@texture("dot-grid", 24, 24, "An even dot grid: quiet backgrounds, empty states, graph paper", "Satin Dots", alpha=.22, group="dots")
def dot_grid():
    return svg(24, 24, '<circle cx="12" cy="12" r="1.25"/>')


@texture("stipple", 400, 400, "Sand stipple, denser in drifts: warm print surfaces", "Silt Grain, Ember Stipple", alpha=.2, group="dots")
def stipple():
    """Random dots kept by a smooth field's density; dots near an edge are drawn again on the other side so the tile
    joins."""
    w = h = 400
    f = norm01(waves_field(80, 80, 53, n=7, kmax=2))
    rnd = random.Random(53)
    dots = []
    for _ in range(9000):
        x, y = rnd.uniform(0, w), rnd.uniform(0, h)
        if rnd.random() < sample(f, x, y, w, h) ** 1.8 * .9:
            r = rnd.uniform(.55, 1.15)
            for dx in (0, -w, w) if (x < r or x > w - r) else (0,):
                for dy in (0, -h, h) if (y < r or y > h - r) else (0,):
                    dots.append(f'<circle cx="{x + dx:.1f}" cy="{y + dy:.1f}" r="{r:.2f}"/>')
    return svg(w, h, "".join(dots))


# ---------------------------------------------------------------- noise

def _grain(size, freq, octaves, slope, cut, seed):
    return svg(size, size,
               f'<filter id="g" x="0" y="0" width="100%" height="100%">'
               f'<feTurbulence type="fractalNoise" baseFrequency="{freq}" numOctaves="{octaves}" seed="{seed}" '
               f'stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 {slope} 0 0 0 {cut}"/>'
               f'</filter><rect width="{size}" height="{size}" filter="url(#g)"/>')


@texture("grain", 220, 220, "Fine paper grain on tinted panels (alpha .04 to .08)", "Film Grain, Silt Grain", alpha=.07, group="noise")
def grain():
    return _grain(220, ".85", 2, 4, -2.3, 7)


@texture("grain-riso", 260, 260, "Coarser, clumpy riso grain for posters and warm boxes", "Riso Glow, Warm Press", alpha=.09, group="noise")
def grain_riso():
    return _grain(260, ".42", 3, 5, -3.1, 19)


# ---------------------------------------------------------------- pixels

_BAYER8 = np.array([[0, 32, 8, 40, 2, 34, 10, 42], [48, 16, 56, 24, 50, 18, 58, 26],
                    [12, 44, 4, 36, 14, 46, 6, 38], [60, 28, 52, 20, 62, 30, 54, 22],
                    [3, 35, 11, 43, 1, 33, 9, 41], [51, 19, 59, 27, 49, 17, 57, 25],
                    [15, 47, 7, 39, 13, 45, 5, 37], [63, 31, 55, 23, 61, 29, 53, 21]]) / 64 + 1 / 128


@texture("dither-edge", 64, 96, "An ordered (Bayer) dither fade: pixel edge into a solid block",
         "Bit Plate, Sky Lattice", repeat="repeat-x", position="0 100%", alpha=1, group="pixels")
def dither_edge():
    cols, rows, px = 32, 48, 2
    tone = (np.arange(rows)[:, None] + .5) / rows * np.ones((1, cols))
    on = tone ** 1.2 > np.tile(_BAYER8, (rows // 8, cols // 8))
    return svg(cols * px, rows * px, runs_svg(on, px), ' shape-rendering="crispEdges"')


@texture("dither-blue", 128, 96, "A blue-noise dither fade: grain-like pixels into a solid block, no grid pattern",
         "Bit Plate, Cyanotype Grain", repeat="repeat-x", position="0 100%", alpha=1, group="pixels")
def dither_blue():
    cols, rows, px = 64, 48, 2
    tone = (np.arange(rows)[:, None] + .5) / rows * np.ones((1, cols))
    on = tone ** 1.2 > blue_noise(64)[:rows, :cols]
    return svg(cols * px, rows * px, runs_svg(on, px), ' shape-rendering="crispEdges"')


@texture("stipple-even", 384, 384, "An even, clump-free dot field (blue noise): satin print, quiet panels",
         "Satin Dots, Stardust Rim", alpha=.2, group="dots")
def stipple_even():
    """Blue noise kept at a light tone: every dot keeps its distance, and the map repeats, so the tile joins."""
    n, cell = 64, 6
    b = blue_noise(64)
    rnd = random.Random(29)
    dots = []
    for j in range(n):
        for i in range(n):
            if b[j, i] < .13:
                x, y = (i + .5) * cell, (j + .5) * cell
                dots.append(f'<circle cx="{x:g}" cy="{y:g}" r="{rnd.uniform(.8, 1.25):.2f}"/>')
    return svg(n * cell, n * cell, "".join(dots))


@texture("dither-noise", 160, 160, "Random-threshold pixel dither at a flat mid tone: a retro screen surface",
         "Code Mist, Numeral Field", alpha=.12, group="pixels")
def dither_noise():
    rnd = np.random.default_rng(61)
    n, px = 80, 2
    f = norm01(waves_field(n, n, 61, n=6, kmax=2))
    on = (.18 + .3 * f) > rnd.random((n, n))
    return svg(n * px, n * px, runs_svg(on, px), ' shape-rendering="crispEdges"')


@texture("mosaic", 360, 360, "Square halftone (pixel poster): tiles that grow and shrink across a panel",
         "True Mosaic, Pixel Poster", alpha=.1, group="pixels")
def mosaic():
    w, cell = 360, 12
    n = w // cell
    f = norm01(waves_field(n, n, 71, n=7, kmax=2))
    rects = []
    for j in range(n):
        for i in range(n):
            s = cell * .92 * f[j, i] ** 1.3
            if s >= .8:
                o = (cell - s) / 2
                rects.append(f'<rect x="{i * cell + o:.1f}" y="{j * cell + o:.1f}" width="{s:.1f}" height="{s:.1f}"/>')
    return svg(w, w, "".join(rects), ' shape-rendering="crispEdges"')


@texture("glyphs", 480, 280, "An ASCII field whose characters follow a smooth tone: code, data, terminals",
         "Glyph Study, Retro Matrix", alpha=.14, group="pixels")
def glyphs():
    """Rows of monospace characters chosen by tone. Each row is stretched to the tile width (textLength), so it tiles
    the same whatever monospace font the reader's system has."""
    cols, rows, w, h = 60, 20, 480, 280
    ramp = " .,:;-=+*#%@"
    f = norm01(waves_field(cols, rows, 83, n=7, kmax=2))
    lines = []
    for j in range(rows):
        s = "".join(ramp[min(len(ramp) - 1, int(f[j, i] ** 1.25 * len(ramp)))] for i in range(cols))
        y = (j + .78) * h / rows
        lines.append(f'<text x="0" y="{y:.1f}" textLength="{w}" lengthAdjust="spacing">{html.escape(s)}</text>')
    body = (f'<g font-family="ui-monospace,Menlo,Consolas,monospace" font-size="12" xml:space="preserve">'
            f'{"".join(lines)}</g>')
    return svg(w, h, body)


# ---------------------------------------------------------------- the CSS, from the catalogue

def _v(name: str, root: Path) -> str:
    p = root / "stock" / f"{name}.svg"
    return hashlib.sha256(p.read_bytes()).hexdigest()[:8] if p.exists() else "0"


def css(names: list[str] | None = None, root: Path = ASSETS) -> str:
    """textures.css for the chosen textures (all by default). Each url carries ?v=<hash of the file>, so a changed
    texture is never served from a week-old cache."""
    chosen = [n for n in (names or list(CATALOGUE) + list(CSS_ONLY)) ]
    out = [CSS_HEAD]
    for n in chosen:
        if n in CATALOGUE:
            t = CATALOGUE[n]
            url = f"url(stock/{n}.svg?v={_v(n, root)})"
            rep = "" if t.repeat == "repeat" else f"-webkit-mask-repeat:{t.repeat};mask-repeat:{t.repeat};"
            pos = "" if t.position == "0 0" else f"-webkit-mask-position:{t.position};mask-position:{t.position};"
            move = "" if t.repeat == "no-repeat" else f";--tx-mx:{t.w}px" + (";--tx-my:100%" if t.position == "0 100%" else "")
            out.append(f".tx-{n}{{--tx-a:{t.alpha:g}{move}}}.tx-{n}::before{{-webkit-mask-image:{url};mask-image:{url};"
                       f"-webkit-mask-size:{t.w}px {t.h}px;mask-size:{t.w}px {t.h}px;{rep}{pos}}}".replace(";}", "}"))
        elif n in CSS_ONLY:
            out.append(CSS_ONLY[n])
    out.append(CSS_TAIL)
    return "\n".join(out) + "\n"


CSS_HEAD = """/* urbanodx/textures: our own texture stock. Copy this file with the stock/ folder next to it (or run
   `textures install`). Strict CSP friendly: no inline style, images from 'self'.

   <div class="tx tx-contour tx-fade-r">...</div>

   The texture is a mask on a ::before layer behind the element's content. Its colour is --tx-ink (default: the text
   colour) and its strength --tx-alpha (default: a per-texture value, --tx-a). Set both in the site's CSS, per theme:
   .hero{--tx-ink:var(--rule-2);--tx-alpha:1} */

.tx{position:relative;isolation:isolate}
.tx::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;border-radius:inherit;background:var(--tx-ink,currentColor);opacity:var(--tx-alpha,var(--tx-a,.14));-webkit-mask-repeat:repeat;mask-repeat:repeat;-webkit-mask-position:0 0;mask-position:0 0}

/* fades: the colour runs out toward one side, so text on the other side stays clean */
.tx-fade-r::before{background:linear-gradient(90deg,transparent 35%,var(--tx-ink,currentColor) 85%)}
.tx-fade-l::before{background:linear-gradient(270deg,transparent 35%,var(--tx-ink,currentColor) 85%)}
.tx-fade-b::before{background:linear-gradient(180deg,transparent 30%,var(--tx-ink,currentColor))}
.tx-fade-t::before{background:linear-gradient(0deg,transparent 30%,var(--tx-ink,currentColor))}
.tx-corner::before{background:radial-gradient(110% 90% at 100% 0,var(--tx-ink,currentColor),transparent 70%)}

/* textures */"""

CSS_ONLY = {
    "holo": ".tx-holo{--tx-a:.4}.tx-holo::before{-webkit-mask-image:none;mask-image:none;background:linear-gradient(115deg,#ffd1e8 0%,#c8e7ff 22%,#d9ffe4 42%,#fff3c4 60%,#e5d4ff 80%,#ffd1e8 100%)}",
    "bloom": ".tx-bloom{--tx-a:.35}.tx-bloom::before{-webkit-mask-image:none;mask-image:none;background:radial-gradient(60% 55% at 70% 30%,var(--tx-ink,currentColor),transparent 70%),radial-gradient(45% 40% at 20% 80%,var(--tx-ink-2,var(--tx-ink,currentColor)),transparent 70%);filter:blur(24px)}",
}

CSS_TAIL = """
/* motion: the texture drifts one tile in --tx-speed (default 120 s); off for readers who ask for less motion */
.tx-move::before{animation:tx-move var(--tx-speed,120s) linear infinite}
@keyframes tx-move{to{-webkit-mask-position:var(--tx-mx,240px) var(--tx-my,0);mask-position:var(--tx-mx,240px) var(--tx-my,0)}}
@media (prefers-reduced-motion:reduce){.tx-move::before{animation:none}}
@media print{.tx::before{display:none}}"""


def build(names: list[str] | None = None, root: Path = ASSETS) -> list[tuple[str, int]]:
    """Writes the chosen textures (all by default) and the full textures.css under root."""
    (root / "stock").mkdir(parents=True, exist_ok=True)
    done = []
    for n in names or list(CATALOGUE):
        out = CATALOGUE[n].draw()
        (root / "stock" / f"{n}.svg").write_text(out)
        done.append((n, len(out.encode())))
    (root / "textures.css").write_text(css(root=root))
    return done
