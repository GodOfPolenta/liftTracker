# SPDX-License-Identifier: AGPL-3.0-or-later
"""Heart rate of workouts and cardio fitness over time, as specified in docs/stats.md."""

import json
from bisect import bisect_left, bisect_right
from datetime import UTC, datetime, timedelta
from itertools import pairwise
from statistics import fmean, median
from typing import Any

from .db import Database
from .stats import _instant, _r, cardio_part, separate_sessions

MAX_ROWS = 20000
MIN_READINGS = 12
HEALTH_MAX_GAP_S = 120
CHART_POINTS = 240
WINDOW_BEFORE_S = 60
WINDOW_AFTER_S = 20
RECOVERY_FROM_S, RECOVERY_TO_S, RECOVERY_CLEAR_S = 50, 70, 100
MIN_RECOVERIES = 3
CARDIO_WARMUP_S = 300
CARDIO_MIN_ROWS = 60
MIN_SPEED_MPS = 0.5
RUN_FROM_MPS = 2.0


class Series:
    """Readings in time order, as Unix seconds and bpm."""

    def __init__(self, source: str, readings: list[tuple[float, float]]) -> None:
        ordered = sorted(dict(readings).items())
        self.source = source
        self.t = [t for t, _ in ordered]
        self.bpm = [b for _, b in ordered]

    def between(self, start: float, end: float) -> list[float]:
        return self.bpm[bisect_left(self.t, start) : bisect_right(self.t, end)]


def _number(value: Any) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)


def problem(heart: Any) -> str | None:
    """Why `heart_rate` of a workout document cannot be stored, or None."""
    if heart is None:
        return None
    if not isinstance(heart, dict) or not isinstance(heart.get("source"), str):
        return "heart_rate needs a source"
    if not isinstance(heart.get("started_at"), str) or _instant(heart["started_at"]) is None:
        return "heart_rate.started_at must be an instant"
    times, bpm = heart.get("t_s"), heart.get("bpm")
    if not isinstance(times, list) or not isinstance(bpm, list) or len(times) != len(bpm) or len(times) > MAX_ROWS:
        return f"heart_rate.t_s and heart_rate.bpm must be lists of equal length, at most {MAX_ROWS}"
    if not all(map(_number, times)) or any(b <= a for a, b in pairwise(times)):
        return "heart_rate.t_s must be strictly increasing numbers"
    if not all(_number(v) and 0 < v < 300 for v in bpm):
        return "heart_rate.bpm must be between 1 and 299"
    return None


def own_series(w: dict[str, Any]) -> Series | None:
    heart = w.get("heart_rate")
    if not heart or problem(heart):
        return None
    start = _instant(heart["started_at"]).timestamp()
    series = Series(heart["source"], [(start + t, b) for t, b in zip(heart["t_s"], heart["bpm"], strict=True)])
    return series if len(series.t) >= MIN_READINGS else None


def health_series(w: dict[str, Any], readings: Series) -> Series | None:
    """The part of the phone's health readings inside the workout, when there are enough of them."""
    start, end = _instant(w.get("started_at")), _instant(w.get("ended_at"))
    if start is None or end is None:
        return None
    lo, hi = start.timestamp(), end.timestamp()
    a, b = bisect_left(readings.t, lo), bisect_right(readings.t, hi)
    if b - a < max(MIN_READINGS, (hi - lo) / HEALTH_MAX_GAP_S):
        return None
    return Series("health", list(zip(readings.t[a:b], readings.bpm[a:b], strict=True)))


