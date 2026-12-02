"""Bakes, per Void Gacha shader, a 512 px material ball (assets/void/balls/<slug>.webp) and a 1200 x 630 panel with the orb
large on the right, for heroes and social cards (assets/void/panels/<slug>.webp), through headless Chrome
(WebGL on SwiftShader) rendering tools/void-bake.html. Dev only; needs Chrome and network for three.js from jsDelivr.

    uv run --with websocket-client --with pillow python tools/bake_void.py
"""
import base64
import functools
import http.server
import io
import json
import os
import subprocess
import tempfile
import threading
import time
import urllib.request
from pathlib import Path

import websocket
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src/urbanodx_textures/assets/void/balls"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def main() -> None:
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    handler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    port = 9351
    prof = tempfile.mkdtemp()
    proc = subprocess.Popen([CHROME, "--headless=new", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                             "--no-first-run", f"--user-data-dir={prof}", f"--remote-debugging-port={port}", "about:blank"],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(50):
            try:
                page = next(t for t in json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json")) if t["type"] == "page")
                break
            except Exception:
                time.sleep(.2)
        ws = websocket.create_connection(page["webSocketDebuggerUrl"], timeout=120)
        n = [0]

        def call(method, **params):
            n[0] += 1
            ws.send(json.dumps({"id": n[0], "method": method, "params": params}))
            while True:
                msg = json.loads(ws.recv())
                if msg.get("id") == n[0]:
                    return msg.get("result", {})

        def js(expr):
            return call("Runtime.evaluate", expression=expr, returnByValue=True)["result"].get("value")

        call("Page.enable")
        call("Page.navigate", url=f"http://127.0.0.1:{srv.server_address[1]}/tools/void-bake.html")
        for _ in range(100):
            if js("window.ready === true"):
                break
            time.sleep(.2)
        else:
            raise SystemExit("bake page never got ready (three.js from jsDelivr?)")
        OUT.mkdir(parents=True, exist_ok=True)
        only = os.environ.get("ONLY", "").split(",") if os.environ.get("ONLY") else None
        for slug in js("window.shaders"):
            if only and slug not in only:
                continue
            for kind, fn, folder in (("ball", "bake", OUT), ("panel", "panel", OUT.parent / "panels")):
                folder.mkdir(parents=True, exist_ok=True)
                data = js(f"{fn}({json.dumps(slug)}, 2.2)")
                img = Image.open(io.BytesIO(base64.b64decode(data.split(",", 1)[1]))).convert("RGB")
                img.save(folder / f"{slug}.webp", quality=82, method=6)
                print(f"{folder.name}/{slug}.webp  {os.path.getsize(folder / f'{slug}.webp') // 1024} KB")
    finally:
        proc.terminate()
        srv.shutdown()


if __name__ == "__main__":
    main()
