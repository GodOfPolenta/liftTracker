# SPDX-License-Identifier: AGPL-3.0-or-later
"""Reads the clips of `samples/rep-counting/` and writes what the reference counts in them.

`uv run python -m lifttracker_tools.rep_samples` rewrites `expected.json`.
"""

import csv
import json
from pathlib import Path

from .rep_counter import RepCount, RepCounter

FOLDER = Path(__file__).parents[2] / "samples" / "rep-counting"


def count_clip(path: Path) -> RepCount | None:
    counter = RepCounter()
    with path.open(newline="") as f:
        for row in list(csv.reader(f))[1:]:
            t, *values = map(float, row)
            counter.add(t, values)
    return counter.count()


def expected_of(folder: Path = FOLDER) -> dict[str, dict[str, float] | None]:
    out: dict[str, dict[str, float] | None] = {}
    for path in sorted(folder.glob("*.csv")):
        c = count_clip(path)
        out[path.stem] = c and {"reps": c.reps, "start_s": c.start_s, "end_s": c.end_s, "score": c.score}
    return out


if __name__ == "__main__":
    (FOLDER / "expected.json").write_text(json.dumps(expected_of(), indent=2) + "\n", newline="\n")
