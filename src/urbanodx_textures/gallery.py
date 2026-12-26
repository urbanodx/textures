"""Writes gallery.html: every texture as it looks in use (light and dark) and at full strength, every effect on the
sample picture, every Void Gacha material and the sprites. Open it from a checkout:

    python3 -m http.server 8962 --bind 127.0.0.1   # then http://127.0.0.1:8962/gallery.html
"""

from __future__ import annotations

import gzip
import html
import json
from pathlib import Path

from . import ASSETS, __version__
from .gradients import GROUNDS, LOOKS, SHOWN
from .stock import CATALOGUE, CSS_ONLY

GROUPS = (("lines", "Lines"), ("dots", "Dots"), ("noise", "Grain"), ("pixels", "Pixels"))
A = "src/urbanodx_textures/assets"


def _kb(p: Path) -> str:
    raw = p.read_bytes()
    return f"{len(raw) / 1024:.1f} KB, {len(gzip.compress(raw)) / 1024:.1f} KB gzipped"


def _card(name: str, use: str, meta: str, fade: str = "") -> str:
    return (f'<article class="card"><div class="pair">'
            f'<div class="use light tx tx-{name}{fade}"><b>Holiday homes</b><span>as used, default strength</span></div>'
            f'<div class="use dark tx tx-{name}{fade}"><b>Holiday homes</b><span>same file, dark theme</span></div></div>'
            f'<div class="full tx tx-{name}"></div>'
            f'<div class="meta"><h3>{name}</h3><p>{html.escape(use)}</p><p class="mute">{meta}</p>'
            f'<code>class="tx tx-{name}"</code></div></article>')


def _gradient(name: str, accent: str) -> str:
    pics = "".join(f'<a href="examples/gradients/{name}-{t}.webp"><img src="examples/gradients/{name}-{t}.webp" width="1440" '
                   f'height="720" alt="{name} on a {t} ground" loading="lazy"></a>' for t in GROUNDS)
    return (f'<figure class="grad"><div>{pics}</div><figcaption><b>{name}</b> {html.escape(LOOKS[name][1])} '
            f'<span class="mute"><i style="background:{accent}"></i>{accent}</span></figcaption></figure>')


