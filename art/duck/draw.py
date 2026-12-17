#!/usr/bin/env python3
"""Writes the .px files and the scenery PNGs of the duck game.

    python3 art/duck/draw.py && python3 tools/pixelart/px.py build art/duck public/sprites/duck

Why a script and not hand-typed grids: this game has ~45 frames up to 48 px
wide. Small sprites are given as (column, letters) runs per row, which is
quicker to get right than counting dots; round things (clouds, a helmet, a
parachute, a saucer) and the scenery are computed. The .px files it writes
are still the source px.py reads, and can be touched up by hand: but then
move that sprite out of this script, or the next run overwrites it.
"""
from __future__ import annotations

import math
import random
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "tools" / "pixelart"))
import px  # noqa: E402

PALETTE = px.read_palette(HERE / "palette.txt")


# ---- helpers -----------------------------------------------------------------

def grid(w: int, h: int, rows: dict[int, list[tuple[int, str]]]) -> list[str]:
    """rows: {row: [(column, letters), …]} -> full grid."""
    out = [["."] * w for _ in range(h)]
    for y, runs in rows.items():
        for x, text in runs:
            for i, ch in enumerate(text):
                out[y][x + i] = ch
    return ["".join(r) for r in out]


def blank(w: int, h: int) -> list[list[str]]:
    return [["."] * w for _ in range(h)]


def done(cells: list[list[str]]) -> list[str]:
    return ["".join(r) for r in cells]


class File:
    def __init__(self, name: str, w: int, h: int, outline: str | None, note: str):
        self.name, self.w, self.h = name, w, h
        self.lines = [f"// {note}", "// Written by art/duck/draw.py.", f"size {w} {h}"]
        if outline:
            self.lines.append(f"outline {outline}")

    def frame(self, name: str, ms: int, rows: list[str]) -> None:
        assert len(rows) == self.h and all(len(r) == self.w for r in rows), name
        self.lines += ["", f"frame {name} {ms}", *rows]

    def derived(self, name: str, ms: int, rule: str) -> None:
        self.lines += ["", f"frame {name} {ms} = {rule}"]

    def save(self) -> None:
        (HERE / f"{self.name}.px").write_text("\n".join(self.lines) + "\n")


# ---- the duck: a body, and everything else as layers on the same 24 x 24 ------

duck = File("duck", 24, 24, "k", "The duck's body and wings. Wings are separate frames laid over the body.")
BODY = {
    3: [(14, "wwww")],
    4: [(13, "wwwwww")],
    5: [(13, "wwwkww")],
    6: [(13, "wwwwww"), (19, "ooo")],
    7: [(13, "wwwwww"), (19, "yyyy")],
    8: [(13, "wwwwwa"), (19, "oo")],
    9: [(14, "wwwwa")],
    10: [(2, "w"), (14, "wwwwa")],
    11: [(2, "ww"), (11, "wwwwwwwa")],
    12: [(2, "www"), (9, "wwwwwwwwwwa")],
    13: [(3, "wwwwwwwwwwwwwwwwa")],
    14: [(3, "wwwwwwwwwwwwwwwwa")],
    15: [(4, "wwwwwwwwwwwwwwaa")],
    16: [(4, "awwwwwwwwwwwwaa")],
    17: [(5, "aawwwwwwwwaaa")],
    18: [(7, "aaaaaaaaa")],
    19: [(6, "oo")],
    20: [(5, "ooo")],
}
duck.frame("duck_body", 100, grid(24, 24, BODY))
WINGS = [
    {4: [(4, "aa")], 5: [(4, "awa")], 6: [(5, "awwa")], 7: [(5, "awwwa")], 8: [(6, "awwwa")],
     9: [(6, "awwwwa")], 10: [(7, "awwwwa")], 11: [(7, "awwwwwa")], 12: [(8, "awwwwa")], 13: [(9, "aaaa")]},
    {12: [(4, "aaaaaaa")], 13: [(3, "awwwwwwwa")], 14: [(4, "awwwwwwa")], 15: [(6, "aaaaa")]},
    {13: [(9, "aaaa")], 14: [(8, "awwwwa")], 15: [(7, "awwwwa")], 16: [(7, "awwwa")],
     17: [(6, "awwwa")], 18: [(6, "awwa")], 19: [(5, "awwa")], 20: [(5, "aaa")]},
]
for i, wing in enumerate(WINGS):
    duck.frame(f"wing_{i}", 70, grid(24, 24, wing))
