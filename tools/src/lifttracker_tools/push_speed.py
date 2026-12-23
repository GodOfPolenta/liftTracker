# SPDX-License-Identifier: AGPL-3.0-or-later
"""Speed of the pushes of a barbell set from the wrist: reference implementation of docs/push-speed.md.

Plain Python on purpose: `android/core` holds the same code in Kotlin, kept in step by the golden tests.
"""

import math
from collections import deque
from collections.abc import Sequence
from dataclasses import dataclass
from itertools import pairwise
from statistics import fmean, median, pstdev

RATE_HZ = 25
MAX_BUFFER_S = 180
MAX_GAP_S = 0.5
MIN_REPS = 3
SMOOTH_SAMPLES = 3
MAX_ACCELERATION = 5.0
BASELINE_SAMPLES = 101
MIN_STROKE_M = 0.15
MIN_PEAK_MPS = 0.18
EDGE = 0.1
MAX_START_GAP_S = 14
POSTURE_SAMPLES = 9
POSTURE_OFFSET = 5
TEMPO_WEIGHT = 0.5
AGE_WEIGHT = 0.003
SHORT_STROKE_M = 0.25
SHORT_WEIGHT = 0.5
POSTURE_WEIGHT = 0.25
MAX_COST = 0.6

Row = tuple[float, float, float]


@dataclass(frozen=True)
class Push:
    """One way up; `start_s` is on the clock of the samples."""

    start_s: float
    duration_s: float
    stroke_m: float


@dataclass(frozen=True)
class Rise:
    """A stretch of upward speed, in rows; `end` is the first row after it."""

    start: int
    end: int
    stroke: float


class PushMeter:
    """Takes acceleration samples one at a time, in time order, and keeps the last `MAX_BUFFER_S` seconds."""

    def __init__(self) -> None:
        self._rows: deque[Row] = deque(maxlen=MAX_BUFFER_S * RATE_HZ)
        self._last_bin = 0
        self._bin: int | None = None
        self._sum = [0.0, 0.0, 0.0]
        self._n = 0

    def clear(self) -> None:
        self._rows.clear()
        self._bin = None

    def add(self, t_s: float, acceleration: Sequence[float]) -> None:
        """`acceleration` with gravity, in m/s², on the watch's axes."""
        index = math.floor(t_s * RATE_HZ)
        if self._bin is not None and index < self._bin:
            return
        if index != self._bin:
            self._close_bin()
            self._bin = index
            self._sum = [0.0, 0.0, 0.0]
            self._n = 0
        for k in range(3):
            self._sum[k] += acceleration[k]
        self._n += 1

    def _close_bin(self) -> None:
        if self._bin is None:
            return
        x, y, z = (v / self._n for v in self._sum)
        if self._rows:
            gap = self._bin - self._last_bin
            if gap > MAX_GAP_S * RATE_HZ:
                self._rows.clear()
            else:
                a, b, c = self._rows[-1]
                for i in range(1, gap):
                    self._rows.append((a + (x - a) * i / gap, b + (y - b) * i / gap, c + (z - c) * i / gap))
        self._rows.append((x, y, z))
        self._last_bin = self._bin

    def pushes(self, reps: int) -> list[Push]:
        """The pushes of the set of `reps` just done, first to last; empty when they are not clear."""
        rows = list(self._rows)
        first = self._last_bin - len(rows) + 1
        return [Push((first + r.start) / RATE_HZ, (r.end - r.start) / RATE_HZ, r.stroke) for r in choose(rows, reps)]


def choose(rows: list[Row], reps: int) -> list[Rise]:
    if reps < MIN_REPS or len(rows) < BASELINE_SAMPLES:
        return []
    found = rises(vertical_speed(rows))
    posture = [[r[k] for r in rows] for k in range(3)]
    for _ in range(3):
        posture = [moving_average(line, POSTURE_SAMPLES) for line in posture]
    best: list[Rise] = []
    best_cost = MAX_COST
    for i in range(len(found) - reps + 1):
        chosen = found[i : i + reps]
        c = cost(chosen, posture)
        if c < best_cost:
            best, best_cost = chosen, c
    return best


def vertical_speed(rows: list[Row]) -> list[float]:
    """The length of the acceleration minus gravity, whatever the wrist's posture, integrated without drift."""
    size = moving_average([math.sqrt(x * x + y * y + z * z) for x, y, z in rows], SMOOTH_SAMPLES)
    gravity = median(size)
    speed = []
    v = 0.0
    for a in size:
        v += min(max(a - gravity, -MAX_ACCELERATION), MAX_ACCELERATION) / RATE_HZ
        speed.append(v)
    base = moving_average(moving_average(speed, BASELINE_SAMPLES), BASELINE_SAMPLES)
    return [a - b for a, b in zip(speed, base, strict=True)]


def rises(speed: list[float]) -> list[Rise]:
    """Stretches of upward speed, without their slow ends, that are long and fast enough."""
    out = []
    i = 0
    while i < len(speed):
        if speed[i] <= 0:
            i += 1
            continue
        end = i
        while end < len(speed) and speed[end] > 0:
            end += 1
        top = max(range(i, end), key=lambda k: speed[k])
        edge = EDGE * speed[top]
        a, b = top, top + 1
        while a > i and speed[a - 1] > edge:
            a -= 1
        while b < end and speed[b] > edge:
            b += 1
        stroke = sum(speed[a:b]) / RATE_HZ
        if stroke > MIN_STROKE_M and speed[top] > MIN_PEAK_MPS:
            out.append(Rise(a, b, stroke))
        i = end
    return out


def cost(chosen: list[Rise], posture: list[list[float]]) -> float:
    """How little these look like the reps of one set; infinite when two are too far apart."""
    rows = len(posture[0])
    gaps = [(b.start - a.start) / RATE_HZ for a, b in pairwise(chosen)]
    if max(gaps) > MAX_START_GAP_S:
        return math.inf
    strokes = [r.stroke for r in chosen]
    stroke = fmean(strokes)
    starts = spread(posture, [max(0, r.start - POSTURE_OFFSET) for r in chosen])
    ends = spread(posture, [min(rows - 1, r.end + POSTURE_OFFSET) for r in chosen])
    return (
        pstdev(strokes) / stroke
        + TEMPO_WEIGHT * pstdev(gaps) / fmean(gaps)
        + AGE_WEIGHT * (rows - chosen[-1].end) / RATE_HZ
        + SHORT_WEIGHT * max(0.0, SHORT_STROKE_M - stroke) / SHORT_STROKE_M
        + POSTURE_WEIGHT * (starts + ends) / 2
    )


def spread(posture: list[list[float]], at: list[int]) -> float:
    """Mean distance of the wrist's posture at these rows from their median posture, in m/s²."""
    middle = [median(line[i] for i in at) for line in posture]
    return fmean(math.sqrt(sum((line[i] - m) ** 2 for line, m in zip(posture, middle, strict=True))) for i in at)


def moving_average(values: list[float], width: int) -> list[float]:
    """Centred; the first and last value are repeated beyond the ends."""
    half = width // 2
    padded = [values[0]] * half + values + [values[-1]] * half
    total = sum(padded[:width])
    out = [total / width]
    for i in range(width, len(padded)):
        total += padded[i] - padded[i - width]
        out.append(total / width)
    return out
