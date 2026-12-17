#!/usr/bin/env python3
"""The lobby thumbnail (400 x 300), composed from the game's own sprites.

    python3 art/mines/thumbnail.py        # writes public/thumbnails/mines.png
"""
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools" / "pixelart"))
import px  # noqa: E402

sheet = px.read_dir(Path(__file__).parent)
sprite = {f.name: px.render(f, sheet.palette) for f in sheet.frames}
SCALE = 5
W, H = 80, 60  # in sprite pixels

image = Image.new("RGBA", (W, H), sheet.palette["k"])
for y in range(0, H, 16):
    for x in range(0, W, 16):
        image.alpha_composite(sprite["cave"], (x, y))

BOARD = [
    "hgh",
    "gbh",
    "hhg",
]
for row, line in enumerate(BOARD):
    for col, what in enumerate(line):
        x, y = 4 + col * 17, 5 + row * 17
        image.alpha_composite(sprite["tile_hidden" if what == "h" else "tile_open"], (x, y))
        if what == "g":
            image.alpha_composite(sprite["gem_0"], (x, y + 1))
        if what == "b":
            image.alpha_composite(sprite["boom_2"], (x, y))
image.alpha_composite(sprite["miner_cheer_0"], (59, 38))
image.alpha_composite(sprite["coin_0"], (56, 14))
image.alpha_composite(sprite["coin_1"], (66, 4))

out = ROOT / "public" / "thumbnails" / "mines.png"
image.resize((W * SCALE, H * SCALE), Image.NEAREST).save(out)
print(out)