# the goose: the same bird, grey, flying the other way
duck.derived("goose_body", 100, "duck_body flipx swap a d swap w a")
for i in range(3):
    duck.derived(f"goosewing_{i}", 70, f"wing_{i} flipx swap a d swap w a")
duck.save()

wear = File("wear", 24, 24, None, "What the duck wears, laid over duck_body. No outline.")
wear.frame("goggles", 100, grid(24, 24, {4: [(15, "yyyy")], 5: [(13, "rr"), (15, "ycsy")], 6: [(15, "yyyy")]}))
wear.frame("scarf_0", 120, grid(24, 24, {9: [(14, "rrrrr")], 10: [(8, "prrrrrr")], 11: [(7, "pr")]}))
wear.frame("scarf_1", 120, grid(24, 24, {9: [(14, "rrrrr")], 10: [(10, "rrrrr")], 11: [(6, "prrrr")]}))
wear.frame("shades", 100, grid(24, 24, {5: [(13, "kkkwkk")], 6: [(15, "kkk")]}))
wear.frame("shock", 100, grid(24, 24, {4: [(15, "kkk")], 5: [(14, "kwwwk")], 6: [(14, "kwkwk")], 7: [(15, "kkk")]}))
wear.frame("angry", 100, grid(24, 24, {3: [(8, "k")], 4: [(6, "kk")]}))  # the goose's eyebrow
helmet = blank(24, 24)
for y in range(24):
    for x in range(24):
        d = math.hypot(x - 16, y - 6.5)
        if d <= 6.9:
            helmet[y][x] = "c" if d > 6.0 else "h"
for x, y in [(12, 3), (13, 2), (14, 1), (11, 4)]:
    helmet[y][x] = "w"
wear.frame("helmet", 100, done(helmet))
wear.save()

# ---- small things ----------------------------------------------------------------

props = File("props", 16, 16, "k", "Things the duck meets.")
props.frame("bread", 100, grid(16, 16, {
    3: [(5, "oooooo")], 4: [(3, "oyyyyyyyyo")], 5: [(3, "oywwyyyyyo")],
    **{y: [(4, "oyyyyyyo")] for y in range(6, 11)}, 11: [(4, "oooooooo")],
}))
props.frame("balloon", 100, grid(16, 16, {
    1: [(6, "rrrr")], 2: [(5, "rwrrrr")], 3: [(4, "rwrrrrrr")], 4: [(4, "rrrrrrrr")], 5: [(4, "rrrrrrrp")],
    6: [(5, "rrrrrp")], 7: [(6, "rrpp")], 8: [(7, "pp")], 9: [(7, "a")], 10: [(8, "a")], 11: [(7, "a")],
    12: [(8, "a")], 13: [(7, "a")],
}))
props.frame("satellite", 100, grid(16, 16, {
    5: [(8, "r")], 6: [(7, "aa")], 7: [(1, "bsbs"), (5, "d"), (6, "aaaa"), (10, "d"), (11, "bsbs")],
    8: [(1, "sbsb"), (5, "d"), (6, "ayya"), (10, "d"), (11, "sbsb")], 9: [(6, "aaaa")], 10: [(7, "dd")],
}))
props.frame("cow", 100, grid(16, 16, {
    4: [(2, "a"), (4, "a")], 5: [(1, "wwww"), (13, "w")], 6: [(1, "wkww"), (5, "wwwkkwww"), (13, "w")],
    7: [(1, "oo"), (3, "wwwwwkkkwww")], 8: [(4, "wkkwwwwwww")], 9: [(4, "wwwwwwwwkw")],
    10: [(5, "w"), (7, "w"), (10, "o"), (12, "w")], 11: [(5, "k"), (7, "k"), (12, "k")],
}))
props.save()

