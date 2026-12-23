# SPDX-License-Identifier: AGPL-3.0-or-later
"""Reads the clips of `samples/push-speed/` and writes what the reference measures in them.

`uv run python -m lifttracker_tools.push_samples` rewrites `expected.json`.
"""

import csv
import json
from pathlib import Path

from .push_speed import Push, PushMeter

FOLDER = Path(__file__).parents[2] / "samples" / "push-speed"


def measure_clip(path: Path, reps: int) -> list[Push]:
    meter = PushMeter()
    with path.open(newline="") as f:
        for row in list(csv.reader(f))[1:]:
            t, x, y, z, *_ = map(float, row)
            meter.add(t, (x, y, z))
    return meter.pushes(reps)


def expected_of(folder: Path = FOLDER) -> dict[str, list[list[float]]]:
    """Per clip, `[start_s, duration_s, stroke_m]` of every push."""
    labels = json.loads((folder / "labels.json").read_text())
    return {
        name: [[p.start_s, p.duration_s, p.stroke_m] for p in measure_clip(folder / f"{name}.csv", label["reps"])]
        for name, label in sorted(labels.items())
    }


if __name__ == "__main__":
    (FOLDER / "expected.json").write_text(json.dumps(expected_of(), indent=1) + "\n", newline="\n")
