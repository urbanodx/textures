"""Gradients with a light source: ten looks drawn from numbers and coloured from one accent and one ground colour.

    textures gradient silk out.webp --accent '#1d4ed8' --ground '#0b0c10'

What separates these from the blurred purple blob: the frame is full of colour, shadows are deep violet or petrol and never
black, a second hue sits beside the accent, crisp edges meet soft ones, and the grain scatters the colours into each other.
Our own maths and colours; no picture or code of anyone else's.
"""

from __future__ import annotations

import io
import math
from pathlib import Path
from typing import Callable

import numpy as np

# ---------------------------------------------------------------- colour (OKLab, Bjorn Ottosson's published matrices)

_M1 = np.array([[.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566],
                [.0883024619, .2817188376, .6299787005]])
_M2 = np.array([[.2104542553, .7936177850, -.0040720468], [1.9779984951, -2.4285922050, .4505937099],
                [.0259040371, .7827717662, -.8086757660]])


def _hex_rgb(color: str) -> np.ndarray:
    c = color.strip().lstrip("#")
    if len(c) != 6 or any(x not in "0123456789abcdefABCDEF" for x in c):
        raise ValueError(f"{color!r} is not a #rrggbb colour")
    return np.array([int(c[i:i + 2], 16) for i in (0, 2, 4)]) / 255


def _linear(c):
    return np.where(c <= .04045, c / 12.92, ((np.maximum(c, 0) + .055) / 1.055) ** 2.4)


def _srgb(c):
    return np.where(c <= .0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 0), 1 / 2.4) - .055)


def _lch(color: str) -> tuple:
    L, a, b = np.cbrt(_linear(_hex_rgb(color)) @ _M1.T) @ _M2.T
    return float(L), float(math.hypot(a, b)), math.degrees(math.atan2(b, a)) % 360


def _lab_linear(lab):
    return ((lab @ np.linalg.inv(_M2).T) ** 3) @ np.linalg.inv(_M1).T


def _lab(L: float, C: float, H: float) -> np.ndarray:
    """OKLCH to OKLab, with the chroma lowered until sRGB can show it (clipping would shift the hue)."""
    a, b = math.cos(math.radians(H)), math.sin(math.radians(H))
    lo, hi = 0.0, C
    for _ in range(18):
        mid = (lo + hi) / 2
        rgb = _lab_linear(np.array([L, mid * a, mid * b]))
        lo, hi = (mid, hi) if rgb.min() >= -1e-4 and rgb.max() <= 1.0001 else (lo, mid)
    return np.array([L, lo * a, lo * b])


def _hue(a: float, b: float, k: float) -> float:
    """From hue a toward hue b, k of the way, the short way round."""
    return a + ((b - a + 180) % 360 - 180) * k


