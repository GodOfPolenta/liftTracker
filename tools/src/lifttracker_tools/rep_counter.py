# SPDX-License-Identifier: AGPL-3.0-or-later
"""Counts the reps of a set from an IMU on the wrist: reference implementation of docs/rep-counting.md.

Plain Python on purpose: `android/core` holds the same code in Kotlin, kept in step by the golden tests.
"""

from __future__ import annotations

import math
from collections import deque
from collections.abc import Sequence
from dataclasses import dataclass, replace
from itertools import pairwise

RATE_HZ = 25
MAX_BUFFER_S = 120
MAX_GAP_S = 0.5
SMOOTH_SAMPLES = 5
GYRO_WEIGHT = 1.2
MIN_SWING_ACC = 0.8
MIN_SWING_GYRO = 0.6
MIN_CYCLE_S = 0.6
MAX_CYCLE_S = 8.0
CYCLE_POINTS = 16
SIMILARITY_MIN = 0.45
TEMPO_WEIGHT = 0.5
MAX_TEMPO_CHANGE = 0.8
MAX_AGE_S = 30.0
VOTE_MIN = 0.8
VOTE_OVERLAP = 0.5
HALF_POINTS = 8
DROP_DISTANCE = 2.0
ADD_DISTANCE = 1.4
ADD_SPAN = 0.9
ADD_SWING = 0.5
EDGE = 0.1
MIN_SCORE = 0.8
MIN_PEAKS = 3
SHAPE_POINTS = 16
SHAPE_MIN_REPS = 5
SHAPE_WINDOW_S = 60
SHAPE_STEP = 2
SHAPE_STRETCH = (0.5, 0.6, 0.72, 0.85, 1.0, 1.18, 1.4, 1.7, 2.0)
SHAPE_MIN_SAMPLES = 8
SHAPE_DISTANCE = 0.75
SHAPE_POSTURE_WEIGHT = 0.25
SHAPE_FLOOR = 1.0
SHAPE_TEMPO_WEIGHT = 0.3
SHAPE_PAUSE_S = 4
SHAPE_SCORE = 0.5
SHAPE_BELOW = 7
AXES = 6
ACC_AXES = 3

Row = list[float]


@dataclass(frozen=True)
class RepShape:
    """The movement of one rep, learned from a set: `SHAPE_POINTS` feature rows over `samples` samples."""

    points: list[Row]
    samples: float


@dataclass(frozen=True)
class RepCount:
    """Reps of the last set found; times are those of the samples, in seconds.

    `known`: found with a learned shape. `shape`: the rep of this set, when it is long enough to learn from.
    """

    reps: int
    start_s: float
    end_s: float
    score: float
    known: bool = False
    shape: RepShape | None = None


@dataclass(frozen=True)
class _Chain:
    score: float
    peaks: list[int]


@dataclass(frozen=True)
class _Bout:
    score: float
    halves: int
    start: int
    end: int
    # Where the half movements start, and the end of the last one.
    cuts: tuple[int, ...] = ()


@dataclass(frozen=True)
class _Found:
    reps: int
    start: int
    end: int
    score: float
    known: bool = False
    shape: RepShape | None = None
    cuts: tuple[int, ...] = ()


class RepCounter:
    """Takes samples one at a time, in time order, and keeps the last `MAX_BUFFER_S` seconds."""

    def __init__(self) -> None:
        self._rows: deque[Row] = deque(maxlen=MAX_BUFFER_S * RATE_HZ)
        self._last_bin = 0
        self._bin: int | None = None
        self._sum = [0.0] * AXES
        self._n = 0

    def clear(self) -> None:
        self._rows.clear()
        self._bin = None
        self._n = 0

    def add(self, t_s: float, sample: Row) -> None:
        """`sample`: acceleration with gravity in m/s², then angular velocity in rad/s."""
        index = math.floor(t_s * RATE_HZ)
        if self._bin is not None and index < self._bin:
            return
        if self._bin is not None and index > self._bin:
            self._close_bin()
        if self._bin != index:
            self._bin = index
            self._sum = [0.0] * AXES
            self._n = 0
        for k in range(AXES):
            self._sum[k] += sample[k]
        self._n += 1

    def _close_bin(self) -> None:
        if self._bin is None:
            return
        row = [v / self._n for v in self._sum]
        if self._rows:
            gap = self._bin - self._last_bin
            if gap > MAX_GAP_S * RATE_HZ:
                self._rows.clear()
            else:
                before = self._rows[-1]
                for i in range(1, gap):
                    self._rows.append([before[k] + (row[k] - before[k]) * i / gap for k in range(AXES)])
        self._rows.append(row)
        self._last_bin = self._bin

    def count(self, shapes: Sequence[RepShape] = ()) -> RepCount | None:
        """The set that ended last, or None when nothing looks like one. `shapes`: those learned for the exercise."""
        found = count_rows(list(self._rows), shapes)
        if found is None:
            return None
        first = self._last_bin - len(self._rows) + 1
        start_s, end_s = (first + found.start) / RATE_HZ, (first + found.end) / RATE_HZ
        return RepCount(found.reps, start_s, end_s, found.score, found.known, found.shape)


