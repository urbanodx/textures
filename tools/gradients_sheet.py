"""docs/gradients.jpg: every gradient in three colour pairs. uv run python tools/gradients_sheet.py"""
import numpy as np
from PIL import Image

from urbanodx_textures.gradients import LOOKS, draw

PAIRS = (("#c2410c", "#0b0c10"), ("#0f766e", "#0b0c10"), ("#be123c", "#f8f5ee"))
W, H, GAP, COLS = 384, 216, 8, 5
rows = len(PAIRS) * 2
sheet = Image.new("RGB", (COLS * (W + GAP) - GAP, rows * (H + GAP) - GAP), "white")
for j, (accent, ground) in enumerate(PAIRS):
    for i, name in enumerate(LOOKS):
        img = Image.fromarray((draw(name, accent, ground, W * 2, H * 2) * 255).astype(np.uint8)).resize((W, H), Image.LANCZOS)
        sheet.paste(img, (i % COLS * (W + GAP), (j * 2 + i // COLS) * (H + GAP)))
sheet.save("docs/gradients.jpg", quality=88)
