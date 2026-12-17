#!/usr/bin/env python3
"""px — pixel art from text grids.

An agent cannot paint, but it can type a grid of letters. This tool turns
`.px` text files into a sprite sheet (PNG + JSON in the format Aseprite
exports, which PixiJS loads as it is), and into an enlarged preview picture
the agent can look at to check its own drawing.

    python3 tools/pixelart/px.py lint    art/mines
    python3 tools/pixelart/px.py preview art/mines /tmp/preview.png [--scale 8] [--only gem,bomb]
    python3 tools/pixelart/px.py build   art/mines public/sprites/mines
    python3 tools/pixelart/px.py import  edited.png --palette art/mines/palette.txt [--size 16x16]

Needs Python 3.9+ and Pillow. See docs/pixel-art.md for the file format.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

from PIL import Image, ImageDraw

Color = tuple[int, int, int, int]
CLEAR: Color = (0, 0, 0, 0)


class PxError(Exception):
    pass


@dataclass
class Frame:
    name: str
    ms: int
    rows: list[str]
    source: str  # file:line, for error messages


@dataclass
class Sheet:
    palette: dict[str, Color] = field(default_factory=dict)
    frames: list[Frame] = field(default_factory=list)


def parse_color(text: str, where: str) -> Color:
    if text in ("none", "transparent"):
        return CLEAR
    m = re.fullmatch(r"#?([0-9a-fA-F]{6})([0-9a-fA-F]{2})?", text)
    if not m:
        raise PxError(f"{where}: '{text}' is not a colour (use #rrggbb, #rrggbbaa or none)")
    rgb = m.group(1)
    alpha = int(m.group(2), 16) if m.group(2) else 255
    return (int(rgb[0:2], 16), int(rgb[2:4], 16), int(rgb[4:6], 16), alpha)


def read_palette(path: Path) -> dict[str, Color]:
    palette: dict[str, Color] = {}
    for n, line in enumerate(path.read_text().splitlines(), 1):
        line = line.split("//")[0].rstrip()
        if not line.strip():
            continue
        parts = line.split()
        if len(parts) < 2 or len(parts[0]) != 1:
            raise PxError(f"{path}:{n}: expected '<one character> <colour>'")
        palette[parts[0]] = parse_color(parts[1], f"{path}:{n}")
    return palette


def transform(rows: list[str], ops: list[str], where: str, blank: str) -> list[str]:
    """The operations after '=' in a frame line, applied left to right."""
    grid = [list(row) for row in rows]
    h, w = len(grid), len(grid[0])
    i = 0
    while i < len(ops):
        op = ops[i]
        if op == "flipx":
            grid = [row[::-1] for row in grid]
            i += 1
        elif op == "flipy":
            grid = grid[::-1]
            i += 1
        elif op == "shift":
            dx, dy = int(ops[i + 1]), int(ops[i + 2])
            moved = [[blank] * w for _ in range(h)]
            for y in range(h):
                for x in range(w):
                    if 0 <= x + dx < w and 0 <= y + dy < h:
                        moved[y + dy][x + dx] = grid[y][x]
            grid = moved
            i += 3
        elif op == "swap":
            a, b = ops[i + 1], ops[i + 2]
            grid = [[b if c == a else c for c in row] for row in grid]
            i += 3
        else:
            raise PxError(f"{where}: unknown operation '{op}' (flipx, flipy, shift dx dy, swap a b)")
    return ["".join(row) for row in grid]


def outline(rows: list[str], char: str, blank: str) -> list[str]:
    """Put `char` on every empty pixel that touches a drawn one (4 directions)."""
    h, w = len(rows), len(rows[0])
    out = [list(row) for row in rows]
    for y in range(h):
        for x in range(w):
            if rows[y][x] != blank:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and rows[ny][nx] != blank:
                    out[y][x] = char
                    break
    return ["".join(row) for row in out]


def read_dir(src: Path) -> Sheet:
    palette_file = src / "palette.txt"
    if not palette_file.exists():
        raise PxError(f"{palette_file} is missing: one palette for the whole game")
    sheet = Sheet(palette=read_palette(palette_file))
    blanks = [c for c, color in sheet.palette.items() if color[3] == 0]
    if not blanks:
        raise PxError(f"{palette_file}: needs one transparent entry, e.g. '. none'")
    blank = blanks[0]
    by_name: dict[str, Frame] = {}

    for path in sorted(src.glob("*.px")):
        size: tuple[int, int] | None = None
        outline_char: str | None = None
        lines = path.read_text().splitlines()
        n = 0
        while n < len(lines):
            raw = lines[n]
            where = f"{path}:{n + 1}"
            line = raw.split("//")[0].strip()
            n += 1
            if not line:
                continue
            words = line.split()
            if words[0] == "size":
                size = (int(words[1]), int(words[2]))
            elif words[0] == "outline":
                outline_char = None if words[1] == "off" else words[1]
                if outline_char and outline_char not in sheet.palette:
                    raise PxError(f"{where}: outline colour '{outline_char}' is not in the palette")
            elif words[0] == "frame":
                if size is None:
                    raise PxError(f"{where}: 'size W H' must come before the first frame")
                if len(words) < 3 or not words[2].isdigit():
                    raise PxError(f"{where}: expected 'frame <name> <milliseconds>'")
                name, ms = words[1], int(words[2])
                if name in by_name:
                    raise PxError(f"{where}: frame '{name}' already exists ({by_name[name].source})")
                if len(words) > 3:
                    if words[3] != "=" or len(words) < 5:
                        raise PxError(f"{where}: expected 'frame {name} {ms} = <other frame> [operations]'")
                    if words[4] not in by_name:
                        raise PxError(f"{where}: '{words[4]}' is not a frame defined above")
                    rows = transform(by_name[words[4]].rows, words[5:], where, blank)
                else:
                    rows = []
                    while len(rows) < size[1]:
                        if n >= len(lines):
                            raise PxError(f"{where}: frame '{name}' has {len(rows)} rows, needs {size[1]}")
                        row = lines[n].rstrip("\n")
                        n += 1
                        if not row.strip():
                            continue
                        row = row.strip()
                        if len(row) != size[0]:
                            raise PxError(f"{path}:{n}: row is {len(row)} wide, needs {size[0]}: '{row}'")
                        bad = sorted({c for c in row if c not in sheet.palette})
                        if bad:
                            raise PxError(f"{path}:{n}: not in the palette: {' '.join(bad)}")
                        rows.append(row)
                    if outline_char:
                        rows = outline(rows, outline_char, blank)
                frame = Frame(name, ms, rows, where)
                by_name[name] = frame
                sheet.frames.append(frame)
            else:
                raise PxError(f"{where}: unknown line '{line}' (size, outline, frame)")
    if not sheet.frames:
        raise PxError(f"{src}: no frames found in *.px files")
    return sheet


def render(frame: Frame, palette: dict[str, Color]) -> Image.Image:
    h, w = len(frame.rows), len(frame.rows[0])
    image = Image.new("RGBA", (w, h), CLEAR)
    pixels = image.load()
    for y, row in enumerate(frame.rows):
        for x, char in enumerate(row):
            pixels[x, y] = palette[char]
    return image


def animations(frames: list[Frame]) -> dict[str, list[str]]:
    """Frames called name_0, name_1, … form the animation 'name'."""
    groups: dict[str, list[tuple[int, str]]] = {}
    for frame in frames:
        m = re.fullmatch(r"(.+)_(\d+)", frame.name)
        if m:
            groups.setdefault(m.group(1), []).append((int(m.group(2)), frame.name))
    return {name: [n for _, n in sorted(items)] for name, items in groups.items()}


def cmd_lint(args) -> None:
    sheet = read_dir(Path(args.src))
    used = {c for f in sheet.frames for row in f.rows for c in row}
    unused = sorted(set(sheet.palette) - used)
    print(f"ok: {len(sheet.frames)} frames, {len(used)} of {len(sheet.palette)} palette entries used")
    if unused:
        print(f"unused palette entries: {' '.join(unused)}")
    for name, names in animations(sheet.frames).items():
        total = sum(f.ms for f in sheet.frames if f.name in names)
        print(f"  animation {name}: {len(names)} frames, {total} ms")


def cmd_build(args) -> None:
    sheet = read_dir(Path(args.src))
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    pad = 1  # empty pixels between frames, so scaling never bleeds a neighbour in
    width_limit = 256
    x = y = shelf = 0
    places: list[tuple[Frame, int, int, Image.Image]] = []
    for frame in sheet.frames:
        image = render(frame, sheet.palette)
        if x + image.width > width_limit:
            x, y, shelf = 0, y + shelf + pad, 0
        places.append((frame, x, y, image))
        x += image.width + pad
        shelf = max(shelf, image.height)
    sheet_w = max(px + im.width for _, px, _, im in places)
    sheet_h = y + shelf
    atlas = Image.new("RGBA", (sheet_w, sheet_h), CLEAR)
    frames_json = {}
    for frame, px, py, image in places:
        atlas.paste(image, (px, py))
        size = {"w": image.width, "h": image.height}
        frames_json[frame.name] = {
            "frame": {"x": px, "y": py, **size},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, **size},
            "sourceSize": size,
            "duration": frame.ms,
        }
    png = out.with_suffix(".png")
    atlas.save(png)
    index = {f.name: i for i, f in enumerate(sheet.frames)}
    anims = animations(sheet.frames)
    data = {
        "frames": frames_json,
        "animations": anims,  # PixiJS reads this
        "meta": {
            "app": "px.py",
            "image": png.name,
            "format": "RGBA8888",
            "size": {"w": sheet_w, "h": sheet_h},
            "scale": "1",
            # Aseprite's own way of naming animations
            "frameTags": [
                {"name": name, "from": index[names[0]], "to": index[names[-1]], "direction": "forward"}
                for name, names in anims.items()
            ],
        },
    }
    out.with_suffix(".json").write_text(json.dumps(data, indent=1) + "\n")
    print(f"{png} {sheet_w}x{sheet_h}, {len(sheet.frames)} frames, {len(anims)} animations")


def cmd_preview(args) -> None:
    sheet = read_dir(Path(args.src))
    only = set(args.only.split(",")) if args.only else None
    frames = [
        f for f in sheet.frames
        if not only or f.name in only or re.sub(r"_\d+$", "", f.name) in only
    ]
    if not frames:
        raise PxError("--only matched no frame")
    scale = args.scale
    label_h = 14
    gap = 10
    per_row = args.columns
    cell_w = max(len(f.rows[0]) for f in frames) * scale
    cell_h = max(len(f.rows) for f in frames) * scale
    rows = (len(frames) + per_row - 1) // per_row
    width = gap + per_row * (cell_w + gap)
    height = gap + rows * (cell_h + label_h + gap)
    sheet_img = Image.new("RGBA", (width, height), (24, 24, 32, 255))
    draw = ImageDraw.Draw(sheet_img)
    for i, frame in enumerate(frames):
        x = gap + (i % per_row) * (cell_w + gap)
        y = gap + (i // per_row) * (cell_h + label_h + gap)
        w, h = len(frame.rows[0]) * scale, len(frame.rows) * scale
        # checkerboard, so transparent pixels are visible as such
        for cy in range(0, h, scale):
            for cx in range(0, w, scale):
                dark = ((cx // scale) + (cy // scale)) % 2
                draw.rectangle(
                    [x + cx, y + cy, x + cx + scale - 1, y + cy + scale - 1],
                    fill=(52, 52, 64, 255) if dark else (64, 64, 78, 255),
                )
        big = render(frame, sheet.palette).resize((w, h), Image.NEAREST)
        sheet_img.alpha_composite(big, (x, y))
        draw.text((x, y + cell_h + 1), frame.name, fill=(220, 220, 230, 255))
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    sheet_img.save(args.out)
    print(f"{args.out} {width}x{height}, {len(frames)} frames at x{scale}")


def cmd_import(args) -> None:
    palette = read_palette(Path(args.palette))
    image = Image.open(args.png).convert("RGBA")
    fw, fh = (int(v) for v in args.size.split("x")) if args.size else image.size
    stem = Path(args.png).stem
    print(f"size {fw} {fh}")
    count = 0
    for top in range(0, image.height - fh + 1, fh):
        for left in range(0, image.width - fw + 1, fw):
            rows = []
            for y in range(fh):
                row = ""
                for x in range(fw):
                    r, g, b, a = image.getpixel((left + x, top + y))
                    if a < 128:
                        row += next(c for c, col in palette.items() if col[3] == 0)
                        continue
                    row += min(
                        (c for c, col in palette.items() if col[3] > 0),
                        key=lambda c: sum((p - q) ** 2 for p, q in zip(palette[c][:3], (r, g, b))),
                    )
                rows.append(row)
            print(f"\nframe {stem}_{count} 120")
            print("\n".join(rows))
            count += 1


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("lint", help="check the files, list frames and animations")
    p.add_argument("src")
    p.set_defaults(run=cmd_lint)
    p = sub.add_parser("build", help="write <out>.png and <out>.json")
    p.add_argument("src")
    p.add_argument("out")
    p.set_defaults(run=cmd_build)
    p = sub.add_parser("preview", help="write an enlarged picture to look at")
    p.add_argument("src")
    p.add_argument("out")
    p.add_argument("--scale", type=int, default=8)
    p.add_argument("--columns", type=int, default=8)
    p.add_argument("--only", help="comma-separated frame or animation names")
    p.set_defaults(run=cmd_preview)
    p = sub.add_parser("import", help="print a PNG as .px text, snapped to the palette")
    p.add_argument("png")
    p.add_argument("--palette", required=True)
    p.add_argument("--size", help="frame size WxH when the PNG holds several frames")
    p.set_defaults(run=cmd_import)
    args = parser.parse_args()
    try:
        args.run(args)
    except PxError as e:
        sys.exit(f"px: {e}")


if __name__ == "__main__":
    main()
