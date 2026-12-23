# SPDX-License-Identifier: AGPL-3.0-or-later
"""Reads the clips of `samples/rep-counting/` and writes what the reference counts in them.

`uv run python -m lifttracker_tools.rep_samples` rewrites `expected.json` and `short.json`.
"""

import csv
import json
import math
from collections.abc import Sequence
from pathlib import Path

from .rep_counter import RepCount, RepCounter, RepShape

FOLDER = Path(__file__).parents[2] / "samples" / "rep-counting"


# Reps left of a clip whose own movement was learned.
SHORT = {"back-squat": 2, "bench-press": 1, "lateral-raise": 3, "triceps-extension": 1}


def count_clip(path: Path, until_s: float = math.inf, shapes: Sequence[RepShape] = ()) -> RepCount | None:
    counter = RepCounter()
    with path.open(newline="") as f:
        for row in list(csv.reader(f))[1:]:
            t, *values = map(float, row)
            if t < until_s:
                counter.add(t, values)
    return counter.count(shapes)


def expected_of(folder: Path = FOLDER) -> dict[str, dict[str, float] | None]:
    out: dict[str, dict[str, float] | None] = {}
    for path in sorted(folder.glob("*.csv")):
        c = count_clip(path)
        out[path.stem] = c and {"reps": c.reps, "start_s": c.start_s, "end_s": c.end_s, "score": c.score}
    return out


def short_of(folder: Path = FOLDER) -> dict[str, dict[str, float] | None]:
    """The first reps of a clip, up to `until_s`, counted with the shape of the whole clip."""
    out: dict[str, dict[str, float] | None] = {}
    for name, reps in SHORT.items():
        path = folder / f"{name}.csv"
        whole = count_clip(path)
        if not whole or not whole.shape:
            raise ValueError(f"{name}: nothing to learn from")
        until_s = round(whole.start_s + (whole.end_s - whole.start_s) * reps / whole.reps + 0.3, 1)
        c = count_clip(path, until_s, [whole.shape])
        out[name] = c and {
            "until_s": until_s,
            "reps": c.reps,
            "start_s": c.start_s,
            "end_s": c.end_s,
            "score": c.score,
        }
    return out


if __name__ == "__main__":
    (FOLDER / "short.json").write_text(json.dumps(short_of(), indent=2) + "\n", newline="\n")
    (FOLDER / "expected.json").write_text(json.dumps(expected_of(), indent=2) + "\n", newline="\n")
