"""Makes the README's pictures and GIFs in docs/ from the library itself, through headless Chrome (WebGL on
SwiftShader for the materials). Dev only; needs Chrome and network for three.js from jsDelivr.

    uv run --with websocket-client --with pillow python tools/readme_media.py

docs/banner.jpg, textures.png, in-use.jpg, effects.jpg      stills from tools/readme.html, 1600 px wide
docs/motion.gif      three textures drifting one tile (tx-move), a seamless loop
docs/effects.gif     the sample picture through every effect
docs/void.gif        six Void Gacha materials turning, a seamless loop
docs/void-all.jpg    all 34 material balls
"""
import base64
import functools
import http.server
import io
import json
import tempfile
import threading
import time
import urllib.request
import subprocess
from pathlib import Path

import websocket
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
VOID_GIF = ("aurora", "cosmic-foam-drift", "solar-flare", "matrix-cascade", "chrome", "dimension-rift")


class Browser:
    def __init__(self, port=9352):
        class Quiet(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *a):
                pass
        handler = functools.partial(Quiet, directory=str(ROOT))
        self.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.proc = subprocess.Popen([CHROME, "--headless=new", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                                      "--hide-scrollbars", "--no-first-run", f"--user-data-dir={tempfile.mkdtemp()}",
                                      f"--remote-debugging-port={port}", "about:blank"],
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(50):
            try:
                page = next(t for t in json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json")) if t["type"] == "page")
                break
            except Exception:
                time.sleep(.2)
        self.ws = websocket.create_connection(page["webSocketDebuggerUrl"], timeout=120)
        self.n = 0
        self.call("Page.enable")

    def call(self, method, **params):
        self.n += 1
        self.ws.send(json.dumps({"id": self.n, "method": method, "params": params}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") == self.n:
                return msg.get("result", {})

    def js(self, expr):
        return self.call("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=True)["result"].get("value")

    def open(self, path, scale=2):
        self.call("Emulation.setDeviceMetricsOverride", width=1280, height=900, deviceScaleFactor=scale, mobile=False)
        self.call("Page.navigate", url=f"http://127.0.0.1:{self.srv.server_address[1]}/{path}")
        for _ in range(150):
            if self.js("window.ready === true && document.readyState === 'complete'"):
                break
            time.sleep(.2)
        time.sleep(.8)

    def shot(self, selector, scale=2) -> Image.Image:
        r = self.js(f"(()=>{{const b=document.querySelector('{selector}').getBoundingClientRect();"
                    f"return [b.x+scrollX,b.y+scrollY,b.width,b.height]}})()")
        data = self.call("Page.captureScreenshot", format="png", captureBeyondViewport=True,
                         clip={"x": r[0], "y": r[1], "width": r[2], "height": r[3], "scale": scale})["data"]
        return Image.open(io.BytesIO(base64.b64decode(data))).convert("RGB")

    def close(self):
        self.proc.terminate()
        self.srv.shutdown()


def save_gif(frames, out, ms, colors=128):
    pal = frames[0].quantize(colors=colors, method=Image.Quantize.MEDIANCUT)
    q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
    q[0].save(out, save_all=True, append_images=q[1:], duration=ms, loop=0, optimize=True, disposal=1)
    print(f"{out.name}  {out.stat().st_size // 1024} KB, {len(frames)} frames")


def main() -> None:
    DOCS.mkdir(exist_ok=True)
    b = Browser()
    try:
        b.open("tools/readme.html")
        for sel, name in (("#banner", "banner.jpg"), ("#sheet", "textures.png"), ("#inuse", "in-use.jpg"),
                          ("#effects", "effects.jpg")):
            img = b.shot(sel, scale=1)                     # the page renders at 2x, so this is 2400 px wide
            img = img.resize((1600, round(img.height * 1600 / img.width)), Image.LANCZOS)   # sharp on a retina README
            if name.endswith(".png"):                      # the sheet: thin lines, few colours
                img.quantize(colors=96, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(DOCS / name, optimize=True)
            else:
                img.save(DOCS / name, quality=86, optimize=True, progressive=True)
            print(f"{name}  {(DOCS / name).stat().st_size // 1024} KB")

        frames = []
        for k in range(48):
            b.js(f"motion({k / 48})")
            frames.append(b.shot("#motion", scale=1).resize((900, 189), Image.LANCZOS))
        save_gif(frames, DOCS / "motion.gif", 70, colors=32)

        frames = []
        for k in range(b.js("window.fxCount")):
            b.js(f"slide({k})")
            time.sleep(.5)
            frames.append(b.shot("#slides", scale=1).resize((600, 480), Image.LANCZOS))
        save_gif(frames, DOCS / "effects.gif", 1100, colors=200)

        b.open("tools/void-bake.html", scale=1)
        size, n = 170, 32
        frames = []
        for k in range(n):
            sheet = Image.new("RGB", (size * 3, size * 2), (5, 6, 10))
            for i, slug in enumerate(VOID_GIF):
                data = b.js(f"frame({json.dumps(slug)}, {k / n})")
                ball = Image.open(io.BytesIO(base64.b64decode(data.split(",", 1)[1]))).convert("RGB")
                sheet.paste(ball.resize((size, size), Image.LANCZOS), ((i % 3) * size, (i // 3) * size))
            frames.append(sheet)
        save_gif(frames, DOCS / "void.gif", 80, colors=160)
    finally:
        b.close()

    balls = sorted((ROOT / "src/urbanodx_textures/assets/void/balls").glob("*.webp"))
    shaders = {s["slug"]: s for s in json.loads((ROOT / "src/urbanodx_textures/assets/void/shaders.json").read_text())}
    cell, cols = 150, 9
    rows = (len(balls) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell, rows * (cell + 22)), (5, 6, 10))
    d = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.load_default(size=12)
    except TypeError:
        font = ImageFont.load_default()
    for i, p in enumerate(balls):
        x, y = (i % cols) * cell, (i // cols) * (cell + 22)
        sheet.paste(Image.open(p).convert("RGB").resize((cell, cell), Image.LANCZOS), (x, y))
        d.text((x + 6, y + cell + 3), shaders[p.stem]["name"], fill=(200, 210, 220), font=font)
    sheet.save(DOCS / "void-all.jpg", quality=86, optimize=True, progressive=True)
    print(f"void-all.jpg  {(DOCS / 'void-all.jpg').stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
