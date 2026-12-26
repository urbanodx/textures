"""textures: the command line for urbanodx/textures.

    textures list                                   every texture, its tile and default strength
    textures install --to static/tex contour grain  copy chosen textures and a CSS file with only their classes
    textures effect halftone in.jpg out.svg --cols 90
    textures effect contour "text:Homes" out.svg
    textures gradient list                          the ten lit gradients and where each is calm
    textures gradient silk out.webp --accent '#1d4ed8' --ground '#0b0c10'   also --size 1600x900 --flip --seed 7
    textures sample out.jpg                         the made-up source picture
    textures build [names]                          redraw the stock and textures.css (in a checkout)
    textures check                                  exit 1 if the stock is not what the code draws
    textures examples                               redraw examples/ (in a checkout)
    textures gallery                                rewrite gallery.html (in a checkout)
    textures void-sync ~/GitHub/urbanodx/void-gacha copy the game's shaders and catalogue again
"""

from __future__ import annotations

import argparse
import shutil
import sys
import tempfile
from pathlib import Path

from . import ASSETS, __version__


def _repo_root() -> Path:
    root = ASSETS.parent.parent.parent
    if not (root / "pyproject.toml").exists():
        sys.exit("this command needs a checkout of urbanodx/textures (it writes the repo's files)")
    return root


def _num(val: str):
    try:
        return int(val)
    except ValueError:
        try:
            return float(val)
        except ValueError:
            return val


def main(argv: list[str] | None = None) -> None:
    from .stock import CATALOGUE, CSS_ONLY, build, css

    ap = argparse.ArgumentParser(prog="textures", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--version", action="version", version=__version__)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list")
    p = sub.add_parser("install")
    p.add_argument("--to", required=True)
    p.add_argument("names", nargs="+")
    p = sub.add_parser("effect")
    p.add_argument("name")
    p.add_argument("src")
    p.add_argument("out")
    p = sub.add_parser("gradient")
    p.add_argument("name")
    p.add_argument("out", nargs="?")
    p.add_argument("--accent")
    p.add_argument("--ground")
    p.add_argument("--size", default="1600x900")
    p.add_argument("--seed", type=int)
    p.add_argument("--grain", type=float, default=1.0)
    p.add_argument("--max-kb", type=int, default=120)
    p.add_argument("--flip", action="store_true", help="mirror it: the calm side goes right")
    p = sub.add_parser("sample")
    p.add_argument("out")
    p = sub.add_parser("build")
    p.add_argument("names", nargs="*")
    sub.add_parser("check")
    sub.add_parser("examples")
    sub.add_parser("gallery")
    p = sub.add_parser("void-sync")
    p.add_argument("repo")
    args, rest = ap.parse_known_args(argv)

    if args.cmd == "list":
        for t in CATALOGUE.values():
            print(f"{t.name:15} {t.group:7} tile {t.w}x{t.h} {t.repeat:9} alpha {t.alpha:<5g} {t.use}")
        for n in CSS_ONLY:
            print(f"{n:15} css     no file")
    elif args.cmd == "install":
        known = set(CATALOGUE) | set(CSS_ONLY)
        bad = [n for n in args.names if n not in known]
        if bad:
            sys.exit(f"unknown texture: {' '.join(bad)}. Known: {' '.join(sorted(known))}")
        dest = Path(args.to)
        (dest / "stock").mkdir(parents=True, exist_ok=True)
        files = [n for n in args.names if n in CATALOGUE]
        for n in files:
            shutil.copy2(ASSETS / "stock" / f"{n}.svg", dest / "stock" / f"{n}.svg")
        (dest / "textures.css").write_text(css(args.names, root=dest))
        print(f"{dest}/textures.css and {len(files)} files in {dest}/stock/")
        print(f'<div class="tx tx-{args.names[0]}">...</div>   set --tx-ink and --tx-alpha in your CSS')
    elif args.cmd == "effect":
        from .effects import EFFECTS
        if args.name not in EFFECTS:
            sys.exit(f"unknown effect: {args.name}. Known: {' '.join(EFFECTS)}")
        kw = {flag.lstrip("-").replace("-", "_"): _num(v) for flag, v in zip(rest[::2], rest[1::2])}
        EFFECTS[args.name](args.src, args.out, **kw)
        print(args.out)
    elif args.cmd == "gradient":
        from .gradients import LOOKS, save
        if args.name == "list":
            for name, (_, use) in LOOKS.items():
                print(f"{name:8} {use}")
            return
        if not (args.out and args.accent and args.ground):
            sys.exit("textures gradient <name> <out.webp> --accent '#rrggbb' --ground '#rrggbb'")
        try:
            width, height = (int(v) for v in args.size.lower().split("x"))
            done = save(args.name, args.out, args.accent, args.ground, width, height, args.seed, args.grain, args.flip, args.max_kb)
        except ValueError as e:
            sys.exit(str(e))
        print(f"{done['file']}  {width}x{height}  {done['kb']} KB")
        for side, (ink, ratio) in done["calm"].items():
            print(f"  {side:6} text {ink} {ratio}:1" + ("" if ratio >= 4.5 else "  too low for text"))
    elif args.cmd == "sample":
        from .effects import sample
        sample(args.out)
    elif args.cmd == "build":
        _repo_root()
        for n, size in build(args.names or None):
            print(f"{n}.svg  {size / 1024:.1f} KB")
        print("textures.css")
    elif args.cmd == "check":
        with tempfile.TemporaryDirectory() as tmp:
            build(root=Path(tmp))
            stale = [p.name for p in sorted(Path(tmp).rglob("*.*"))
                     if p.read_bytes() != (ASSETS / p.relative_to(tmp)).read_bytes()
                     if (ASSETS / p.relative_to(tmp)).exists()] + \
                    [p.name for p in sorted(Path(tmp).rglob("*.*")) if not (ASSETS / p.relative_to(tmp)).exists()]
        if stale:
            sys.exit("stock differs from the code: " + " ".join(stale) + ". Run `textures build`.")
        print("stock matches the code")
    elif args.cmd == "examples":
        from .effects import examples
        from .gradients import examples as gradients
        ex = _repo_root() / "examples"
        for name, size in examples(ex) + gradients(ex):
            print(f"examples/{name}  {size // 1024} KB")
    elif args.cmd == "gallery":
        from .gallery import write
        print(write(_repo_root()))
    elif args.cmd == "void-sync":
        from .void import sync
        print(sync(args.repo))


if __name__ == "__main__":
    main()
