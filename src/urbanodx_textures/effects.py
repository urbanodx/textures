"""Turns a picture into a print or screen look: our own version of the image effect editors on texture sites. Runs on
any picture we have the rights to, or on a line of text ("text:Dubai") drawn here.

    textures effect halftone in.jpg out.svg --cols 90
    textures effect dither in.jpg out.png --method blue --scale 3
    textures effect contour "text:Homes" out.svg --levels 18
    textures effect duotone in.jpg out.webp --inks '#0b2a3a,#f4d9a8'

Common options: --ink '#14202a' --paper '#f4efe4' --width 1200 (the working width). Each effect's own options are its
keyword arguments below. SVG out stays sharp at any size; PNG, JPG or WebP for photos and screens.
"""

from __future__ import annotations

import argparse
import html
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from .fields import blue_noise, contour_lines, path_d, waves_field

INK, PAPER = "#14202a", "#f4efe4"


def rgb(hexstr: str) -> np.ndarray:
    h = hexstr.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=float) / 255


def text_image(text: str, width: int = 1600, font: str | None = None) -> Image.Image:
    """Black text on white, as large as fits: a source for any effect ("text:Dubai")."""
    h = round(width * .42)
    img = Image.new("RGB", (width, h), "white")
    d = ImageDraw.Draw(img)
    size = h
    while size > 10:
        try:
            f = ImageFont.truetype(font, size) if font else ImageFont.load_default(size=size)
        except (OSError, TypeError):
            f = ImageFont.load_default()
        box = d.textbbox((0, 0), text, font=f)
        if box[2] - box[0] <= width * .86 and box[3] - box[1] <= h * .7:
            break
        size = int(size * .92)
    x = (width - (box[2] - box[0])) / 2 - box[0]
    y = (h - (box[3] - box[1])) / 2 - box[1]
    d.text((x, y), text, font=f, fill="black")
    return img


def load(path: str, width: int) -> Image.Image:
    if path.startswith("text:"):
        return text_image(path[5:], width)
    im = Image.open(path).convert("RGB")
    if im.width != width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    return im


def lum(im: Image.Image) -> np.ndarray:
    a = np.asarray(im, dtype=float) / 255
    return a[..., 0] * .2126 + a[..., 1] * .7152 + a[..., 2] * .0722


def autolevel(L: np.ndarray, lo: float = 1, hi: float = 99) -> np.ndarray:
    """Stretches tones so the darkest and lightest percent reach 0 and 1."""
    a, b = np.percentile(L, [lo, hi])
    return np.clip((L - a) / ((b - a) or 1), 0, 1)


def save(out: str, im: Image.Image) -> None:
    if out.lower().endswith((".jpg", ".jpeg")):
        im.convert("RGB").save(out, quality=84, optimize=True, progressive=True)
    elif out.lower().endswith(".webp"):
        im.save(out, quality=82, method=6)
    else:
        im.save(out, optimize=True)


def svg_doc(w: int, h: int, paper: str | None, body: str) -> str:
    bg = f'<rect width="{w}" height="{h}" fill="{paper}"/>' if paper else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{bg}{body}</svg>\n'


# ---------------------------------------------------------------- the looks

def halftone(src, out, width=1200, cols=90, angle=45.0, shape="circle", ink=INK, paper=PAPER):
    """A print screen: dots on a turned grid, as big as the picture is dark there (area follows tone)."""
    im = load(src, width)
    w, h = im.size
    cell = w / cols
    soft = lum(im.filter(ImageFilter.BoxBlur(max(1, int(cell / 2)))))
    a = math.radians(angle)
    ca, sa = math.cos(a), math.sin(a)
    reach = int(math.hypot(w, h) / cell / 2) + 2
    marks = []
    for v in range(-reach, reach + 1):
        for u in range(-reach, reach + 1):
            x = w / 2 + (u * ca - v * sa) * cell
            y = h / 2 + (u * sa + v * ca) * cell
            if not (0 <= x < w and 0 <= y < h):
                continue
            dark = 1 - soft[int(y), int(x)]
            r = min(cell * .5 * math.sqrt(dark) * 1.3, cell * .72)
            if r < .3:
                continue
            if shape == "square":
                marks.append(f'<rect x="{x - r:.1f}" y="{y - r:.1f}" width="{2 * r:.1f}" height="{2 * r:.1f}"/>')
            else:
                marks.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.2f}"/>')
    doc = svg_doc(w, h, paper, f'<g fill="{ink}">{"".join(marks)}</g>')
    if out.endswith(".svg"):
        Path(out).write_text(doc)
    else:
        _raster_marks(out, w, h, marks, ink, paper)