fx = File("fx", 16, 16, None, "Particles and far-away birds. No outline.")
FEATHER = {5: [(8, "w")], 6: [(7, "ww")], 7: [(6, "wwa")], 8: [(5, "wwa")], 9: [(5, "wa")], 10: [(4, "a")]}
fx.frame("feather_0", 100, grid(16, 16, FEATHER))
fx.derived("feather_1", 100, "feather_0 flipx")
fx.frame("smoke_0", 90, grid(16, 16, {7: [(7, "aa")], 8: [(7, "aa")]}))
fx.frame("smoke_1", 90, grid(16, 16, {6: [(6, "aaaa")], 7: [(5, "aaaaaa")], 8: [(5, "aaadaa")], 9: [(6, "aadd")]}))
fx.frame("smoke_2", 90, grid(16, 16, {5: [(6, "a"), (9, "a")], 7: [(4, "a"), (8, "d"), (11, "a")], 9: [(6, "d"), (9, "a")]}))
fx.frame("bird_0", 160, grid(16, 16, {6: [(4, "e"), (10, "e")], 7: [(5, "ee"), (8, "ee")], 8: [(7, "e")]}))
fx.frame("bird_1", 160, grid(16, 16, {8: [(4, "eee"), (8, "eee")], 7: [(7, "e")]}))
fx.frame("drop_0", 100, grid(16, 16, {7: [(7, "c")], 8: [(7, "s")]}))
fx.frame("crumb_0", 100, grid(16, 16, {7: [(7, "yo")], 8: [(7, "oy")]}))
mines = px.read_dir(ROOT / "art" / "mines")  # the coin is borrowed from Gem Mines, outline and all
for f in mines.frames:
    if f.name.startswith("coin_"):
        fx.frame(f.name, f.ms, f.rows)
fx.save()

# ---- big things, 48 x 24 --------------------------------------------------------------

big = File("big", 48, 24, "k", "The saucer, the jet and the parachute.")


def ufo(light: str) -> list[str]:
    c = blank(48, 24)
    for y in range(24):
        for x in range(48):
            if y <= 10 and math.hypot(x - 23.5, (y - 10) * 1.15) <= 9:   # the dome
                c[y][x] = "s" if x > 26 else "c"
            ex, ey = (x - 23.5) / 21, (y - 13) / 4.2                      # the saucer
            if ex * ex + ey * ey <= 1:
                c[y][x] = "a" if y <= 13 else "d"
    for x, y in [(18, 4), (19, 3), (20, 3)]:
        c[y][x] = "w"
    for y, runs in {6: [(22, "ggg")], 7: [(21, "gkgkg")], 8: [(21, "ggggg")], 9: [(22, "ggg")]}.items():  # the pilot
        for x, text in runs:
            for i, ch in enumerate(text):
                c[y][x + i] = ch
    for x in (7, 15, 23, 31, 39):
        c[13][x] = c[13][x + 1] = light
    return done(c)


big.frame("ufo_0", 160, ufo("y"))
big.frame("ufo_1", 160, ufo("r"))
JET = {
    4: [(41, "rr")], 5: [(40, "rrr")], 6: [(39, "rrrr")], 7: [(38, "rrrrr")], 8: [(37, "rrrrrr")],
    9: [(9, "w" * 34)], 10: [(6, "w" * 38)], 11: [(4, "w" * 40)], 12: [(4, "w" * 40)], 13: [(6, "a" * 37)],
    14: [(9, "a" * 11), (20, "d" * 11), (31, "a" * 9)], 15: [(23, "d" * 10)], 16: [(26, "d" * 8)], 17: [(29, "d" * 5)],
}
jet = [list(r) for r in grid(48, 24, JET)]
jet[11][6] = jet[11][7] = jet[10][7] = jet[10][8] = "s"   # cockpit
for x in range(12, 38, 3):
    jet[11][x] = "s"                                           # windows