def ramps(accent: str, ground: str, size: int = 1024) -> np.ndarray:
    """Two colour tables (linear RGB, 0 the calm end to 1 the strong end) that share both ends. The first runs through the
    accent, the second through a partner hue beside it; a look mixes them, so a picture holds two or three hues. Shadows
    are deep violet, indigo or petrol, never grey or black, and lights lean to butter, lime, mint or sky."""
    _, aC, aH = _lch(accent)
    C = aC if aC < .03 else min(max(aC, .13), .20)
    if aH < 75 or aH >= 335:
        shade, lit, partner = (312, 82, 2) if 22 <= aH < 75 else (302, 48, 38)
    elif aH < 118:
        shade, lit, partner = 25, 100, 45
    elif aH < 168:
        shade, lit, partner = 225, 112, 190
    elif aH < 232:
        shade, lit, partner = 272, 150, 252
    elif aH < 285:
        shade, lit, partner = 288, 215, 318
    else:
        shade, lit, partner = 285, 55, 12
    tables = []
    for mid in (aH, partner):
        if _lch(ground)[0] < .5:
            stops = [(0, .165, C * .42, shade), (.20, .27, C * .80, _hue(shade, mid, .35)), (.42, .44, C * 1.10, _hue(shade, mid, .82)),
                     (.62, .61, C * 1.20, mid), (.82, .78, C * .95, _hue(mid, lit, .55)), (1, .94, C * .40, lit)]
        else:
            gL, gC, gH = _lch(ground)
            stops = [(0, gL, gC, gH), (.20, .925, C * .34, lit), (.42, .83, C * .75, _hue(lit, mid, .55)), (.64, .68, C * 1.15, mid),
                     (.84, .50, C * 1.15, _hue(mid, shade, .45)), (1, .33, C * .95, shade)]
        at = np.array([v[0] for v in stops])
        lab = np.array([_lab(L, c, h) for _, L, c, h in stops])
        table = np.stack([np.interp(np.linspace(0, 1, size), at, lab[:, k]) for k in range(3)], 1)
        kern = np.exp(-np.linspace(-2.2, 2.2, size // 8) ** 2)      # rounds the corners at the stops: no visible bands
        pad = len(kern)
        table = np.stack([np.convolve(np.pad(table[:, k], pad, mode="reflect", reflect_type="odd"), kern / kern.sum(),
                                      mode="same")[pad:-pad] for k in range(3)], 1)
        tables.append(np.clip(_lab_linear(table), 0, 1))
    return np.stack(tables)


# ---------------------------------------------------------------- shapes. y runs 0 to 1, x runs 0 to width / height.
# Each look returns (strength 0 to 1, share of the partner hue 0 to 1, how much the grain scatters the colours).

def _step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _noise(x, y, rng, freq: float = 1.0, octaves: int = 1, gain: float = .5):
    """Perlin noise, about -1 to 1, at any points; octaves add finer detail."""
    out, amp, total = 0, 1.0, 0.0
    for _ in range(octaves):
        perm = rng.permutation(256).astype(np.int32)
        ang = rng.uniform(0, 2 * math.pi, 256).astype(np.float32)
        gx, gy = np.cos(ang), np.sin(ang)
        px, py = x * freq + rng.uniform(0, 99), y * freq + rng.uniform(0, 99)
        ix, iy = np.floor(px).astype(np.int32), np.floor(py).astype(np.int32)
        fx, fy = px - ix, py - iy
        u, v = fx ** 3 * (fx * (fx * 6 - 15) + 10), fy ** 3 * (fy * (fy * 6 - 15) + 10)

        def corner(dx, dy):
            g = perm[(perm[(ix + dx) & 255] + iy + dy) & 255]
            return gx[g] * (fx - dx) + gy[g] * (fy - dy)

        top, low = corner(0, 0) * (1 - u) + corner(1, 0) * u, corner(0, 1) * (1 - u) + corner(1, 1) * u
        out = out + amp * 1.5 * (top * (1 - v) + low * v)
        total, amp, freq = total + amp, amp * gain, freq * 2.03
    return out / total ** .75


def _turn(x, y, deg: float):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return x * c + y * s, -x * s + y * c


LOOKS: dict[str, tuple[Callable, str]] = {}


def look(name: str, use: str):
    def wrap(fn):
        LOOKS[name] = (fn, use)
        return fn
    return wrap


@look("limb", "A sky that brightens down to the edge of a planet")
def limb(x, y, ar, rng):
    cx, r = ar * rng.uniform(.72, .80), rng.uniform(1.9, 2.3)
    d = np.hypot(x - cx, y - (.70 + r)) - r
    side = np.exp(-((x - cx) / (ar * .46)) ** 2)
    sky = .10 + .58 * np.exp(-np.maximum(d, 0) / .30) * (.22 + .78 * side) + .34 * np.exp(-np.maximum(d, 0) / .045) * side
    under = .03 + .30 * np.exp(-((x - .1 * ar) ** 2 + (y - 1.25) ** 2) / .22) + .10 * np.exp(np.minimum(d, 0) / .05) * side
    edge = _step(-.012, .002, d)
    return under * (1 - edge) + sky * edge, _step(.2 * ar, 1.0 * ar, x) * np.exp(-np.abs(d) / .35), .055


@look("silk", "Wide strokes of light, each with one crisp edge and one soft one")
def silk(x, y, ar, rng):
    u, v = _turn(x - ar / 2, y - .5, rng.uniform(9, 17))
    v = v + .10 * np.sin(1.5 * u + rng.uniform(0, 6)) + .05 * _noise(u, v, rng, .8)
    t, mix = .06 + .10 * _step(-.6, .7, v), np.full_like(x, .2)
    at = -.62
    for k in range(5):
        at += rng.uniform(.20, .30)
        c = at + .05 * np.sin(1.1 * u + k * 1.9)
        w = v - c
        body = np.where(w < 0, np.exp(-(w / rng.uniform(.022, .05)) ** 2), np.exp(-(w / rng.uniform(.10, .19)) ** 2))
        along = .5 + .5 * np.sin(rng.uniform(.7, 1.2) * u + rng.uniform(0, 6))
        power = rng.uniform(.66, .86) * (.40 + .60 * along) * (.36 + .64 * _step(.18 * ar, .78 * ar, x))
        t = t * (1 - body) + np.maximum(power, t) * body
        mix = mix * (1 - body) + (k % 2) * body
    return t, mix, .050


@look("halo", "A thick ring of light, cropped by the frame, its colour turning as it goes round")
def halo(x, y, ar, rng):
    cx, cy, r = ar * rng.uniform(.68, .76), rng.uniform(.48, .62), rng.uniform(.52, .60)
    dx, dy = x - cx, y - cy
    ang = np.arctan2(dy, dx)
    d = np.hypot(dx, dy) - r + .014 * np.sin(2 * ang + rng.uniform(0, 6)) + .02 * _noise(x, y, rng, 1.2)
    lit = .5 + .5 * np.cos(ang - rng.uniform(3.7, 4.5))
    tube = np.where(d < 0, np.exp(-(d / .045) ** 2), np.exp(-(np.maximum(d, 0) / .30) ** 1.6))
    second = np.exp(-((d - .47) / .10) ** 2) * (.5 + .5 * np.cos(ang - 1.0))
    t = .05 + tube * (.34 + .56 * lit ** 1.2) + .30 * second + .30 * _step(-.02, -.16, d) * _step(-.25, 1.15, (dy - .5 * dx) / r)
    return t, np.clip(1 - lit * 1.25 + .5 * second, 0, 1), .050


@look("plume", "Fine rays rising from a curved edge")
def plume(x, y, ar, rng):
    cx, r = ar * rng.uniform(.58, .70), rng.uniform(1.0, 1.25)
    dx, dy = x - cx, y - (.80 + r)
    d, ang = np.hypot(dx, dy) - r, np.arctan2(dx, -dy)
    sway = ang + .16 * np.maximum(d, 0) * np.sin(2.4 * ang + 1) + .02 * _noise(x, y, rng, 1.5)
    fibre = .5 + .5 * _noise(sway * 9, d * .55, rng, 1.0, 4, .62)
    broad = .5 + .5 * _noise(sway * 3, d * .3, rng, 1.0, 2)
    reach = .13 + .62 * np.clip(broad, 0, 1) ** 1.6 * np.exp(-(ang / .75) ** 2)
    up = np.exp(-(np.maximum(d, 0) / reach) ** .92)
    t = up * (.60 + .46 * np.clip(fibre, 0, 1)) * (.30 + .70 * np.exp(-(ang / .90) ** 2))
    return np.where(d > 0, t + .03, _step(-.05, .004, d) * t), np.clip(1.15 * up * (1 - broad) + .15, 0, 1), .045


@look("current", "Two liquids pulled past each other, in fine strands")
def current(x, y, ar, rng):
    u, v = _turn(x - ar / 2, y - .5, -rng.uniform(24, 34))
    a = _noise(u * .8, v * 1.5, rng, 1.1, 3)
    b = _noise(u * .8 + .7 * a, v * 1.5 + .7 * a, rng, 1.4, 3)
    w = v + .20 * a + .13 * b
    strands = _noise(u * .22 + .3 * b, w * 6.5, rng, 1.0, 5, .66)
    mass = _step(-.34, .16, w + .10 * a) * (1 - .62 * _step(.24, .62, w))
    t = .10 + .60 * mass + .24 * strands * (.35 + .65 * mass) + .10 * b
    return t, np.clip(.5 - 1.3 * w + .5 * a, 0, 1), .045


@look("ember", "Heat around a dark shape, scattered like a thermal picture")
def ember(x, y, ar, rng):
    f = (x / ar - .46) * 1.25 + .30 * _noise(x, y, rng, .95, 2) + .10 * np.sin(2.6 * y + rng.uniform(0, 6))
    crest = np.where(f > 0, np.exp(-(np.maximum(f, 0) / .30) ** 1.15), np.exp(np.minimum(f, 0) / .045))
    t = .84 * crest + .20 * _step(.0, .30, f)
    return t, _step(.10, .62, f), .040 + .075 * _step(.02, .34, f)


@look("sheets", "Large overlapping petals, each shaded into the next")
def sheets(x, y, ar, rng):
    px, py = -.18 * ar, 1.32
    ang = np.degrees(np.arctan2(py - y, x - px)) + 7 * np.sin(1.35 * np.hypot(x - px, y - py) + rng.uniform(0, 6))
    along = np.hypot(x - px, y - py) / math.hypot(1.18 * ar, 1.32)
    t, mix = .12 + .30 * along, np.zeros_like(x)
    edges = np.cumsum(rng.uniform(12, 18, 7)) - 4
    for k, e in enumerate(edges):
        inside = _step(e - .16, e + .16, ang)
        t = t * (1 - .62 * np.exp(-np.maximum(e - ang, 0) / 4.5) * (1 - inside))
        depth = np.exp(-np.maximum(ang - e, 0) / rng.uniform(9, 14))
        level = .10 + (.62 + .16 * (k % 2)) * depth * _step(.10, .95, along) + .10 * along
        t = t * (1 - inside) + level * inside
        mix = mix * (1 - inside) + np.clip((k % 3) / 2 + .35 * (along - .5), 0, 1) * inside
    return t, mix, .055


@look("reeded", "A sky of several colours seen through ribbed glass")
def reeded(x, y, ar, rng):
    ribs = 9 * ar / 1.6
    cell = x / ar * ribs
    phase = cell - np.floor(cell)
    sx = (np.floor(cell) + .5) / ribs * ar + (phase - .5) * .55
    sy = y + .22 * (phase - .5) ** 2 + .10 * (phase - .5)
    warp = .16 * _noise(sx, sy, rng, 1.0, 2)
    band = sy + warp - .60 + .26 * (sx / ar - .5)
    t = .12 + .74 * np.exp(-(band / np.where(band < 0, .30, .15)) ** 2) * (.20 + .80 * _step(.12 * ar, .92 * ar, sx))
    t = t * (1 - .40 * np.exp(-phase / .07)) + .09 * np.exp(-((phase - .86) / .07) ** 2) * (.3 + t)
    return t, _step(-.36, .10, -band), .050


@look("ridges", "A few large veils, one behind the other")
def ridges(x, y, ar, rng):
    t = .07 + .12 * _step(.1, .75, y) * _step(0, ar, x)
    mix = np.full_like(x, .3)
    levels = ((.42, .16, .0), (.72, .20, .85), (.30, .22, .4), (.90, .26, .05))
    top = .46
    for k, (edge, fall, hue) in enumerate(levels):
        line = top + .24 * (.5 - x / ar) + .13 * _noise(x, 0 * y + k, rng, .9, 2) + .02 * np.sin(3 * x + k)
        d = y - line
        soft = rng.uniform(.006, .02) if k % 2 else rng.uniform(.03, .07)
        inside = _step(-soft, soft, d)
        body = edge * (.40 + .60 * np.exp(-np.maximum(d, 0) / fall)) * (.42 + .58 * _step(.05 * ar, .8 * ar, x)) + .10 * np.exp(-np.abs(d) / .018) * (k % 2)
        t = t * (1 - inside) + body * inside
        mix = mix * (1 - inside) + hue * inside
        top += rng.uniform(.13, .19)
    return t, mix, .060


@look("dusk", "Soft clouds of colour with film grain: the quietest one")
def dusk(x, y, ar, rng):
    a, b = _noise(x, y, rng, .7, 2), _noise(x + 5, y, rng, .7, 2)
    x2, y2 = x + .34 * a, y + .30 * b
    t = .16 + .50 * _step(-.1, 1.15, .62 * x2 / ar + .55 * y2 - .12) + .20 * _noise(x2, y2, rng, 1.0)
    return t, _step(.25, .85, y2 + .3 * a), .055


# ---------------------------------------------------------------- drawing

def draw(name: str, accent: str, ground: str, width: int = 1600, height: int = 900, seed: int | None = None,
         grain: float = 1.0, flip: bool = False) -> np.ndarray:
    """The picture as sRGB, 0 to 1. The seed comes from the accent unless given: one site, one picture."""
    if name not in LOOKS:
        raise ValueError(f"unknown gradient {name!r}. Known: {' '.join(LOOKS)}")
    seed = int(round(float(_hex_rgb(accent) @ [255 * 65536, 255 * 256, 255]))) if seed is None else seed
    ar = width / height
    x, y = np.meshgrid((np.arange(width) + .5) / height, (np.arange(height) + .5) / height)
    light, partner, scatter = LOOKS[name][0](x, y, ar, np.random.default_rng(seed))
    if flip:
        light, partner = light[:, ::-1], partner[:, ::-1]
        scatter = scatter[:, ::-1] if isinstance(scatter, np.ndarray) else scatter
    tables = ramps(accent, ground)
    top = tables.shape[1] - 1
    if _lch(ground)[0] >= .5:
        light = np.clip(light, 0, 1) ** 1.25                       # keep more paper on a light ground
    # The grain moves a pixel along the colours instead of adding grey, so neighbours scatter into each other like film.
    light = np.clip(light + _grain(height, width, seed + 1) * scatter * grain * (.55 + .45 * _step(.05, .40, light)), 0, 1)
    partner = np.clip(partner + _grain(height, width, seed + 2) * .10 * grain, 0, 1)[..., None]
    at = light * top
    i = np.minimum(at.astype(int), top - 1)
    f = (at - i)[..., None]
    one, two = (t[i] * (1 - f) + t[i + 1] * f for t in tables)
    return _srgb(np.clip(one * (1 - partner) + two * partner, 0, 1))


def _grain(height: int, width: int, seed: int) -> np.ndarray:
    """Film grain about 1.5 px wide, standard deviation 1."""
    n = np.random.default_rng(seed).normal(0, 1, (height, width))
    n = n + .55 * (np.roll(n, 1, 0) + np.roll(n, 1, 1)) + .30 * np.roll(np.roll(n, 1, 0), 1, 1)
    return n / n.std()


def calm(rgb: np.ndarray) -> dict:
    """For the left, right, top and bottom part: the better text colour and its lowest contrast on 98% of the pixels."""
    lum = _linear(rgb) @ np.array([.2126, .7152, .0722])
    h, w = lum.shape
    parts = {"left": lum[:, :int(w * .45)], "right": lum[:, int(w * .55):], "top": lum[:int(h * .45)], "bottom": lum[int(h * .55):]}
    out = {}
    for side, p in parts.items():
        white, black = 1.05 / (np.percentile(p, 98) + .05), (np.percentile(p, 2) + .05) / .05
        out[side] = ("#ffffff", round(float(white), 1)) if white >= black else ("#000000", round(float(black), 1))
    return out


def save(name: str, out: str, accent: str, ground: str, width: int = 1600, height: int = 900, seed: int | None = None,
         grain: float = 1.0, flip: bool = False, max_kb: int = 120) -> dict:
    """Writes the file. WebP and JPEG quality falls until the file is under max_kb."""
    from PIL import Image

    rgb = draw(name, accent, ground, width, height, seed, grain, flip)
    img, path = Image.fromarray((rgb * 255 + .5).astype(np.uint8)), Path(out)
    path.parent.mkdir(parents=True, exist_ok=True)
    kind = {".webp": "WEBP", ".jpg": "JPEG", ".jpeg": "JPEG"}.get(path.suffix.lower())
    if kind:
        for quality in range(82, 38, -6):
            buf = io.BytesIO()
            img.save(buf, kind, quality=quality, **({"method": 6} if kind == "WEBP" else {"progressive": True}))
            if buf.tell() <= max_kb * 1024:
                break
        path.write_bytes(buf.getvalue())
    else:
        img.save(path)
    return {"file": str(path), "kb": round(path.stat().st_size / 1024), "size": [width, height], "calm": calm(rgb)}


# The pictures in the gallery and the README: a colour per look, each on a dark and a light ground.
SHOWN = {"limb": "#0f766e", "silk": "#c2410c", "halo": "#be123c", "sheets": "#0e7490", "ridges": "#15803d", "plume": "#b45309",
         "current": "#0369a1", "ember": "#9a3412", "reeded": "#ac495d", "dusk": "#a16207"}
GROUNDS = {"dark": "#0b0c10", "light": "#f8f7f4"}


def examples(ex: Path) -> list[tuple[str, int]]:
    """Draws SHOWN into ex/gradients/."""
    done = []
    for name, accent in SHOWN.items():
        for theme, ground in GROUNDS.items():
            out = ex / "gradients" / f"{name}-{theme}.webp"
            save(name, str(out), accent, ground, 1440, 720, max_kb=100)
            done.append((f"gradients/{out.name}", out.stat().st_size))
    return done
