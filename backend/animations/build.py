# SPDX-License-Identifier: AGPL-3.0-or-later
# /// script
# requires-python = ">=3.12"
# dependencies = ["pillow>=11"]
# ///
"""Turn one exercise's frame sheets into the animated WebP files the backend ships.

    uv run backend/animations/build.py <folder with the sheets> <animation> [<animation> ...]

The source folder holds, for each animation, `<animation>/anim.json` and the sheets
`front-dark.webp` and `back-dark.webp`: frames of `frame` pixels, `cols` per row, read
left to right. `timeline` is a list of `[second, position]`, position 0 being the first
frame and 1 the last, eased between two entries; `cyclic` plays the frames in a loop.
One file is written per side, next to this script, with the timing baked in.
"""

import itertools
import json
import sys
from pathlib import Path

from PIL import Image

FPS = 20
HERE = Path(__file__).parent


def ease(x: float) -> float:
    return x**3 * (6 * x * x - 15 * x + 10)


def frame_at(anim: dict, second: float) -> int:
    keys, frames = anim["timeline"], anim["frames"]
    if anim.get("cyclic"):
        return int(second / keys[-1][0] * frames) % frames
    for (t0, p0), (t1, p1) in itertools.pairwise(keys):
        if second <= t1:
            return round((p0 + (p1 - p0) * ease((second - t0) / ((t1 - t0) or 1))) * (frames - 1))
    return 0


def build(source: Path, name: str, side: str) -> Path:
    anim = json.loads((source / name / "anim.json").read_text(encoding="utf-8"))
    sheet = Image.open(source / name / f"{side}-dark.webp").convert("RGBA")
    size, cols = anim["frame"], anim["cols"]
    frames = [
        sheet.crop(((k % cols) * size, (k // cols) * size, (k % cols + 1) * size, (k // cols + 1) * size))
        for k in range(anim["frames"])
    ]
    runs: list[list[int]] = []
    for tick in range(round(anim["timeline"][-1][0] * FPS)):
        index = frame_at(anim, tick / FPS)
        if runs and runs[-1][0] == index:
            runs[-1][1] += 1000 // FPS
        else:
            runs.append([index, 1000 // FPS])
    out = HERE / f"{name}-{side}.webp"
    frames[runs[0][0]].save(
        out,
        save_all=True,
        append_images=[frames[i] for i, _ in runs[1:]],
        duration=[ms for _, ms in runs],
        loop=0,
        quality=80,
        method=4,
    )
    return out


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    for animation in sys.argv[2:]:
        for view in ("front", "back"):
            print(build(folder, animation, view))