big.frame("jet", 100, done(jet))
chute = blank(48, 24)
for y in range(12):
    for x in range(48):
        if math.hypot(x - 23.5, (y - 11) * 1.25) <= 13:
            chute[y][x] = "r" if ((x + 1) // 5) % 2 else "w"
for i in range(11):                                            # strings down to the duck
    for x0, x1 in ((11, 21), (36, 26), (23, 23), (24, 24)):
        chute[12 + i][round(x0 + (x1 - x0) * i / 10)] = "a"
big.frame("chute", 100, done(chute))
big.save()

clouds = File("clouds", 48, 24, None, "Clouds: circles added together. The storm cloud is a recolour.")
rng = random.Random(7)
for i, (n, spread, r_max) in enumerate([(7, 14, 8), (5, 10, 6), (4, 7, 5)]):
    blobs = [(24 + rng.uniform(-spread, spread), 14 + rng.uniform(-1, 3), rng.uniform(r_max * 0.6, r_max)) for _ in range(n)]
    c = blank(48, 24)
    for y in range(24):
        for x in range(48):
            if y <= 18 and any(math.hypot(x - bx, y - by) <= br for bx, by, br in blobs):
                c[y][x] = "a" if y >= 16 else "w"
    clouds.frame(f"cloud_{i}", 100, done(c))
clouds.derived("storm", 100, "cloud_0 swap a e swap w d")
clouds.save()

tall = File("tall", 16, 32, "o", "The lightning bolt.")
bolt = blank(16, 32)
for y in range(32):
    x = round(10 - y * 5 / 13) if y < 14 else round(10 - (y - 13) * 7 / 18)
    if y == 13:
        for xx in range(5, 11):
            bolt[y][xx] = "y"
    bolt[y][x] = "w"
    bolt[y][x + 1] = "y"
tall.frame("bolt", 100, done(bolt))
tall.save()

# ---- scenery: plain PNGs, too big for letters ---------------------------------------------

BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
W = 192


def col(ch: str):
    return PALETTE[ch]


def sky() -> None:
    """192 x 600: space at the top, dawn at the bottom. Bands of palette
    colours, each blended into the next by ordered (Bayer) dithering."""
    h = 600
    stops = [(0, "k"), (110, "k"), (170, "n"), (250, "n"), (310, "b"), (370, "b"), (430, "s"), (500, "s"), (560, "c"), (600, "c")]
    img = Image.new("RGBA", (W, h))
    for y in range(h):
        for (y0, c0), (y1, c1) in zip(stops, stops[1:]):
            if y0 <= y < y1:
                t = (y - y0) / (y1 - y0) if c0 != c1 else 0
                for x in range(W):
                    img.putpixel((x, y), col(c1 if t * 16 > BAYER[y % 4][x % 4] + 0.5 else c0))
    r = random.Random(3)
    for _ in range(150):                                   # stars, thinning out lower down
        y = int(r.random() ** 1.6 * 260)
        x = r.randrange(W)
        ch = r.choice("wwac")
        img.putpixel((x, y), col(ch))
        if r.random() < 0.12 and 1 < x < W - 2 and y > 1:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                img.putpixel((x + dx, y + dy), col("a"))
    for y in range(-16, 17):                               # the moon
        for x in range(-16, 17):
            if math.hypot(x, y) <= 15:
                lit = math.hypot(x + 5, y + 4) <= 15.5
                img.putpixel((150 + x, 64 + y), col("w" if lit else "a"))
    for cx, cy, cr in ((144, 60, 3), (155, 70, 2), (150, 52, 1.5), (158, 61, 1.2)):
        for y in range(-4, 5):
            for x in range(-4, 5):
                if math.hypot(x, y) <= cr:
                    img.putpixel((cx + x, cy + y), col("a"))
    for y in range(-8, 9):                                 # a ringed planet
        for x in range(-14, 15):
            if math.hypot(x, y) <= 6:
                img.putpixel((34 + x, 150 + y), col("o" if y < 1 else "r"))
            elif abs(math.hypot(x / 2.1, y * 1.6) - 5.4) < 0.7 and not (y < 0 and abs(x) < 6):
                img.putpixel((34 + x, 150 + y), col("y"))
    for y in range(-10, 11):                               # the low morning sun
        for x in range(-10, 11):
            d = math.hypot(x, y)
            if d <= 9:
                img.putpixel((40 + x, 536 + y), col("w" if d < 6 else "y"))
    img.save(ROOT / "public" / "sprites" / "duck-sky.png")


def hills() -> None:
    """192 x 64, repeats sideways: every wave fits the width a whole number of times."""
    h = 64
    img = Image.new("RGBA", (W, h), (0, 0, 0, 0))
    two_pi = 2 * math.pi
    for x in range(W):
        far = 34 + 10 * math.sin(two_pi * x / W) + 6 * math.sin(two_pi * 3 * x / W + 1) + 3 * math.sin(two_pi * 7 * x / W)
        near = 20 + 6 * math.sin(two_pi * 2 * x / W + 2) + 3 * math.sin(two_pi * 5 * x / W)
        for y in range(h):
            up = h - y
            if up <= near:
                img.putpixel((x, y), col("l" if up > near - 1.5 else "g"))
            elif up <= far:
                img.putpixel((x, y), col("s" if up > far - 1.2 else "t") if up > far - 1.2 else col("t"))
    r = random.Random(5)
    for _ in range(11):                                    # pines on the near hill
        x = r.randrange(4, W - 4)
        near = 20 + 6 * math.sin(two_pi * 2 * x / W + 2) + 3 * math.sin(two_pi * 5 * x / W)
        base = h - int(near)
        for i in range(8):
            half = (i // 2) + (1 if i % 2 else 0)
            for dx in range(-min(half, 3), min(half, 3) + 1):
                img.putpixel((x + dx, base - 9 + i), col("t" if dx < 0 else "n"))
        img.putpixel((x, base - 1), col("k"))
    img.save(ROOT / "public" / "sprites" / "duck-hills.png")


def pond() -> None:
    """192 x 40, repeats sideways: 12 rows of air with reeds, then water."""
    h, top = 40, 12
    img = Image.new("RGBA", (W, h), (0, 0, 0, 0))
    r = random.Random(11)
    for y in range(top, h):
        for x in range(W):
            img.putpixel((x, y), col("s" if y == top else "b" if y < top + 14 else "n"))
    for x in range(0, W, 2):                               # a broken bright line where water meets air
        if r.random() < 0.6:
            img.putpixel((x, top), col("c"))
    for _ in range(46):                                    # glints
        x, y, n = r.randrange(W - 6), r.randrange(top + 2, h - 1), r.randrange(2, 6)
        for i in range(n):
            img.putpixel((x + i, y), col("s"))
    for x in (9, 14, 20, 77, 83, 121, 126, 131, 170, 176):  # reeds with cattails
        tall_ = r.randrange(7, 12)
        for i in range(tall_ + 3):
            img.putpixel((x, top + 2 - i), col("g"))
        img.putpixel((x, top - tall_), col("o"))
        img.putpixel((x, top - tall_ - 1), col("o"))
        img.putpixel((x + 1, top - tall_ + 2), col("l"))
    for x in (40, 104, 150):                               # lily pads
        for i in range(6):
            img.putpixel((x + i, top + 3), col("l"))
        for i in range(4):
            img.putpixel((x + 1 + i, top + 2), col("g"))
        img.putpixel((x + 4, top + 1), col("r"))
    img.save(ROOT / "public" / "sprites" / "duck-pond.png")


sky()
hills()
pond()
print("art/duck/*.px and public/sprites/duck-{sky,hills,pond}.png written")
