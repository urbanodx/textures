"""Void Gacha's materials (urbanodx/void-gacha): 34 holographic shaders made for the game, as plain three.js for any
project. sync() copies the GLSL and the shader catalogue out of a void-gacha checkout and writes:

  assets/void/void.vert, void.frag      the shaders, word for word
  assets/void/shaders.json              name, rarity, GLSL mode, iridescence, glitch, transparency, glow, wireframe
  assets/void/void-material.js          voidMaterial(THREE, {shader, color, color2, ...}) -> THREE.ShaderMaterial

The game stays the source: run `textures void-sync ~/GitHub/urbanodx/void-gacha` after its shaders change. The
material balls in assets/void/balls/ are baked by tools/bake_void.py (headless Chrome, WebGL).
"""

from __future__ import annotations

import json
import re
from pathlib import Path

from . import ASSETS

VOID = ASSETS / "void"


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def _no_dashes(glsl: str) -> str:
    """House rule, no em or en dashes: the game's GLSL comments use them ("CHROME \u2014 mirror"); code never does."""
    return re.sub("[\u2013\u2014]", "-", re.sub(" [\u2013\u2014] ", ": ", glsl))


def _uniform_defaults(block: str) -> dict:
    out = {}
    for key, val in re.findall(r"(u\w+|opacity):\s*([^,\n]+),", block):
        val = val.strip()
        m = re.match(r"new THREE\.Color\('([^']+)'\)", val)
        out[key] = {"color": m.group(1)} if m else float(val)
    return out


def sync(repo: str) -> dict:
    root = Path(repo).expanduser()
    tsx = (root / "frontend/src/shaders/HolographicMaterial.tsx").read_text()
    cat = (root / "frontend/src/state/shaderCatalog.ts").read_text()
    seg = tsx[tsx.index("shaderMaterial("):tsx.index("extend(")]
    vert, frag = (_no_dashes(x) for x in re.findall(r"`([^`]*)`", seg))
    defaults = _uniform_defaults(seg[:seg.index("`")])
    shaders = []
    for m in re.finditer(r"'([^']+)':\s*\{([^}]*)\}", cat[cat.index("SHADER_CATALOG"):]):
        body = m.group(2)
        num = lambda k: float(re.search(rf"{k}:\s*([\d.]+)", body).group(1))
        shaders.append({"name": m.group(1), "slug": slug(m.group(1)),
                        "rarity": re.search(r"rarity:\s*'(\w+)'", body).group(1), "mode": int(num("mode")),
                        "iridescence": num("baseIridescence"), "glitch": num("baseGlitch"),
                        "transparency": num("transparency"), "glow": num("glow"),
                        "wireframe": "wireframe: true" in body})
    VOID.mkdir(parents=True, exist_ok=True)
    (VOID / "void.vert").write_text(vert.strip("\n") + "\n")
    (VOID / "void.frag").write_text(frag.strip("\n") + "\n")
    (VOID / "shaders.json").write_text(json.dumps(shaders, indent=1) + "\n")
    (VOID / "void-material.js").write_text(_js(vert, frag, defaults, shaders))
    return {"shaders": len(shaders), "vert": len(vert), "frag": len(frag)}


def _js(vert: str, frag: str, defaults: dict, shaders: list) -> str:
    uni = []
    for k, v in defaults.items():
        if k == "opacity":
            continue
        uni.append(f"    {k}: {{ value: new THREE.Color('{v['color']}') }}," if isinstance(v, dict)
                   else f"    {k}: {{ value: {v:g} }},")
    table = ",\n".join(f"  '{s['slug']}': {json.dumps({k: s[k] for k in ('name', 'rarity', 'mode', 'iridescence', 'glitch', 'transparency', 'glow', 'wireframe')})}"
                       for s in shaders)
    return f"""// Void Gacha's holographic material (urbanodx/void-gacha, HolographicMaterial.tsx) as plain three.js.
// Written by `textures void-sync`; do not edit by hand, change the game and sync again.
//
//   import * as THREE from 'three'
//   import {{ voidMaterial, VOID_SHADERS }} from '@urbanodx/textures/void'
//   const mat = voidMaterial(THREE, {{ shader: 'aurora', color: '#00e5ff', color2: '#ff0099' }})
//   mesh.material = mat;  // each frame: mat.uniforms.uTime.value = clock.getElapsedTime()

export const VOID_SHADERS = {{
{table}
}}

export const VOID_VERT = {json.dumps(vert)}

export const VOID_FRAG = {json.dumps(frag)}

/** A THREE.ShaderMaterial with the game's look. `shader` is a slug from VOID_SHADERS (or a GLSL mode number);
 *  colours as in the game: color (base) and color2; glow brightens both like the game does; any other option
 *  sets the uniform of the same name (uPatternScale, uFresnelPower, uBlendMode, ...). */
export function voidMaterial(THREE, opts = {{}}) {{
  const spec = typeof opts.shader === 'number'
    ? {{ mode: opts.shader, iridescence: 0.6, glitch: 0, transparency: 0, glow: 1, wireframe: false }}
    : VOID_SHADERS[opts.shader ?? 'holographic'] ?? VOID_SHADERS['holographic']
  const glowMul = 1 + Math.max(0, (opts.glow ?? spec.glow) - 1) * 0.4
  const uniforms = {{
{chr(10).join(uni)}
  }}
  uniforms.uMode.value = spec.mode
  uniforms.uIridescence.value = spec.iridescence
  uniforms.uGlitch.value = spec.glitch
  uniforms.uBaseColor.value = new THREE.Color(opts.color ?? '#00e5ff').multiplyScalar(glowMul)
  uniforms.uColor2.value = new THREE.Color(opts.color2 ?? '#ff0099').multiplyScalar(glowMul)
  uniforms.opacity = {{ value: 1 - spec.transparency }}
  for (const [k, v] of Object.entries(opts)) {{
    if (k in uniforms && !['uMode', 'uBaseColor', 'uColor2'].includes(k)) uniforms[k].value = v
  }}
  return new THREE.ShaderMaterial({{
    uniforms, vertexShader: VOID_VERT, fragmentShader: VOID_FRAG,
    wireframe: spec.wireframe, transparent: spec.transparency > 0.01,
  }})
}}
"""
