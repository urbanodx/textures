"""Gradients with a light source: ten looks drawn from numbers and coloured from one accent and one ground colour.

    textures gradient silk out.webp --accent '#1d4ed8' --ground '#0b0c10'

What separates these from the blurred purple blob: one light, a hue that travels from shadow to highlight, one large calm
area for text, and film grain that hides banding. Our own maths and colours; no picture or code of anyone else's.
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


def _toward(hue: float, target: float, step: float) -> float:
    gap = (target - hue + 180) % 360 - 180
    return hue + max(-step, min(step, gap))


def ramp(accent: str, ground: str, size: int = 1024) -> np.ndarray:
    """A table from 0 (the ground) to 1 (full light), linear RGB. Lit parts lean to the nearest naturally light hue (yellow,
    cyan or pink) and shadows lean to blue or red, the way real light does, so the middle never goes grey."""
    gL, gC, gH = _lch(ground)
    _, aC, aH = _lch(accent)
    grey = aC < .03
    C = aC if grey else max(aC, .11)
    lit = 85 if aH < 110 or aH >= 345 else 118 if aH < 160 else 200 if aH < 285 else 380
    dark = 275 if 110 <= aH < 330 else 5
    if gL < .5:
        stops = [(0, gL, gC, gH), (.24, max(gL + .07, .24), C * .75, _toward(aH, dark, 28)), (.5, .50, C * 1.15, aH),
                 (.76, .74, C, _toward(aH, lit, 34)), (1, .95, C * .32, _toward(aH, lit, 62))]
    else:
        stops = [(0, gL, gC, gH), (.24, .90, C * .38, _toward(aH, lit, 60)), (.5, .77, C * .9, _toward(aH, lit, 34)),
                 (.76, .57, C * 1.15, aH), (1, .33, C * .85, _toward(aH, dark, 28))]
    at = np.array([s[0] for s in stops])
    lab = np.array([_lab(L, c, h) for _, L, c, h in stops])
    x = np.linspace(0, 1, size)
    table = np.stack([np.interp(x, at, lab[:, k]) for k in range(3)], 1)
    kern = np.exp(-np.linspace(-2.2, 2.2, size // 7) ** 2)          # rounds the corners at the stops: no visible bands
    pad = len(kern)
    table = np.stack([np.convolve(np.pad(table[:, k], pad, mode="reflect", reflect_type="odd"), kern / kern.sum(),
                                  mode="same")[pad:-pad] for k in range(3)], 1)
    return np.clip(_lab_linear(table), 0, 1)


# ---------------------------------------------------------------- shapes: each returns light, 0 to 1. y runs 0 to 1, x 0 to w/h

def _step(a: float, b: float, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _noise(x, y, rng, freq: float, n: int = 7):
    """Smooth noise at any point, about -1 to 1: waves in random directions, evaluated per pixel, so there is no grid."""
    out = 0
    for _ in range(n):
        ang, f, ph = rng.uniform(0, 2 * math.pi), freq * rng.uniform(.55, 1.35), rng.uniform(0, 2 * math.pi)
        out = out + np.sin(2 * math.pi * f * (x * math.cos(ang) + y * math.sin(ang)) + ph)
    return out / (n * .62)


def _threads(v, rng, freqs=(5, 11, 23, 47), fall: float = .62):
    """Fine lines across v: a sum of waves with falling strength, 0 to 1."""
    out, total = 0, 0
    for k, f in enumerate(freqs):
        for _ in range(2):
            out = out + fall ** k * np.sin(2 * math.pi * f * rng.uniform(.8, 1.25) * v + rng.uniform(0, 6.28))
            total += fall ** k
    return .5 + .5 * out / (total * .6)


def _turn(x, y, deg: float):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return x * c + y * s, -x * s + y * c


LOOKS: dict[str, tuple[Callable, str]] = {}


def look(name: str, use: str):
    def wrap(fn):
        LOOKS[name] = (fn, use)
        return fn
    return wrap


@look("limb", "The edge of a planet at first light. Calm: the top and left")
def limb(x, y, ar, rng):
    cx, r = ar * rng.uniform(.72, .86), rng.uniform(1.9, 2.3)
    d = np.hypot(x - cx, y - (.70 + r)) - r
    side = np.exp(-((x - cx) / (ar * .52)) ** 2)
    air = .62 * np.exp(-np.maximum(d, 0) / .20) + .42 * np.exp(-np.maximum(d, 0) / .035)
    body = .20 * np.exp(np.minimum(d, 0) / .10)
    return np.where(d > 0, air, body + (air - body) * _step(-.014, 0, d)) * (.18 + .82 * side)


@look("silk", "Cloth lit from one side, in large folds. Calm: the left")
def silk(x, y, ar, rng):
    u, v = _turn(x, y, rng.uniform(24, 36))
    u = u + .10 * _noise(x, y, rng, .55) + .05 * np.sin(2 * math.pi * (.7 * v + rng.uniform()))
    ph = rng.uniform(0, 6.28)
    height = np.sin(2 * math.pi * 1.15 * u + ph) + .42 * np.sin(2 * math.pi * 2.5 * u + 1.7 * ph + 1.3 * v)
    slope = np.gradient(height, axis=1) * x.shape[1] / ar
    facing = .5 + .5 * slope / np.abs(slope).max()
    sheen = np.exp(-((facing - .90) / .10) ** 2)
    return (.70 * facing ** 1.9 + .28 * sheen) * (.12 + .88 * _step(.10 * ar, .78 * ar, x))


@look("halo", "Light bending round a dark disc. Calm: the left and the disc itself")
def halo(x, y, ar, rng):
    cx, cy, r = ar * rng.uniform(.74, .80), rng.uniform(.50, .60), rng.uniform(.36, .42)
    dx, dy = x - cx, y - cy
    d = np.hypot(dx, dy) * (1 + .03 * _noise(x, y, rng, .8)) - r
    lit = .5 + .5 * np.cos(np.arctan2(dy, dx) - rng.uniform(3.6, 4.4))
    rim = np.where(d > 0, np.exp(-np.maximum(d, 0) / .11), np.exp(np.minimum(d, 0) / .028))
    haze = np.where(d > 0, np.exp(-np.maximum(d, 0) / .42), np.exp(np.minimum(d, 0) / .10))
    return rim * (.16 + .84 * lit ** 1.4) + .20 * haze * lit


@look("plume", "Fine rays rising from a curved edge. Calm: the top and left")
def plume(x, y, ar, rng):
    cx, r = ar * rng.uniform(.70, .80), rng.uniform(.75, .95)
    dx, dy = x - cx, y - (.82 + r)
    d, ang = np.hypot(dx, dy) - r, np.arctan2(dx, -dy)
    rays = _threads(ang + .10 * d * np.sin(3 * ang + 1), rng, (2.2, 5, 11, 24))
    reach = (.10 + .42 * np.clip(rays, 0, 1) ** 1.5) * (.35 + .65 * np.exp(-(ang / .55) ** 2))
    up = np.exp(-np.maximum(d, 0) / reach)
    return np.where(d > 0, up * (.72 + .28 * rays), _step(-.055, 0, d)) * (.10 + .90 * np.exp(-(ang / .75) ** 2))


@look("current", "Liquid pulled into fine strands. Calm: two corners only, so no text on it")
def current(x, y, ar, rng):
    u, v = _turn(x - ar * .60, y - .5, -rng.uniform(28, 38))
    bend = .10 * _noise(u, v, rng, .55) + .035 * _noise(u, v, rng, 1.5)
    w = v + bend
    body = np.exp(-(w / .26) ** 2)
    strands = _threads(w + .02 * _noise(u, v, rng, 1.1), rng, (3.2, 7, 15, 33))
    crest = np.exp(-((w + .07) / .07) ** 2)
    return body * (.22 + .58 * np.clip(strands, 0, 1) ** 1.3) + .26 * crest * body


@look("ember", "A hot edge around dark shapes. Calm: the dark shapes, mostly left")
def ember(x, y, ar, rng):
    f = (x / ar - .62) * 1.5 + .34 * _noise(x, y, rng, .62, 5)
    return np.where(f > 0, .16 + .84 * np.exp(-np.maximum(f, 0) / .26), np.exp(np.minimum(f, 0) / .055))


@look("sheets", "Large overlapping sheets, each with its own shadow. Calm: the lower left")
def sheets(x, y, ar, rng):
    px, py = -.12 * ar, 1.25
    ang = np.degrees(np.arctan2(py - y, x - px)) + 5 * np.sin(1.7 * np.hypot(x - px, y - py) + rng.uniform(0, 6.28))
    edges = np.cumsum(rng.uniform(11, 17, 7)) + 2
    out = .05 + .10 * _step(0, 2.2, x)
    for k, e in enumerate(edges):
        inside = _step(e - .10, e + .10, ang)
        shade = 1 - .70 * np.exp(-np.maximum(edges[k] - ang, 0) / 3.2)
        out = out * shade
        depth = np.exp(-np.maximum(ang - e, 0) / 9)
        level = (.10 + .72 * depth) * (.15 + .85 * _step(.25 * ar, 1.05 * ar, x))
        out = out * (1 - inside) + level * inside
    return out


@look("reeded", "A soft light seen through ribbed glass. Calm: the left")
def reeded(x, y, ar, rng):
    ribs = 13 * ar / 1.6
    cell = x / ar * ribs
    phase = cell - np.floor(cell)
    sx = (np.floor(cell) + .5) / ribs * ar + (phase - .5) * .42
    sy = y + .16 * (phase - .5) ** 2
    ph = rng.uniform(-.06, .06)
    band = sy - (.86 - .46 * sx / ar + ph + .05 * np.sin(4 * sx))
    light = np.exp(-(band / .19) ** 2) * _step(.12 * ar, .85 * ar, sx) + .30 * np.exp(-((band + .36) / .24) ** 2) * sx / ar
    return light * (.80 + .20 * np.sin(math.pi * phase)) * (1 - .45 * np.exp(-phase / .05))


@look("ridges", "Hills in mist, each with a lit crest. Calm: the top")
def ridges(x, y, ar, rng):
    out = np.zeros_like(x)
    for k in range(5):
        s = k / 4
        top = .40 + .46 * s - (.20 - .07 * s) * x / ar + .055 * _noise(x, 0 * y, rng, .55 + .35 * s, 5)
        d = y - top
        lit = (.34 + .66 * _step(0, ar, x)) * (.95 - .30 * s)
        hill = lit * (.62 * np.exp(-np.maximum(d, 0) / .13) + .30 * np.exp(-np.maximum(d, 0) / .02)) + .03
        inside = _step(-.004, .006, d)
        out = out * (1 - inside) + hill * inside
    return out


@look("dusk", "The quietest one: a low glow in one corner. Calm: everywhere but that corner")
def dusk(x, y, ar, rng):
    x2, y2 = x + .10 * _noise(x, y, rng, .5), y + .08 * _noise(x, y, rng, .5)
    d = np.hypot((x2 - ar * 1.02) / 1.25, y2 - 1.08)
    return .90 * np.exp(-(d / .62) ** 2) + .16 * np.exp(-((x2 - .55 * ar) ** 2 + (y2 - 1.25) ** 2) / .30)


# ---------------------------------------------------------------- drawing

def draw(name: str, accent: str, ground: str, width: int = 1600, height: int = 900, seed: int | None = None,
         grain: float = .022, flip: bool = False) -> np.ndarray:
    """The picture as sRGB, 0 to 1. The seed comes from the accent unless given: one site, one picture."""
    if name not in LOOKS:
        raise ValueError(f"unknown gradient {name!r}. Known: {' '.join(LOOKS)}")
    seed = int(round(float(_hex_rgb(accent) @ [255 * 65536, 255 * 256, 255]))) if seed is None else seed
    ar = width / height
    x, y = np.meshgrid((np.arange(width) + .5) / height, (np.arange(height) + .5) / height)
    light = np.clip(LOOKS[name][0](x, y, ar, np.random.default_rng(seed)), 0, 1)
    if flip:
        light = light[:, ::-1]
    table = ramp(accent, ground)
    at = light * (len(table) - 1)
    i = np.minimum(at.astype(int), len(table) - 2)
    f = (at - i)[..., None]
    rgb = _srgb(table[i] * (1 - f) + table[i + 1] * f)
    noise = np.random.default_rng(seed + 1).normal(0, 1, (height, width))[..., None]
    return np.clip(rgb + noise * grain * (.45 + .9 * light[..., None]), 0, 1)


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
         grain: float = .022, flip: bool = False, max_kb: int = 90) -> dict:
    """Writes the file. WebP and JPEG quality falls until the file is under max_kb."""
    from PIL import Image

    rgb = draw(name, accent, ground, width, height, seed, grain, flip)
    img, path = Image.fromarray((rgb * 255 + .5).astype(np.uint8)), Path(out)
    path.parent.mkdir(parents=True, exist_ok=True)
    kind = {".webp": "WEBP", ".jpg": "JPEG", ".jpeg": "JPEG"}.get(path.suffix.lower())
    if kind:
        for quality in range(84, 24, -6):
            buf = io.BytesIO()
            img.save(buf, kind, quality=quality, **({"method": 6} if kind == "WEBP" else {"progressive": True}))
            if buf.tell() <= max_kb * 1024:
                break
        path.write_bytes(buf.getvalue())
    else:
        img.save(path)
    return {"file": str(path), "kb": round(path.stat().st_size / 1024), "size": [width, height], "calm": calm(rgb)}
