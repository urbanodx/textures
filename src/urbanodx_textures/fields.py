"""Shared drawing parts for the texture kit: smooth noise fields that repeat without a seam, marching squares, line
smoothing and SVG writing. No site imports; numpy only."""

from __future__ import annotations

import math
import random

import numpy as np


def waves_field(nx: int, ny: int, seed: int, n: int = 8, kmax: int = 3, warp: float = .035) -> np.ndarray:
    """A smooth height field on a torus, shape (ny, nx): sums of waves with whole wave numbers, so the tile meets itself
    at every edge, bent by two more such sums (domain warp) so the hills stop looking like sine waves."""
    rnd = random.Random(seed)

    def waves(count: int, k: int):
        out = []
        for _ in range(count):
            m, q = rnd.randint(-k, k), rnd.randint(1, k)
            out.append((m, q, rnd.uniform(0, 2 * math.pi), rnd.uniform(.5, 1) / math.hypot(m, q)))
        return out

    base, wx, wy = waves(n, kmax), waves(4, 2), waves(4, 2)
    u, v = np.meshgrid(np.arange(nx) / nx, np.arange(ny) / ny)

    def s(ws, a, b):
        return sum(amp * np.sin(2 * np.pi * (m * a + q * b) + ph) for m, q, ph, amp in ws)

    return s(base, u + warp * s(wx, u, v), v + warp * s(wy, u, v))


def norm01(f: np.ndarray) -> np.ndarray:
    lo, hi = float(f.min()), float(f.max())
    return (f - lo) / ((hi - lo) or 1)


def sample(f: np.ndarray, x: float, y: float, w: float, h: float) -> float:
    """Bilinear read of a periodic field at pixel (x, y) of a w x h tile."""
    ny, nx = f.shape
    gx, gy = (x / w * nx) % nx, (y / h * ny) % ny
    i, j = int(gx), int(gy)
    tx, ty = gx - i, gy - j
    i2, j2 = (i + 1) % nx, (j + 1) % ny
    return float((f[j, i] * (1 - tx) + f[j, i2] * tx) * (1 - ty) + (f[j2, i] * (1 - tx) + f[j2, i2] * tx) * ty)


def march(grid, level: float, step: float, wrap_x: bool = True, wrap_y: bool = True):
    """Marching squares: one segment per crossing pair in each cell. With wrap on, the last row or column joins the
    first (a torus); without, the grid is read as it is."""
    g = grid.tolist() if hasattr(grid, "tolist") else grid
    ny, nx = len(g), len(g[0])
    segs = []
    for j in range(ny if wrap_y else ny - 1):
        j2 = (j + 1) % ny
        for i in range(nx if wrap_x else nx - 1):
            i2 = (i + 1) % nx
            a, b, c, d = g[j][i], g[j][i2], g[j2][i2], g[j2][i]
            x0, y0 = i * step, j * step
            pts = []
            for p, q, edge in ((a, b, 0), (b, c, 1), (d, c, 2), (a, d, 3)):
                if (p < level) != (q < level):
                    t = (level - p) / (q - p)
                    pts.append(((x0 + t * step, y0), (x0 + step, y0 + t * step),
                                (x0 + t * step, y0 + step), (x0, y0 + t * step))[edge])
            if len(pts) == 2:
                segs.append((pts[0], pts[1]))
            elif len(pts) == 4:                                # a saddle: pair by the cell centre's side
                if ((a + b + c + d) / 4 < level) == (a < level):
                    segs += [(pts[0], pts[1]), (pts[2], pts[3])]
                else:
                    segs += [(pts[0], pts[3]), (pts[1], pts[2])]
    return segs


def chain(segs):
    """Joins segments that share an end into polylines."""
    key = lambda p: (round(p[0], 2), round(p[1], 2))
    ends: dict = {}
    for n, (p, q) in enumerate(segs):
        ends.setdefault(key(p), []).append(n)
        ends.setdefault(key(q), []).append(n)
    used = [False] * len(segs)
    lines = []
    for n in range(len(segs)):
        if used[n]:
            continue
        used[n] = True
        line = [segs[n][0], segs[n][1]]
        for forward in (True, False):
            while True:
                tip = line[-1] if forward else line[0]
                nxt = next((m for m in ends.get(key(tip), ()) if not used[m]), None)
                if nxt is None:
                    break
                used[nxt] = True
                p, q = segs[nxt]
                other = q if key(p) == key(tip) else p
                if forward:
                    line.append(other)
                else:
                    line.insert(0, other)
        lines.append(line)
    return lines


def smooth(line, passes: int = 3):
    """Chaikin corner cutting, keeping the two ends."""
    for _ in range(passes):
        if len(line) < 3:
            return line
        out = [line[0]]
        for p, q in zip(line, line[1:]):
            out += [(.75 * p[0] + .25 * q[0], .75 * p[1] + .25 * q[1]), (.25 * p[0] + .75 * q[0], .25 * p[1] + .75 * q[1])]
        out.append(line[-1])
        line = out
    return line