def _chart(series: Series, start: float) -> dict[str, list[Any]]:
    # One more than the points wanted: the grid starts at the workout, not at the first reading.
    step = max(5, int((series.t[-1] - series.t[0]) // (CHART_POINTS - 1)) + 1)
    groups: dict[int, list[float]] = {}
    for t, b in zip(series.t, series.bpm, strict=True):
        groups.setdefault(int((t - start) // step), []).append(b)
    return {"t_s": [k * step for k in groups], "bpm": [_r(fmean(v)) for v in groups.values()]}


def _median(values: list[float | None]) -> float | None:
    present = [v for v in values if v is not None]
    return _r(median(present)) if present else None


def _set_start(s: dict[str, Any], end: float) -> float:
    """When the readings of a set begin: a minute before its end, or its start when it was longer."""
    begun = _instant(s.get("started_at"))
    lasted = s.get("duration_s")
    known = begun.timestamp() if begun else end - (lasted if _number(lasted) else 0)
    return min(end - WINDOW_BEFORE_S, known)


def workout_heart(w: dict[str, Any], series: Series | None) -> dict[str, Any] | None:
    start = _instant(w.get("started_at"))
    if series is None or start is None:
        return None
    rows = sorted(
        (
            (_instant(s.get("ended_at")).timestamp(), e, s)
            for e in w.get("exercises", [])
            for s in e.get("sets", [])
            if s.get("completed") and _instant(s.get("ended_at"))
        ),
        key=lambda row: row[0],
    )
    sets: list[dict[str, Any]] = []
    grouped: dict[str, dict[str, Any]] = {}
    previous = start.timestamp()
    for i, (end, e, s) in enumerate(rows):
        following = rows[i + 1][0] if i + 1 < len(rows) else None
        during = series.between(max(previous, _set_start(s, end)), end + WINDOW_AFTER_S)
        previous = end
        if not during:
            continue
        peak, recovery = max(during), None
        if following is None or following - end >= RECOVERY_CLEAR_S:
            after = series.between(end + RECOVERY_FROM_S, end + RECOVERY_TO_S)
            recovery = _r(peak - fmean(after)) if after else None
        rest = series.between(end, following) if following is not None else []
        name = (e.get("exercise") or {}).get("name")
        sets.append(
            {
                "exercise": name,
                "set": s.get("position"),
                "warmup": s.get("set_type") == "warmup",
                "ended_at": s.get("ended_at"),
                "peak_bpm": _r(peak),
                "low_bpm": _r(min(rest)) if rest else None,
                "recovery_bpm": recovery,
            }
        )
        group = grouped.setdefault(str(e.get("id")), {"exercise": name, "bpm": [], "peaks": [], "recoveries": []})
        group["bpm"] += during
        group["peaks"].append(peak)
        group["recoveries"].append(recovery)
    recoveries = [s["recovery_bpm"] for s in sets if s["recovery_bpm"] is not None]
    return {
        "source": series.source,
        "avg_bpm": _r(fmean(series.bpm)),
        "max_bpm": _r(max(series.bpm)),
        "min_bpm": _r(min(series.bpm)),
        "recovery_bpm": _median(recoveries) if len(recoveries) >= MIN_RECOVERIES else None,
        "sets": sets,
        "per_exercise": [
            {
                "exercise": g["exercise"],
                "sets": len(g["peaks"]),
                "avg_bpm": _r(fmean(g["bpm"])),
                "peak_bpm": _r(max(g["peaks"])),
                "recovery_bpm": _median(g["recoveries"]),
            }
            for g in grouped.values()
        ],
        "series": _chart(series, start.timestamp()),
    }


def efficiency(session: dict[str, Any]) -> float | None:
    """Estimated oxygen per heartbeat times 1000 (ACSM walking and running equations)."""
    samples = session.get("samples") or {}
    times = samples.get("t_s") or []
    empty = [None] * len(times)
    speeds, inclines, bpms = (samples.get(k) or empty for k in ("speed_mps", "incline_percent", "hr_bpm"))
    oxygen, beats = [], []
    for t, speed, incline, bpm in zip(times, speeds, inclines, bpms, strict=False):
        if t < CARDIO_WARMUP_S or not bpm or speed is None or speed < MIN_SPEED_MPS:
            continue
        v, g = speed * 60, max(0.0, incline or 0.0) / 100
        oxygen.append(0.1 * v + 1.8 * v * g + 3.5 if speed < RUN_FROM_MPS else 0.2 * v + 0.9 * v * g + 3.5)
        beats.append(bpm)
    return _r(1000 * fmean(oxygen) / fmean(beats)) if len(beats) >= CARDIO_MIN_ROWS else None


def _oldest_first(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(rows, key=lambda r: _instant(r["started_at"]) or datetime.min.replace(tzinfo=UTC))


class HeartReader:
    """Joins the documents of one user with the readings of the phone's health store."""

    def __init__(self, db: Database, user_id: str) -> None:
        self.db = db
        self.user_id = user_id

    def _records(self, kind: str, start: datetime | None = None, end: datetime | None = None) -> list[dict[str, Any]]:
        query, args = "SELECT document FROM health_records WHERE user_id = ? AND type = ?", [self.user_id, kind]
        for bound, operator in ((start, ">="), (end, "<")):
            if bound is not None:
                query += f" AND start_at {operator} ?"
                args.append(bound.astimezone(UTC).isoformat())
        with self.db.connect() as c:
            return [json.loads(r["document"]) for r in c.execute(query + " ORDER BY start_at", args)]

    def _from_health(self, w: dict[str, Any]) -> Series | None:
        start, end = _instant(w.get("started_at")), _instant(w.get("ended_at"))
        if start is None or end is None:
            return None
        # A record can begin well before the workout: some apps write one per day.
        records = self._records("heart_rate", start - timedelta(days=1), end)
        samples = (s for r in records for s in r["data"]["samples"])
        return health_series(w, Series("health", [(_instant(s["at"]).timestamp(), s["bpm"]) for s in samples]))

    def workout(self, w: dict[str, Any]) -> dict[str, Any] | None:
        return workout_heart(w, own_series(w) or self._from_health(w))

    def _daily(self, kind: str, field: str) -> list[dict[str, Any]]:
        # As written by the phone, with its own offset: the date is the local one.
        days = {r["start_at"][:10]: r["data"][field] for r in self._records(kind)}
        return [{"date": day, field: days[day]} for day in sorted(days)]

    def trend(
        self, workouts: list[dict[str, Any]], cardio: list[dict[str, Any]], exercises: dict[str, dict[str, Any]]
    ) -> dict[str, Any]:
        recorded = [s for s in cardio if (s.get("summary") or {}).get("avg_hr_bpm") is not None]
        rows, logged = [], []
        for w in workouts:
            heart = None if w.get("deleted_at") else self.workout(w)
            part = cardio_part(w, exercises)
            if heart and part and part["only"]:
                # Already in the list when the machine recorded it too.
                if len(separate_sessions([w], recorded, exercises)) < len(recorded):
                    continue
                logged.append(
                    {
                        "session_id": None,
                        "workout_id": w.get("id"),
                        "name": w.get("name"),
                        "started_at": w.get("started_at"),
                        "duration_s": part["duration_s"],
                        "distance_m": part["distance_m"] or None,
                        "avg_bpm": heart["avg_bpm"],
                        "max_bpm": heart["max_bpm"],
                        "efficiency": None,
                    }
                )
            elif heart:
                rows.append(
                    {"workout_id": w.get("id"), "name": w.get("name"), "started_at": w.get("started_at")}
                    | {k: heart[k] for k in ("avg_bpm", "max_bpm", "recovery_bpm")}
                )
        sessions = [
            {
                "session_id": s.get("id"),
                "workout_id": None,
                "name": s.get("name"),
                "started_at": s.get("started_at"),
                "duration_s": s["summary"].get("duration_s"),
                "distance_m": s["summary"].get("distance_m"),
                "avg_bpm": s["summary"]["avg_hr_bpm"],
                "max_bpm": s["summary"].get("max_hr_bpm"),
                "efficiency": efficiency(s),
            }
            for s in recorded
        ]
        return {
            "workouts": _oldest_first(rows),
            "cardio": _oldest_first(sessions + logged),
            "resting": self._daily("resting_heart_rate", "bpm"),
            "vo2_max": self._daily("vo2_max", "ml_per_kg_min"),
        }