def _raster_marks(out, w, h, marks, ink, paper, k=2):
    img = Image.new("RGB", (w * k, h * k), tuple(int(c * 255) for c in rgb(paper)))
    d = ImageDraw.Draw(img)
    fill = tuple(int(c * 255) for c in rgb(ink))
    for m in marks:
        nums = [float(t.split('"')[1]) for t in m.split()[1:]]
        if m.startswith("<circle"):
            x, y, r = nums
            d.ellipse([(x - r) * k, (y - r) * k, (x + r) * k, (y + r) * k], fill=fill)
        else:
            x, y, s, _ = nums
            d.rectangle([x * k, y * k, (x + s) * k, (y + s) * k], fill=fill)
    save(out, img.resize((w, h), Image.LANCZOS))


def _bayer(n: int) -> np.ndarray:
    """The n x n ordered dither matrix, values 0 .. n*n-1 (2, 4, 8, 16)."""
    m = np.array([[0, 2], [3, 1]])
    while m.shape[0] < n:
        m = np.block([[4 * m, 4 * m + 2], [4 * m + 3, 4 * m + 1]])
    return m


def dither(src, out, width=1200, method="floyd", scale=3, gamma=1.0, ink=INK, paper=PAPER):
    """One ink, one paper: bayer2, bayer4, bayer8 (ordered, a crosshatch of pixels), floyd or atkinson (error
    diffusion, soft and grainy), blue (blue noise: even grain, no pattern, no worms) or noise (random threshold).
    `scale` is the size of one dither pixel."""
    im = load(src, width)
    w, h = im.size
    small = im.resize((max(1, w // scale), max(1, h // scale)), Image.LANCZOS)
    L = lum(small) ** gamma
    if method.startswith("bayer"):
        n = int(method[5:])
        m = (_bayer(n) + .5) / n ** 2
        t = np.tile(m, (L.shape[0] // n + 1, L.shape[1] // n + 1))[:L.shape[0], :L.shape[1]]
        on = L < t
    elif method == "noise":
        on = L < np.random.default_rng(5).random(L.shape)
    elif method == "blue":
        b = blue_noise(64)
        on = L < np.tile(b, (L.shape[0] // 64 + 1, L.shape[1] // 64 + 1))[:L.shape[0], :L.shape[1]]
    else:
        on = _diffuse(L, method)
    ink_c, paper_c = rgb(ink), rgb(paper)
    arr = np.where(on[..., None], ink_c, paper_c)
    img = Image.fromarray((arr * 255).astype(np.uint8)).resize((L.shape[1] * scale, L.shape[0] * scale), Image.NEAREST)
    save(out, img)


def _diffuse(L: np.ndarray, method: str) -> np.ndarray:
    a = L.copy()
    h, w = a.shape
    on = np.zeros_like(a, dtype=bool)
    if method == "atkinson":
        taps = ((0, 1, 1 / 8), (0, 2, 1 / 8), (1, -1, 1 / 8), (1, 0, 1 / 8), (1, 1, 1 / 8), (2, 0, 1 / 8))
    else:
        taps = ((0, 1, 7 / 16), (1, -1, 3 / 16), (1, 0, 5 / 16), (1, 1, 1 / 16))
    for y in range(h):
        row = a[y]
        for x in range(w):
            old = row[x]
            new = 0.0 if old < .5 else 1.0
            on[y, x] = new == 0.0
            err = old - new
            for dy, dx, k in taps:
                yy, xx = y + dy, x + dx
                if 0 <= xx < w and yy < h:
                    a[yy, xx] += err * k
    return on


def ascii_art(src, out, width=1200, cols=110, ramp=" .:-=+*#%@", ink=INK, paper=PAPER):
    """Characters chosen by tone, dense where the picture is dark. Writes .txt, .svg or .png by the out name."""
    im = load(src, width)
    w, h = im.size
    rows = max(1, round(cols * h / w * .6))            # a monospace cell is about 0.6 em wide and 1 em high
    L = autolevel(lum(im.resize((cols, rows), Image.BOX)))
    lines = ["".join(ramp[min(len(ramp) - 1, int((1 - v) * len(ramp)))] for v in row) for row in L]
    if out.endswith(".txt"):
        Path(out).write_text("\n".join(lines) + "\n")
        return
    lh = h / rows
    if out.endswith(".svg"):
        rows_svg = "".join(f'<text x="0" y="{(j + .8) * lh:.1f}" textLength="{w}" lengthAdjust="spacing">'
                           f'{html.escape(s)}</text>' for j, s in enumerate(lines))
        body = (f'<g fill="{ink}" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="{lh:.1f}" '
                f'xml:space="preserve">{rows_svg}</g>')
        Path(out).write_text(svg_doc(w, h, paper, body))
        return
    img = Image.new("RGB", (w, h), tuple(int(c * 255) for c in rgb(paper)))
    d = ImageDraw.Draw(img)
    try:
        font = ImageFont.load_default(size=max(6, int(lh)))
    except TypeError:                                    # an old Pillow without sized default fonts
        font = ImageFont.load_default()
    cw = w / cols
    fill = tuple(int(c * 255) for c in rgb(ink))
    for j, s in enumerate(lines):
        for i, ch in enumerate(s):
            if ch != " ":
                d.text((i * cw, j * lh), ch, font=font, fill=fill)
    save(out, img)


def contour(src, out, width=1200, levels=14, blur=4.0, step=3, ink=INK, paper=PAPER):
    """Lines of equal brightness, like a map of the picture's light. Writes SVG."""
    im = load(src, width)
    w, h = im.size
    small = im.filter(ImageFilter.GaussianBlur(blur)).resize((w // step + 1, h // step + 1), Image.BOX)
    g = lum(small)
    lv = [k / levels for k in range(1, levels)]
    thin, thick = [], []
    for k, (_, lines) in enumerate(contour_lines(g, lv, step, wrap_x=False, wrap_y=False, passes=2), start=1):
        (thick if k % 4 == 0 else thin).append(path_d(lines, 1))
    body = (f'<g fill="none" stroke="{ink}" stroke-linecap="round" stroke-linejoin="round">'
            f'<path stroke-width="1" d="{"".join(thin)}"/><path stroke-width="1.8" d="{"".join(thick)}"/></g>')
    Path(out).write_text(svg_doc(w, h, paper, body))


def riso(src, out, width=1200, inks="#0078bf,#ff48b0", paper="#f2ead8", offset=(4, -3), grain=1.2):
    """Two-ink risograph print: the first ink carries shadows and mid tones, the second the warm colours, each as a
    clumpy stochastic screen, printed a few pixels out of register on warm paper."""
    im = load(src, width)
    w, h = im.size
    L = lum(im)
    rng = np.random.default_rng(9)

    def screen(tone):
        n = Image.fromarray((rng.random((h, w)) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(grain))
        n = np.asarray(n, dtype=float) / 255
        n = (n - n.mean()) / (n.std() or 1) * .16 + .5
        return tone > n

    arr = np.asarray(im, dtype=float) / 255
    warm = np.clip((arr[..., 0] - arr[..., 2]) * 2.4, 0, 1)
    a = screen(np.clip((1 - L) * 1.15 - .08, 0, 1))
    b = screen(np.clip(warm * .6 + .25 * (1 - L) - .08, 0, 1))
    dy, dx = offset
    b = np.pad(b, ((max(dy, 0), max(-dy, 0)), (max(dx, 0), max(-dx, 0))))[max(-dy, 0):max(-dy, 0) + h,
                                                                          max(-dx, 0):max(-dx, 0) + w]
    c1, c2 = (rgb(x) for x in inks.split(","))
    out_a = np.ones((h, w, 3)) * rgb(paper)
    out_a *= 1 - a[..., None] * (1 - c1) * .92
    out_a *= 1 - b[..., None] * (1 - c2) * .88
    save(out, Image.fromarray((np.clip(out_a, 0, 1) * 255).astype(np.uint8)))


def crt(src, out, width=1200, cols=300, glow=.55):
    """An old screen: each pixel as red, green and blue stripes, a dark line every third row and a soft glow."""
    im = load(src, width)
    rows = round(cols * im.height / im.width)
    a = np.asarray(im.resize((cols, rows), Image.BOX), dtype=float) / 255
    k = 3
    big = np.zeros((rows * k, cols * k, 3))
    tall = np.repeat(a, k, axis=0)
    for ch in range(3):
        stripe = np.full(3, .28)
        stripe[ch] = 1.0
        big[:, ch::k, :] = tall * stripe
    big[k - 1::k] *= .4
    big = np.clip(big * 1.45, 0, 1)
    img = Image.fromarray((big * 255).astype(np.uint8))
    bloom = img.filter(ImageFilter.GaussianBlur(6))
    out_a = 1 - (1 - np.asarray(img, dtype=float) / 255) * (1 - np.asarray(bloom, dtype=float) / 255 * glow)
    yy, xx = np.mgrid[0:big.shape[0], 0:big.shape[1]]
    vig = 1 - .35 * (((xx / big.shape[1] - .5) * 1.6) ** 2 + ((yy / big.shape[0] - .5) * 1.6) ** 2)
    out_a = np.clip(out_a * vig[..., None], 0, 1)
    save(out, Image.fromarray((out_a * 255).astype(np.uint8)))


def mosaic(src, out, width=1200, cell=16, gap=2, paper="#101418"):
    """Pixel poster: one flat colour square per cell, with a thin gap of paper between."""
    im = load(src, width)
    w, h = im.size
    cols, rows = w // cell, h // cell
    a = np.asarray(im.resize((cols, rows), Image.BOX))
    img = Image.new("RGB", (cols * cell, rows * cell), tuple(int(c * 255) for c in rgb(paper)))
    d = ImageDraw.Draw(img)
    for j in range(rows):
        for i in range(cols):
            d.rectangle([i * cell + gap / 2, j * cell + gap / 2, (i + 1) * cell - gap / 2 - 1, (j + 1) * cell - gap / 2 - 1],
                        fill=tuple(int(v) for v in a[j, i]))
    save(out, img)


def stipple(src, out, width=1200, dots=9000, ink=INK, paper=PAPER):
    """Dots scattered where the picture is dark, like pen stippling. Writes SVG (or PNG)."""
    im = load(src, width)
    w, h = im.size
    L = autolevel(lum(im.filter(ImageFilter.GaussianBlur(1.5))))
    rng = np.random.default_rng(3)
    marks = []
    tries = 0
    while len(marks) < dots and tries < dots * 40:
        tries += 1
        x, y = rng.uniform(0, w), rng.uniform(0, h)
        dark = 1 - L[int(y), int(x)]
        if rng.random() < dark ** 1.4:
            marks.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{.9 + 1.1 * dark:.2f}"/>')
    if out.endswith(".svg"):
        Path(out).write_text(svg_doc(w, h, paper, f'<g fill="{ink}">{"".join(marks)}</g>'))
    else:
        _raster_marks(out, w, h, marks, ink, paper)


def duotone(src, out, width=1200, inks="#0b2a3a,#f4d9a8", contrast=1.1, grain=0.0):
    """A gradient map: the shadows take the first ink, the lights the second, everything between a blend. One house
    colour treatment for any set of pictures. --grain .04 adds fine print grain."""
    im = load(src, width)
    L = np.clip((lum(im) - .5) * contrast + .5, 0, 1)
    if grain:
        L = np.clip(L + np.random.default_rng(2).normal(0, grain, L.shape), 0, 1)
    a, b = (rgb(x) for x in inks.split(","))
    arr = a + (b - a) * L[..., None]
    save(out, Image.fromarray((arr * 255).astype(np.uint8)))


# ---------------------------------------------------------------- the made-up source and the examples

def sample(out, width=1200):
    """Draws a source picture of our own for the examples: a low sun over layered hills and a small house, with smooth
    tones from light to dark so every look shows its whole range."""
    w, h = width, round(width * .75)
    k = 2
    W, H = w * k, h * k
    yy, xx = np.mgrid[0:H, 0:W] / np.array([H, W])[:, None, None]
    sky = np.stack([.98 - .25 * yy, .86 - .30 * yy, .70 - .28 * yy], -1)
    sx, sy = .66, .36
    d = np.hypot((xx - sx) * 1.33, yy - sy)
    sky = sky + np.clip(.22 - d, 0, None)[..., None] * np.array([3.2, 2.6, 1.6]) + (d < .07)[..., None] * .35
    img = np.clip(sky, 0, 1)
    f = waves_field(64, 4, 5, n=6, kmax=3)[0]
    layers = ((.58, .07, (.55, .58, .52)), (.68, .06, (.36, .42, .38)), (.80, .05, (.20, .26, .25)))
    for n, (base, amp, col) in enumerate(layers):
        ridge = base + amp * np.interp(xx[0] * 64 + n * 11, np.arange(64 * 2), np.tile(f, 2))
        below = yy > ridge[None, :]
        shade = np.clip(1 - (yy - ridge[None, :]) * 1.6, .35, 1)[..., None]
        img = np.where(below[..., None], np.array(col) * shade + .05 * (xx[..., None] - .5), img)
    pic = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))
    dr = ImageDraw.Draw(pic)
    hx, hy, s = .24 * W, .70 * H, .11 * W
    dr.polygon([(hx, hy), (hx + s, hy), (hx + s, hy - .62 * s), (hx, hy - .62 * s)], fill=(214, 196, 168))
    dr.polygon([(hx + s, hy), (hx + 1.45 * s, hy - .05 * s), (hx + 1.45 * s, hy - .62 * s), (hx + s, hy - .62 * s)],
               fill=(140, 120, 98))
    dr.polygon([(hx - .08 * s, hy - .6 * s), (hx + .5 * s, hy - 1.15 * s), (hx + 1.08 * s, hy - .6 * s)], fill=(92, 52, 40))
    dr.polygon([(hx + 1.08 * s, hy - .6 * s), (hx + .5 * s, hy - 1.15 * s), (hx + 1.2 * s, hy - 1.15 * s),
                (hx + 1.52 * s, hy - .64 * s)], fill=(62, 36, 30))
    dr.rectangle([hx + .38 * s, hy - .34 * s, hx + .6 * s, hy], fill=(58, 44, 36))
    dr.rectangle([hx + .12 * s, hy - .5 * s, hx + .28 * s, hy - .34 * s], fill=(250, 214, 140))
    dr.rectangle([hx + .7 * s, hy - .5 * s, hx + .86 * s, hy - .34 * s], fill=(250, 214, 140))
    save(out, pic.resize((w, h), Image.LANCZOS))


EFFECTS = {"halftone": halftone, "dither": dither, "ascii": ascii_art, "contour": contour, "riso": riso,
           "crt": crt, "mosaic": mosaic, "stipple": stipple, "duotone": duotone}

EXAMPLES = (("halftone", "halftone.svg", {"cols": 70}),
            ("dither", "dither-bayer.png", {"method": "bayer4", "scale": 3}),
            ("dither", "dither-atkinson.png", {"method": "atkinson", "scale": 2}),
            ("ascii", "ascii.svg", {"cols": 120}),
            ("contour", "contour.svg", {"levels": 24, "blur": 3.0}),
            ("riso", "riso.jpg", {}),
            ("crt", "crt.jpg", {"cols": 260}),
            ("mosaic", "mosaic.png", {"cell": 20}),
            ("stipple", "stipple.svg", {"dots": 6500}),
            ("dither", "dither-blue.png", {"method": "blue", "scale": 2}),
            ("duotone", "duotone.webp", {}),
            ("contour", "text-contour.svg", {"src": "text:Homes", "levels": 14, "blur": 9.0}),
            ("halftone", "text-halftone.svg", {"src": "text:Homes", "cols": 110}))


def examples(ex: Path) -> list[tuple[str, int]]:
    """Draws the sample source into ex/ and runs every example on it (or on its own text source)."""
    ex.mkdir(parents=True, exist_ok=True)
    src = ex / "source.jpg"
    sample(str(src), 1200)
    done = []
    for name, fname, kw in EXAMPLES:
        kw = dict(kw)
        source = kw.pop("src", str(src))
        EFFECTS[name](source, str(ex / fname), width=900, **kw)
        done.append((fname, (ex / fname).stat().st_size))
    return done