def thin(line, tol: float = .5):
    """Ramer-Douglas-Peucker: the fewest points that stay within tol px of the line. (A greedy pass that only checks
    each point against its neighbours drifts and turns curves into long straight shards.)"""
    if len(line) < 3:
        return line
    keep = [False] * len(line)
    keep[0] = keep[-1] = True
    stack = [(0, len(line) - 1)]
    while stack:
        lo, hi = stack.pop()
        a, b = line[lo], line[hi]
        dx, dy = b[0] - a[0], b[1] - a[1]
        nrm = math.hypot(dx, dy)
        far, at = 0.0, -1
        for k in range(lo + 1, hi):
            p = line[k]
            dist = (abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / nrm if nrm
                    else math.hypot(p[0] - a[0], p[1] - a[1]))
            if dist > far:
                far, at = dist, k
        if far > tol:
            keep[at] = True
            stack += [(lo, at), (at, hi)]
    return [p for p, k in zip(line, keep) if k]


def path_d(lines, digits: int = 0) -> str:
    """SVG path data for polylines, coordinates rounded to `digits`."""
    out = []
    for line in lines:
        if len(line) < 2:
            continue
        pts = [f"{p[0]:.{digits}f} {p[1]:.{digits}f}" for p in line]
        out.append("M" + pts[0] + "L" + " ".join(pts[1:]))
    return "".join(out)


def contour_lines(grid, levels, step: float, wrap_x: bool = True, wrap_y: bool = True, passes: int = 3):
    """[(level, [polyline, ...]), ...] for each level, smoothed and thinned."""
    return [(lv, [thin(smooth(ln, passes)) for ln in chain(march(grid, lv, step, wrap_x, wrap_y))]) for lv in levels]


def svg(w: int, h: int, body: str, extra: str = "") -> str:
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"{extra}>'
            f"{body}</svg>\n")


def runs_svg(mask: np.ndarray, px: int) -> str:
    """Rects for the on cells of a boolean grid, one rect per horizontal run, `px` pixels a cell."""
    rects = []
    for j, row in enumerate(mask):
        i, n = 0, len(row)
        while i < n:
            if row[i]:
                k = i
                while k < n and row[k]:
                    k += 1
                rects.append(f'<rect x="{i * px}" y="{j * px}" width="{(k - i) * px}" height="{px}"/>')
                i = k
            else:
                i += 1
    return "".join(rects)


_BLUE: dict = {}


def blue_noise(n: int = 64, sigma: float = 1.5, seed: int = 3) -> np.ndarray:
    """A blue-noise threshold map, values in (0, 1), shape (n, n), repeating without a seam: Ulichney's
    void-and-cluster. Thresholding a tone against it scatters dots evenly, with no grid and no clumps."""
    key = (n, sigma, seed)
    if key in _BLUE:
        return _BLUE[key]
    d = np.minimum(np.arange(n), n - np.arange(n))
    kern = np.exp(-(d[:, None] ** 2 + d[None, :] ** 2) / (2 * sigma ** 2))
    fk = np.fft.fft2(kern)

    def energy(p):
        return np.real(np.fft.ifft2(np.fft.fft2(p) * fk))

    def shifted(y, x):
        return np.roll(np.roll(kern, y, 0), x, 1)

    rng = np.random.default_rng(seed)
    proto = np.zeros((n, n))
    proto.flat[rng.choice(n * n, n * n // 10, replace=False)] = 1
    e = energy(proto)
    for _ in range(n * n):                                  # settle: move the tightest cluster into the largest void
        c = np.unravel_index(np.argmax(np.where(proto == 1, e, -np.inf)), e.shape)
        proto[c] = 0
        e -= shifted(*c)
        v = np.unravel_index(np.argmin(np.where(proto == 0, e, np.inf)), e.shape)
        if v == c:
            proto[c] = 1
            e += shifted(*c)
            break
        proto[v] = 1
        e += shifted(*v)
    rank = np.zeros((n, n))
    ones = int(proto.sum())
    p, e2 = proto.copy(), e.copy()
    for r in range(ones - 1, -1, -1):                       # ranks below the prototype: take clusters away
        c = np.unravel_index(np.argmax(np.where(p == 1, e2, -np.inf)), e2.shape)
        p[c] = 0
        e2 -= shifted(*c)
        rank[c] = r
    p, e2 = proto.copy(), e.copy()
    for r in range(ones, n * n):                            # ranks above: fill the largest void
        v = np.unravel_index(np.argmin(np.where(p == 0, e2, np.inf)), e2.shape)
        p[v] = 1
        e2 += shifted(*v)
        rank[v] = r
    _BLUE[key] = (rank + .5) / (n * n)
    return _BLUE[key]