def count_rows(rows: list[Row], shapes: Sequence[RepShape] = ()) -> _Found | None:
    if len(rows) < 2 * SMOOTH_SAMPLES:
        return None
    signal = smooth(smooth(rows))
    features = [r[:ACC_AXES] + [v * GYRO_WEIGHT for v in r[ACC_AXES:]] for r in signal]
    alike = repeated(signal, features)
    known = match(features, shapes)
    if known is None or (alike and (alike.reps >= SHAPE_BELOW or alike.reps - known.reps > 1)):
        return alike
    # The same set found both ways can still teach.
    return replace(known, shape=alike.shape) if alike and alike.reps == known.reps else known


def repeated(signal: list[Row], features: list[Row]) -> _Found | None:
    """The movement whose cycles look most alike, whatever it is."""
    found: list[tuple[_Chain, Row]] = []
    for axis in range(AXES):
        line = [r[axis] for r in signal]
        highs, lows = extremes(line, MIN_SWING_ACC if axis < ACC_AXES else MIN_SWING_GYRO)
        for peaks, sign in ((highs, 1.0), (lows, -1.0)):
            chain = best_chain(features, peaks)
            if chain is not None:
                found.append((chain, [v * sign for v in line]))
    if not found:
        return None
    top = max(chain.score for chain, _ in found)
    if top < MIN_SCORE:
        return None
    # Stable sort: with equal scores the first axis wins.
    found.sort(key=lambda f: -f[0].score)
    bouts = [settle_ends(features, line, chain) for chain, line in found if chain.score >= VOTE_MIN * top]
    best = bouts[0]
    reps = vote(bouts)
    if reps < MIN_PEAKS - 1:
        return None
    # Learn from the best axis that saw exactly these reps.
    whole = next((b for b in bouts if b.halves == 2 * reps), None) if reps >= SHAPE_MIN_REPS else None
    if whole is None:
        return _Found(reps, best.start, best.end, best.score)
    return _Found(reps, best.start, best.end, best.score, shape=learn(features, whole.cuts), cuts=whole.cuts)


def learn(features: list[Row], cuts: Sequence[int]) -> RepShape:
    """The median rep; angular velocity as if every rep had the median length."""
    ends = cuts[::2]
    samples = median([float(b - a) for a, b in pairwise(ends)])
    reps = []
    for a, b in pairwise(ends):
        rep = resample(features, a, (b - a) / (SHAPE_POINTS - 1), SHAPE_POINTS)
        faster = (b - a) / samples
        reps.append([p[:ACC_AXES] + [v * faster for v in p[ACC_AXES:]] for p in rep])
    points = [[median([rep[m][d] for rep in reps]) for d in range(AXES)] for m in range(SHAPE_POINTS)]
    return RepShape(points, samples)


def match(features: list[Row], shapes: Sequence[RepShape]) -> _Found | None:
    """The chain of movements that look like one of the learned shapes, with the best shape."""
    skipped = max(0, len(features) - SHAPE_WINDOW_S * RATE_HZ)
    window = features[skipped:]
    best: _Found | None = None
    for shape in shapes:
        found = match_shape(window, shape)
        if found and (best is None or found.score > best.score):
            best = found
    return best and replace(best, start=best.start + skipped, end=best.end + skipped)


def match_shape(features: list[Row], shape: RepShape) -> _Found | None:
    n = len(features)
    lengths = [shape.samples * stretch for stretch in SHAPE_STRETCH]
    power = energy(centred(shape.points)) / SHAPE_POINTS + SHAPE_FLOOR
    # Per row: the best chain of reps that ends there, its reps and where it starts.
    score = [0.0] * n
    reps = [0] * n
    first = [0] * n
    best = -1
    for start in range(0, n, SHAPE_STEP):
        before = -1
        for i in range(max(0, start - SHAPE_PAUSE_S * RATE_HZ), start + 1):
            if score[i] > (score[before] if before >= 0 else 0.0):
                before = i
        for length, stretch in zip(lengths, SHAPE_STRETCH, strict=True):
            # Two rows beyond the end: the last point may be rounded up to the first of them.
            if length < SHAPE_MIN_SAMPLES or start + int(length) + 2 >= n:
                continue
            apart = shape_distance(features, start, length, stretch, shape.points, power)
            gain = 1 - apart / SHAPE_DISTANCE - SHAPE_TEMPO_WEIGHT * abs(math.log(stretch))
            if gain <= 0:
                continue
            end = start + int(length)
            total = gain + (score[before] if before >= 0 else 0.0)
            if total > score[end]:
                score[end] = total
                reps[end] = 1 + (reps[before] if before >= 0 else 0)
                first[end] = first[before] if before >= 0 else start
                if best < 0 or total > score[best]:
                    best = end
    return _Found(reps[best], first[best], best, SHAPE_SCORE * score[best], known=True) if best >= 0 else None


