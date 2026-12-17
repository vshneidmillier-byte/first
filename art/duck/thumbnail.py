#!/usr/bin/env python3
"""The lobby thumbnail (400 x 300): a piece of the sky with the duck on it.

    python3 art/duck/thumbnail.py        # writes public/thumbnails/duck.png
"""
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools" / "pixelart"))
import px  # noqa: E402

sheet = px.read_dir(Path(__file__).parent)
sprite = {f.name: px.render(f, sheet.palette) for f in sheet.frames}
SCALE, W, H = 4, 100, 75

sky = Image.open(ROOT / "public" / "sprites" / "duck-sky.png")
image = sky.crop((40, 300, 40 + W, 300 + H)).copy()
for name, at in [("cloud_0", (-14, 44)), ("cloud_2", (58, 6)), ("cloud_1", (52, 50))]:
    image.alpha_composite(sprite[name], at)
for name in ("duck_body", "scarf_0", "wing_0", "goggles"):
    image.alpha_composite(sprite[name], (36, 22))
image.alpha_composite(sprite["bread"], (74, 22))
image.alpha_composite(sprite["coin_0"], (10, 8))
image.alpha_composite(sprite["coin_1"], (22, 20))

out = ROOT / "public" / "thumbnails" / "duck.png"
image.resize((W * SCALE, H * SCALE), Image.NEAREST).save(out)
print(out)
