# SPDX-License-Identifier: AGPL-3.0-or-later
"""Measures the rep counter on public recordings (docs/rep-counting.md, "Accuracy").

uv run --group evaluation python -m lifttracker_tools.rep_evaluation recofit exercise_data.50.0000_multionly.mat
uv run --group evaluation python -m lifttracker_tools.rep_evaluation mmfit mm-fit/

`--short` measures sets of 1 to 4 reps, cut out of longer ones, with the movement learned from other sets of the
same person,
wrist and exercise.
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

from .rep_counter import RATE_HZ as ROW_HZ
from .rep_counter import RepCounter, RepShape, count_rows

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
    wrist: str = ""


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
                yield Clip(workout.name, name, reps, cut(acc, gyro, first, min(end + AFTER_S, acc[-1, 0])), side)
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


MAX_SHAPES = 3
SHORT = range(5)


@dataclass
class Teacher:
    """A set counted right: its rows, where its half movements end, and the shape learned from it."""

    group: tuple[str, str, str]
    rows: list[list[float]]
    cuts: tuple[int, ...]
    shape: RepShape


def teacher(clip: Clip) -> Teacher | None:
    n = len(clip.rows) // 2 * 2
    rows = ((clip.rows[:n:2] + clip.rows[1:n:2]) / 2).tolist()
    found = count_rows(rows)
    # The set ends `AFTER_S` before the clip does.
    if not found or not found.shape or found.reps != clip.reps or abs(len(rows) - found.end - AFTER_S * ROW_HZ) > 60:
        return None
    return Teacher((clip.person, clip.exercise, clip.wrist), rows, found.cuts, found.shape)


def short_counts(job: tuple[Teacher, list[RepShape]]) -> list[tuple[int, int, int]]:
    """Reps left in the set, counted without and with the shapes. 0 reps: what comes before and after the set."""
    one, shapes = job
    out = []
    for reps in SHORT:
        rows = one.rows[: one.cuts[2 * reps]] + one.rows[one.cuts[-1] :]
        plain, known = count_rows(rows), count_rows(rows, shapes)
        out.append((reps, plain.reps if plain else 0, known.reps if known else 0))
    return out


def short_sets(clips: list[Clip], pool: ProcessPoolExecutor, every: int) -> None:
    teachers = [t for t in pool.map(teacher, clips, chunksize=8) if t]
    jobs = []
    for one in teachers:
        shapes = [t.shape for t in teachers if t is not one and t.group == one.group][:MAX_SHAPES]
        if shapes:
            jobs.append((one, shapes))
    results = [r for rs in pool.map(short_counts, jobs[::every], chunksize=2) for r in rs]
    print(f"{'reps':>5} {'sets':>5} {'exact':>8} {'exact, movement learned':>24} {'within 1':>9}")
    for reps in SHORT:
        of = [(a, b) for r, a, b in results if r == reps]
        plain, known, near = (
            sum(x) / len(of) for x in zip(*((a == reps, b == reps, abs(b - reps) <= 1) for a, b in of), strict=True)
        )
        print(f"{reps:5} {len(of):5} {plain:8.1%} {known:24.1%} {near:9.1%}")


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
    parser.add_argument("--short", action="store_true", help="sets of 1 to 4 reps instead")
    args = parser.parse_args()
    clips = list({"recofit": recofit, "mmfit": mmfit}[args.recordings](args.path))
    clips = [c for c in clips if not any(x in c.exercise for x in LEFT_OUT)]
    if args.short:
        with ProcessPoolExecutor(os.cpu_count()) as pool:
            short_sets(clips, pool, args.every)
        return
    clips = clips[:: args.every]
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