def shape_distance(
    features: list[Row], start: int, length: float, stretch: float, points: list[Row], power: float
) -> float:
    """How far the movement is from the shape; the mean orientation of the wrist counts less than the movement."""
    offset = [0.0] * AXES
    square = 0.0
    for k in range(SHAPE_POINTS):
        x = start + length * k / (SHAPE_POINTS - 1)
        i = int(x)
        f = x - i
        a, b, p = features[i], features[i + 1], points[k]
        for d in range(AXES):
            v = a[d] * (1 - f) + b[d] * f
            if d >= ACC_AXES:
                v *= stretch
            v -= p[d]
            offset[d] += v
            square += v * v
    square /= SHAPE_POINTS
    for d in range(AXES):
        mean2 = (offset[d] / SHAPE_POINTS) ** 2
        square -= mean2 * (1 - SHAPE_POSTURE_WEIGHT) if d < ACC_AXES else mean2
    return math.sqrt(max(0.0, square) / power)


def smooth(rows: list[Row]) -> list[Row]:
    """Centred moving average; the first and last rows are repeated beyond the ends."""
    n, half = len(rows), SMOOTH_SAMPLES // 2
    out = []
    for i in range(n):
        window = [rows[min(max(j, 0), n - 1)] for j in range(i - half, i + half + 1)]
        out.append([sum(r[k] for r in window) / SMOOTH_SAMPLES for k in range(AXES)])
    return out


def extremes(line: Row, swing: float) -> tuple[list[int], list[int]]:
    """Highs and lows separated by a movement of more than `swing`."""
    highs: list[int] = []
    lows: list[int] = []
    direction = 0
    high = low = line[0]
    high_at = low_at = 0
    for i, v in enumerate(line):
        if v > high:
            high, high_at = v, i
        if v < low:
            low, low_at = v, i
        if direction >= 0 and v < high - swing:
            highs.append(high_at)
            direction = -1
            low, low_at = v, i
        elif direction <= 0 and v > low + swing:
            lows.append(low_at)
            direction = 1
            high, high_at = v, i
    return highs, lows


def resample(features: list[Row], start: float, step: float, points: int) -> list[Row]:
    out = []
    last = len(features) - 1
    for k in range(points):
        x = start + step * k
        i = min(int(x), last)
        f = x - i
        a, b = features[i], features[min(i + 1, last)]
        out.append([a[d] * (1 - f) + b[d] * f for d in range(AXES)])
    return out


def centred(points: list[Row]) -> list[Row]:
    mean = [sum(p[d] for p in points) / len(points) for d in range(AXES)]
    return [[p[d] - mean[d] for d in range(AXES)] for p in points]


def energy(points: list[Row]) -> float:
    return sum(v * v for p in points for v in p)


def distance2(a: list[Row], b: list[Row]) -> float:
    return sum((x - y) ** 2 for p, q in zip(a, b, strict=True) for x, y in zip(p, q, strict=True))


def best_chain(features: list[Row], peaks: list[int]) -> _Chain | None:
    """The chain of peaks whose consecutive cycles look most alike and keep the tempo."""
    first_of = [0] * (len(peaks) + 1)
    frm: list[int] = []
    to: list[int] = []
    shape: list[list[Row]] = []
    power: list[float] = []
    for j in range(len(peaks)):
        first_of[j] = len(frm)
        for i in range(j - 1, -1, -1):
            length = peaks[j] - peaks[i]
            if length > MAX_CYCLE_S * RATE_HZ:
                break
            if length < MIN_CYCLE_S * RATE_HZ:
                continue
            cycle = centred(resample(features, peaks[i], length / CYCLE_POINTS, CYCLE_POINTS))
            frm.append(i)
            to.append(j)
            shape.append(cycle)
            power.append(energy(cycle))
    first_of[len(peaks)] = len(frm)

    score = [0.0] * len(frm)
    back = [-1] * len(frm)
    best = -1
    oldest = len(features) - MAX_AGE_S * RATE_HZ
    for q in range(len(frm)):
        length = peaks[to[q]] - peaks[frm[q]]
        for r in range(first_of[frm[q]], first_of[frm[q] + 1]):
            tempo = abs(math.log(length / (peaks[to[r]] - peaks[frm[r]])))
            if tempo > MAX_TEMPO_CHANGE:
                continue
            alike = 1 - distance2(shape[q], shape[r]) / (power[q] + power[r] + 1e-9)
            s = score[r] + alike - SIMILARITY_MIN - TEMPO_WEIGHT * tempo
            if s > score[q]:
                score[q] = s
                back[q] = r
        if peaks[to[q]] >= oldest and score[q] > (score[best] if best >= 0 else 0.0):
            best = q
    if best < 0:
        return None
    out = [peaks[to[best]]]
    q = best
    while q >= 0:
        out.append(peaks[frm[q]])
        q = back[q]
    out.reverse()
    return _Chain(score[best], out) if len(out) >= MIN_PEAKS else None