def gallery(root: Path) -> str:
    sections = []
    for key, title in GROUPS:
        cards = []
        for t in CATALOGUE.values():
            if t.group != key:
                continue
            fade = " tx-fade-r" if key == "lines" and t.repeat == "repeat" else ""
            meta = (f"Like: {html.escape(t.look)} · tile {t.w} x {t.h}, {t.repeat} · default alpha {t.alpha:g} · "
                    f"{_kb(ASSETS / 'stock' / f'{t.name}.svg')}")
            cards.append(_card(t.name, t.use, meta, fade))
        sections.append(f'<h2 id="{key}">{title}</h2><div class="grid">{"".join(cards)}</div>')
    css_only = "".join(_card(n, u, "CSS only, no file") for n, u in (
        ("holo", "An iridescent sheen over a card or badge"), ("bloom", "Two soft blurred lights behind a hero")))
    sections.append(f'<h2 id="colour">Colour only</h2><div class="grid">{css_only}</div>')

    ex = root / "examples"
    figs = []
    for p in sorted(ex.glob("*")):
        if p.suffix in (".png", ".jpg", ".svg", ".webp"):
            cap = "the source, drawn by <code>textures sample</code>" if p.stem == "source" else p.stem
            figs.append(f'<figure><img src="examples/{p.name}" alt="{p.stem}" loading="lazy">'
                        f'<figcaption>{cap} <span class="mute">{p.stat().st_size / 1024:.0f} KB</span></figcaption></figure>')

    shaders = json.loads((ASSETS / "void" / "shaders.json").read_text())
    balls = "".join(
        f'<figure class="ball"><a href="{A}/void/panels/{s["slug"]}.webp"><img src="{A}/void/balls/{s["slug"]}.webp" '
        f'alt="{html.escape(s["name"])}" loading="lazy"></a><figcaption>{html.escape(s["name"])} '
        f'<span class="mute">{s["rarity"]} · mode {s["mode"]}{" · wire" if s["wireframe"] else ""}</span>'
        f'<code>{s["slug"]}</code></figcaption></figure>' for s in shaders)
    sprites = "".join(f'<figure class="spr"><img src="{A}/sprites/kenney-particles/{p.name}" alt="{p.stem}" loading="lazy">'
                      f'<figcaption>{p.stem}</figcaption></figure>'
                      for p in sorted((ASSETS / "sprites" / "kenney-particles").glob("*.png")))
    n_tex = len(CATALOGUE)
    grads = "".join(_gradient(n, a) for n, a in SHOWN.items())
    jump = " ".join(f'<a href="#{i}">{t}</a>' for i, t in (("gradients", "Gradients"), *GROUPS, ("colour", "Colour only"),
                    ("effects", "Image effects"), ("void", "Void Gacha materials"), ("sprites", "Sprites")))
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>urbanodx/textures</title>
<link rel="stylesheet" href="{A}/textures.css">
<style>
:root{{--paper:#f6f4ef;--ink:#14202a;--mute:#66737e;--rule:#e1ddd3}}
*{{box-sizing:border-box}}
body{{margin:0;background:var(--paper);color:var(--ink);font:15px/1.5 system-ui,sans-serif}}
main{{max-width:1280px;margin:0 auto;padding:36px 20px 96px}}
h1{{font:600 clamp(28px,8.6vw,40px)/1.05 Georgia,serif;margin:0 0 6px}}
h2{{font:600 26px/1.2 Georgia,serif;margin:56px 0 14px;padding-top:18px;border-top:1px solid var(--ink)}}
.lede{{max-width:76ch;color:#3d4b57}}
.ver{{font:13px ui-monospace,Menlo,monospace;color:var(--mute)}}
pre{{background:#ebe7de;padding:14px 16px;border-radius:10px;overflow:auto;font:12.5px/1.55 ui-monospace,Menlo,monospace}}
code{{font:12.5px ui-monospace,Menlo,monospace;background:#ebe7de;padding:2px 6px;border-radius:5px}}
.grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(380px,1fr));gap:18px}}
.card{{border:1px solid var(--rule);border-radius:14px;overflow:hidden;background:#fff}}
.pair{{display:grid;grid-template-columns:1fr 1fr;height:170px}}
.use{{padding:16px;display:flex;flex-direction:column;justify-content:flex-end;gap:2px}}
.use b{{font:600 21px/1.1 Georgia,serif}}
.use span{{font-size:12px;opacity:.7}}
.use.light{{background:#f1f5f5;color:#14202a}}
.use.dark{{background:#0d1a24;color:#e7eef1}}
.full{{height:64px;background:#fff;color:#14202a;--tx-alpha:.9;border-top:1px solid var(--rule)}}
.full.tx-halftone-edge,.full.tx-dither-edge,.full.tx-dither-blue{{--tx-alpha:1}}
.meta{{padding:12px 16px 16px}}
.meta h3{{font:600 17px/1.2 system-ui,sans-serif;margin:0 0 4px}}
.meta p{{margin:0 0 6px}}
.mute{{color:var(--mute);font-size:13px}}
.fx{{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px}}
figure{{margin:0}}
.fx img{{width:100%;aspect-ratio:4/3;object-fit:contain;border-radius:10px;border:1px solid var(--rule);background:#fff;display:block}}
figcaption{{font-size:14px;margin-top:6px}}
.void{{background:#05060a;color:#e7eef1;border-radius:18px;padding:24px;margin-top:12px}}
.void .mute{{color:#8b97a3}}
.void code{{background:#141a22;color:#cfe7ff}}
.balls{{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px}}
.ball img{{width:100%;aspect-ratio:1;display:block;border-radius:12px}}
.ball figcaption{{font-size:13px;display:flex;flex-direction:column;gap:2px}}
.sprites{{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:12px}}
.spr img{{width:100%;aspect-ratio:1;object-fit:contain;background:#05060a;border-radius:10px;display:block}}
nav{{display:flex;flex-wrap:wrap;gap:4px 20px;margin:18px 0}}
a{{color:inherit;text-underline-offset:3px}}
a:focus-visible{{outline:2px solid var(--ink);outline-offset:3px}}
.grad{{margin:0 0 28px}}
.grad>div{{display:grid;grid-template-columns:1fr 1fr;gap:12px}}
.grad img{{width:100%;height:auto;display:block;border-radius:10px}}
.grad figcaption{{font-size:15px;margin-top:8px}}
.grad .mute{{white-space:nowrap;margin-left:8px}}
.grad i{{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:5px;vertical-align:-1px}}
@media (max-width:620px){{.grid{{grid-template-columns:1fr}}.grad>div{{grid-template-columns:1fr}}}}
</style></head><body><main>
<h1>urbanodx/textures</h1>
<p class="ver">v{__version__} · {len(SHOWN)} gradients, {n_tex} textures, 2 colour-only looks, 9 image effects, {len(shaders)} Void Gacha materials, Kenney sprites</p>
<p class="lede">Gradients, textures and image effects for UrbanoDX sites, all drawn from code. The code is on
<a href="https://github.com/urbanodx/textures">GitHub</a>. See also the <a href="living/">living letters</a>.</p>
<nav aria-label="Sections">{jump}</nav>
<h2 id="gradients">Gradients</h2>
<p class="lede">Ten looks, each drawn from two colours: a site's accent and its background. Click one to see it full size.</p>
{grads}
<pre>textures gradient silk band.webp --accent '#c2410c' --ground '#0b0c10'</pre>
<h2 id="textures">Textures</h2>
<p class="lede">Each one takes the site's own colour, and one file serves light and dark. Cards show it as used, then at full
strength below.</p>
<pre>uvx --from git+https://github.com/urbanodx/textures textures install --to static/tex contour grain
&lt;div class="hero tx tx-contour tx-fade-r"&gt;...&lt;/div&gt;
.hero{{--tx-ink:var(--rule-2);--tx-alpha:1}}   /* the site's CSS, per theme */</pre>
{"".join(sections)}
<h2 id="effects">Image effects</h2>
<p class="lede"><code>textures effect &lt;name&gt; in.jpg out.svg</code> turns any picture we own, or a line of text
(<code>text:Homes</code>), into one of these looks.</p>
<div class="fx">{"".join(figs)}</div>
<h2 id="void">Void Gacha materials</h2>
<p class="lede">The {len(shaders)} holographic shaders made for Void Gacha, as plain three.js:
<code>voidMaterial(THREE, {{shader: 'aurora'}})</code> from <code>void/void-material.js</code>. Each ball links to a
1200 x 630 hero frame of the same material.</p>
<div class="void"><div class="balls">{balls}</div></div>
<h2 id="sprites">Sprites</h2>
<p class="lede">Kenney Particle Pack (CC0), the particles Void Gacha uses.</p>
<div class="void"><div class="sprites">{sprites}</div></div>
</main></body></html>
"""


def write(root: Path) -> Path:
    out = root / "gallery.html"
    out.write_text(gallery(root))
    return out
