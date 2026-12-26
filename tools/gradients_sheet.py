"""docs/gradients.jpg: every gradient in five colour pairs. uv run python tools/gradients_sheet.py"""
import numpy as np
from PIL import Image

from urbanodx_textures.gradients import LOOKS, draw

PAIRS = (("#0e7490", "#0b0c10"), ("#c2410c", "#161513"), ("#9f1239", "#101114"), ("#b45309", "#f8f5ee"), ("#15803d", "#f3f7f3"))
W, H, GAP = 256, 160, 8
sheet = Image.new("RGB", (10 * (W + GAP) - GAP, len(PAIRS) * (H + GAP) - GAP), "white")
for j, (accent, ground) in enumerate(PAIRS):
    for i, name in enumerate(LOOKS):
        img = Image.fromarray((draw(name, accent, ground, W * 4, H * 4) * 255).astype(np.uint8)).resize((W, H), Image.LANCZOS)
        sheet.paste(img, (i * (W + GAP), j * (H + GAP)))
sheet.save("docs/gradients.jpg", quality=86)