def median(values: Row) -> float:
    s = sorted(values)
    m = len(s) // 2
    return s[m] if len(s) % 2 else (s[m - 1] + s[m]) / 2


def lowest(line: Row, start: int, end: int) -> int:
    """Index of the first lowest value in `start..end`, both included."""
    return min(range(start, end + 1), key=lambda i: line[i])


@dataclass(frozen=True)
class _Half:
    start: int
    end: int
    down: bool


def settle_ends(features: list[Row], line: Row, chain: _Chain) -> _Bout:
    """Cuts the chain into half movements, drops foreign ones at the ends, adds the missing ones."""
    peaks = chain.peaks
    halves: list[_Half] = []
    for a, b in pairwise(peaks):
        v = lowest(line, a, b)
        halves += [_Half(a, v, True), _Half(v, b, False)]

    def points(h: _Half) -> list[Row]:
        return resample(features, h.start, (h.end - h.start) / (HALF_POINTS - 1), HALF_POINTS)

    def typical(down: bool) -> list[Row]:
        all_points = [points(h) for h in halves if h.down == down]
        return [[median([s[m][d] for s in all_points]) for d in range(AXES)] for m in range(HALF_POINTS)]

    down, up = typical(True), typical(False)
    scale = energy(centred(down + up))

    def distance(h: _Half) -> float:
        # Mean over the points of each: half as many here as in `scale`.
        return math.sqrt(2 * distance2(points(h), down if h.down else up) / (scale + 1e-12))

    swing = median([line[p] for p in peaks]) - median([line[h.end] for h in halves if h.down])
    reach = int(median([float(b - a) for a, b in pairwise(peaks)]) * ADD_SPAN)
    while len(halves) > 2 and distance(halves[0]) > DROP_DISTANCE:
        halves.pop(0)
    while len(halves) > 2 and distance(halves[-1]) > DROP_DISTANCE:
        halves.pop()

    def fits(h: _Half) -> bool:
        enough = abs(line[h.start] - line[h.end]) >= ADD_SWING * swing
        return enough and h.end - h.start >= 3 and distance(h) < ADD_DISTANCE

    def edge(start: int, end: int, bottom: bool) -> int:
        """Walking from `start` towards `end`: where the line first gets close to its extreme there."""
        sign = 1.0 if bottom else -1.0
        step = 1 if end >= start else -1
        path = range(start, end + step, step)
        limit = min(line[i] * sign for i in path) + EDGE * swing
        return next(i for i in path if line[i] * sign <= limit)

    first = halves[0]
    before = _Half(edge(first.start, max(0, first.start - reach), first.down), first.start, not first.down)
    if fits(before):
        halves.insert(0, before)
    last = halves[-1]
    after = _Half(last.end, edge(last.end, min(len(line) - 1, last.end + reach), not last.down), not last.down)
    if fits(after):
        halves.append(after)
    cuts = (*(h.start for h in halves), halves[-1].end)
    return _Bout(chain.score, len(halves), halves[0].start, halves[-1].end, cuts)


def vote(bouts: list[_Bout]) -> int:
    """Each axis votes with its score; half a rep too many votes for both numbers."""
    best = bouts[0]
    votes: dict[int, float] = {}
    for b in bouts:
        overlap = min(b.end, best.end) - max(b.start, best.start)
        if overlap <= VOTE_OVERLAP * (best.end - best.start):
            continue
        weight = b.score / best.score
        reps = b.halves // 2
        if b.halves % 2 == 0:
            votes[reps] = votes.get(reps, 0.0) + weight
        else:
            votes[reps] = votes.get(reps, 0.0) + weight / 2
            votes[reps + 1] = votes.get(reps + 1, 0.0) + weight / 2
    return max(votes, key=lambda r: (votes[r], r))
