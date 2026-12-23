# SPDX-License-Identifier: AGPL-3.0-or-later
"""Measures the rep counter on public recordings (docs/rep-counting.md, "Accuracy").

uv run --group evaluation python -m lifttracker_tools.rep_evaluation recofit exercise_data.50.0000_multionly.mat
uv run --group evaluation python -m lifttracker_tools.rep_evaluation mmfit mm-fit/
"""

import argparse
import collections
import csv
import math
import os
import zlib
from collections.abc import Iterator
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .rep_counter import RepCounter

G0 = 9.80665
BEFORE_S = 45
AFTER_S = 3
RATE_HZ = 50
# A rep of the recording is not a cycle of the wrist that wears the sensor.
LEFT_OUT = ("Russian", "Punches", "bicep_curls", "spans both", "(left arm)")


@dataclass
class Clip:
    person: str
    exercise: str
    reps: int
    rows: np.ndarray


def cut(acc: np.ndarray, gyro: np.ndarray, start: float, end: float) -> np.ndarray:
    """Columns of the input: time, x, y, z. Result: the six axes at a steady rate."""
    t = start + np.arange(int((end - start) * RATE_HZ)) / RATE_HZ
    return np.stack([np.interp(t, m[:, 0], m[:, k]) for m in (acc, gyro) for k in (1, 2, 3)], axis=1)


def recofit(path: Path) -> Iterator[Clip]:
    from scipy.io import loadmat

    people = loadmat(path, squeeze_me=True, struct_as_record=False)["subject_data"].ravel()
    for person, visits in enumerate(people):
        for visit in np.atleast_1d(visits):
            if not hasattr(visit, "data"):
                continue
            acc = np.array(visit.data.accelDataMatrix, float)
            gyro = np.array(visit.data.gyroDataMatrix, float)
            acc[:, 1:] *= G0
            gyro[:, 1:] *= math.pi / 180
            before = 0.0
            for name, start, end, _, reps, *_ in visit.activityStartMatrix:
                if isinstance(reps, int | float) and reps > 0:
                    first = max(before, start - BEFORE_S, acc[0, 0])
                    yield Clip(str(person), str(name), int(reps), cut(acc, gyro, first, min(end + AFTER_S, acc[-1, 0])))
                if not str(name).startswith("Non"):
                    before = end


def mmfit(folder: Path) -> Iterator[Clip]:
    def load(path: Path) -> np.ndarray:
        # Columns: video frame (30 per second), clock in ms, x, y, z.
        m = np.load(path)
        ms = m[:, 1] - m[0, 1]
        slope, offset = np.polyfit(ms, m[:, 0], 1)
        order = np.argsort(ms, kind="stable")
        return np.column_stack([(ms * slope + offset) / 30, m[:, 2:]])[order]

    for workout in sorted(folder.glob("w*")):
        with (workout / f"{workout.name}_labels.csv").open() as f:
            labels = [(int(a) / 30, int(b) / 30, int(n), name) for a, b, n, name in csv.reader(f)]
        for side in "lr":
            if not (workout / f"{workout.name}_sw_{side}_gyr.npy").exists():
                continue
            acc, gyro = (load(workout / f"{workout.name}_sw_{side}_{s}.npy") for s in ("acc", "gyr"))
            before = max(acc[0, 0], 0.0)
            for start, end, reps, name in labels:
                first = max(before, start - BEFORE_S)
                yield Clip(workout.name, name, reps, cut(acc, gyro, first, min(end + AFTER_S, acc[-1, 0])))
                before = end


def tuned_on(person: str) -> bool:
    """The half of the people whose recordings chose the parameters."""
    return (zlib.crc32(person.encode()) >> 3) % 2 == 0


def count(clip: Clip) -> int | None:
    counter = RepCounter()
    for k, row in enumerate(clip.rows.tolist()):
        # Half a sample later, so that rounding never moves a sample to the bin before.
        counter.add((k + 0.5) / RATE_HZ, row)
    found = counter.count()
    return found.reps if found else None


def line(name: str, results: list[tuple[int, int | None]]) -> str:
    errors = [abs(got - reps) for reps, got in results if got is not None]
    n = max(1, len(errors))
    shares = (len(errors) / len(results), sum(e == 0 for e in errors) / n, sum(e <= 1 for e in errors) / n)
    return f"{name[:50]:50} {len(results):5} " + " ".join(f"{s:8.1%}" for s in shares)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("recordings", choices=["recofit", "mmfit"])
    parser.add_argument("path", type=Path)
    parser.add_argument("--every", type=int, default=1, help="use one clip out of this many")
    args = parser.parse_args()
    clips = list({"recofit": recofit, "mmfit": mmfit}[args.recordings](args.path))
    clips = [c for c in clips if not any(x in c.exercise for x in LEFT_OUT)][:: args.every]
    with ProcessPoolExecutor(os.cpu_count()) as pool:
        counts = list(pool.map(count, clips, chunksize=8))
    groups: dict[str, list[tuple[int, int | None]]] = collections.defaultdict(list)
    for clip, got in zip(clips, counts, strict=True):
        groups[clip.exercise].append((clip.reps, got))
        groups["= tuned on" if tuned_on(clip.person) else "= kept aside"].append((clip.reps, got))
    print(f"{'':50} {'sets':>5} {'counted':>8} {'exact':>8} {'within 1':>8}")
    for name in sorted(groups):
        print(line(name, groups[name]))


if __name__ == "__main__":
    main()
