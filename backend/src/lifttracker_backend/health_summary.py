# SPDX-License-Identifier: AGPL-3.0-or-later
"""Days, trends and heart rate per workout from health records (docs/health-summary.md). Pure functions."""

from collections import defaultdict
from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta
from statistics import mean, pstdev
from typing import Any

from .stats import _paused_s, pauses

Record = dict[str, Any]
Span = tuple[datetime, datetime]

# Energy is left out on purpose (docs/health-summary.md, "Principles").
USED_TYPES = (
    "steps",
    "sleep",
    "resting_heart_rate",
    "hrv_rmssd",
    "body_mass",
    "body_fat",
    "heart_rate",
    "exercise",
)
# Sleep, resting heart rate and HRV are optional: used when they arrive, never listed as missing.
WANTED_TYPES = ("body_mass", "heart_rate", "steps")
# Never the same session as a logged workout, even one left open by mistake.
SNOW = {"snowboarding", "skiing", "snowshoeing"}
LOADS_LEGS = SNOW | {"hiking"}
AWAKE = {"awake", "out_of_bed"}
RECENT_DAYS, BASELINE_DAYS = 7, 28
MIN_RECENT, MIN_BASELINE = 4, 14
MIN_WEIGHT_DAYS, MIN_WEIGHT_SPAN = 4, 14
MIN_COVERAGE = 0.5
STALE_DAYS = {"body_mass": 14}
DEFAULT_STALE_DAYS = 3
# How far back records are needed before the first day shown, for trends.
HISTORY_DAYS = RECENT_DAYS + BASELINE_DAYS + 1


def _at(value: Any) -> datetime | None:
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def _span(doc: dict[str, Any]) -> Span | None:
    start, end = _at(doc.get("started_at") or doc.get("start_at")), _at(doc.get("ended_at") or doc.get("end_at"))
    return (start, end) if start and end and end > start else None


def _minutes(spans: list[Span]) -> float:
    """Length of the union of the spans."""
    total, reached = timedelta(), None
    for start, end in sorted(spans):
        begin = start if reached is None else max(start, reached)
        if end > begin:
            total += end - begin
            reached = end
    return total.total_seconds() / 60


def _overlap(a: Span, b: Span) -> float:
    """Shared time as a fraction of the shorter span."""
    shared = (min(a[1], b[1]) - max(a[0], b[0])).total_seconds()
    return max(0.0, shared) / min((s[1] - s[0]).total_seconds() for s in (a, b))


def _round(value: float | None, digits: int = 1) -> float | None:
    return None if value is None else round(value, digits)


def _by_day(records: list[Record], kind: str, moment: str = "start_at") -> dict[date, list[Record]]:
    days: dict[date, list[Record]] = defaultdict(list)
    for r in records:
        at = _at(r.get(moment) or r.get("start_at")) if r["type"] == kind else None
        if at:
            days[at.date()].append(r)
    return days


def steps_per_day(records: list[Record]) -> dict[date, float]:
    result = {}
    for day, rows in _by_day(records, "steps").items():
        totals: dict[Any, float] = defaultdict(float)
        for r in rows:
            totals[r.get("source")] += r["data"]["count"]
        result[day] = max(totals.values())
    return result


def _sleep_of(rows: list[Record]) -> dict[str, Any] | None:
    asleep: list[Span] = []
    stages: dict[str, list[Span]] = defaultdict(list)
    longest: tuple[Record, Span] | None = None
    for r in rows:
        span = _span(r)
        if span is None:
            continue
        if longest is None or span[1] - span[0] > longest[1][1] - longest[1][0]:
            longest = (r, span)
        parts = [(s["stage"], _span(s)) for s in r["data"].get("stages") or []]
        for name, part in parts:
            if part:
                stages[name].append(part)
        asleep += [p for name, p in parts if p and name not in AWAKE] if parts else [span]
    if longest is None:
        return None
    result: dict[str, Any] = {
        "asleep_min": round(_minutes(asleep)),
        "started_at": longest[0]["start_at"],
        "ended_at": longest[0]["end_at"],
    }
    for name in ("deep", "rem", "light", "awake"):
        result[f"{name}_min"] = round(_minutes(stages[name])) if name in stages else None
    return result


def sleep_per_day(records: list[Record]) -> dict[date, dict[str, Any]]:
    result = {}
    for day, rows in _by_day(records, "sleep", "end_at").items():
        sources: dict[Any, list[Record]] = defaultdict(list)
        for r in rows:
            sources[r.get("source")].append(r)
        nights = [n for n in map(_sleep_of, sources.values()) if n]
        if nights:
            result[day] = max(nights, key=lambda n: n["asleep_min"])
    return result


def _daily_mean(records: list[Record], kind: str, field: str) -> dict[date, float]:
    return {day: mean(r["data"][field] for r in rows) for day, rows in _by_day(records, kind).items()}


def _daily_first(records: list[Record], kind: str, field: str) -> dict[date, float]:
    return {
        day: min(rows, key=lambda r: _at(r["start_at"]) or datetime.max.replace(tzinfo=UTC))["data"][field]
        for day, rows in _by_day(records, kind).items()
    }


def trend(values: dict[date, float], last: date) -> dict[str, Any]:
    """The 7 days up to `last` against the 28 before them."""
    recent = [v for d, v in values.items() if 0 <= (last - d).days < RECENT_DAYS]
    before = [v for d, v in values.items() if RECENT_DAYS <= (last - d).days < RECENT_DAYS + BASELINE_DAYS]
    now = mean(recent) if len(recent) >= MIN_RECENT else None
    baseline = mean(before) if len(before) >= MIN_BASELINE else None
    state = "unknown"
    if now is not None and baseline is not None:
        margin = pstdev(before) / 2
        state = "below" if now < baseline - margin else "above" if now > baseline + margin else "usual"
    return {
        "last_7": _round(now),
        "last_7_days": len(recent),
        "baseline": _round(baseline),
        "baseline_days": len(before),
        "state": state,
    }


def body_mass_trend(values: dict[date, float], today: date) -> dict[str, Any] | None:
    values = {d: v for d, v in values.items() if d <= today}
    if not values:
        return None
    latest = max(values)
    week = [v for d, v in values.items() if (today - d).days < RECENT_DAYS]
    points = [(d.toordinal(), v) for d, v in values.items() if (today - d).days < BASELINE_DAYS]
    slope = None
    if len(points) >= MIN_WEIGHT_DAYS and max(points)[0] - min(points)[0] >= MIN_WEIGHT_SPAN:
        mx, my = mean(p[0] for p in points), mean(p[1] for p in points)
        slope = sum((x - mx) * (y - my) for x, y in points) / sum((x - mx) ** 2 for x, _ in points) * 7
    return {
        "latest_kg": _round(values[latest], 2),
        "latest_date": latest.isoformat(),
        "average_7d_kg": _round(mean(week), 2) if week else None,
        "change_kg_per_week": _round(slope, 2),
        "days_with_reading": len(points),
    }


def heart_rate_in(span: Span, records: list[Record], held: Sequence[Span] = ()) -> dict[str, Any] | None:
    """Heart rate inside a workout, from the source that covers most of it; None without any sample. The time it was
    on hold does not count."""
    minutes: dict[Any, dict[int, list[float]]] = defaultdict(lambda: defaultdict(list))
    for r in records:
        if r["type"] != "heart_rate":
            continue
        own = _span(r)
        if own and (own[1] < span[0] or own[0] > span[1]):
            continue
        for s in r["data"].get("samples", []):
            at = _at(s.get("at"))
            if at and span[0] <= at < span[1] and not any(a <= at < b for a, b in held):
                minutes[r.get("source")][int((at - span[0]).total_seconds() // 60)].append(s["bpm"])
    if not minutes:
        return None
    source, covered = max(minutes.items(), key=lambda item: len(item[1]))
    trained = (span[1] - span[0]).total_seconds() - sum((b - a).total_seconds() for a, b in held)
    length = max(1, -int(-trained // 60))
    # A pause within a minute leaves samples in the minutes at both its ends.
    coverage = min(1.0, len(covered) / length)
    averages = [mean(v) for v in covered.values()]
    enough = coverage >= MIN_COVERAGE
    return {
        "coverage": round(coverage, 2),
        "avg_bpm": round(mean(averages)) if enough else None,
        "max_bpm": round(max(averages)) if enough else None,
        "source": source,
    }


def _activities(records: list[Record]) -> list[tuple[Record, Span]]:
    """The device's activities, those with a distance first."""
    found = [(r, span) for r in records if r["type"] == "exercise" and (span := _span(r))]
    return sorted(found, key=lambda a: a[0]["data"].get("distance_m") is None)


def other_activities(sessions: list[dict[str, Any]], records: list[Record]) -> list[tuple[Record, Span]]:
    """The device's activities that are neither a logged session nor a second copy of one another."""
    logged = [span for s in sessions if (span := _span(s))]
    kept: list[tuple[Record, Span]] = []
    for r, span in _activities(records):
        own = [other for _, other in kept]
        rivals = own if r["data"]["exercise_type"] in SNOW else logged + own
        if not any(_overlap(span, k) >= 0.5 for k in rivals):
            kept.append((r, span))
    return kept


def _sessions(sessions: list[dict[str, Any]], records: list[Record]) -> tuple[list[Any], list[Any]]:
    """Logged sessions with their heart rate, and the device's activities that match none of them."""
    logged = [(s, span) for s in sessions if not s.get("in_workout") and (span := _span(s))]
    activities = _activities(records)
    rows = []
    for s, span in logged:
        distances = [
            r["data"].get("distance_m")
            for r, other in activities
            if r["data"]["exercise_type"] not in SNOW and _overlap(span, other) >= 0.5
        ]
        rows.append(
            {
                "id": s.get("id"),
                "kind": s["kind"],
                "name": s.get("name"),
                "started_at": s["started_at"],
                "duration_min": round(((span[1] - span[0]).total_seconds() - _paused_s(s, *span)) / 60),
                "distance_m": next((d for d in distances if d is not None), None),
                "heart_rate": heart_rate_in(span, records, pauses(s)),
            }
        )
    others = []
    for r, span in other_activities(sessions, records):
        others.append(
            {
                "type": r["data"]["exercise_type"],
                "title": r["data"].get("title"),
                "started_at": r["start_at"],
                "ended_at": r["end_at"],
                "duration_min": round((span[1] - span[0]).total_seconds() / 60),
                "distance_m": r["data"].get("distance_m"),
                "elevation_gain_m": r["data"].get("elevation_gain_m"),
                "max_speed_mps": r["data"].get("max_speed_mps"),
                "loads_legs": r["data"]["exercise_type"] in LOADS_LEGS,
                "heart_rate": heart_rate_in(span, records),
                "source": r.get("source"),
            }
        )
    newest = lambda row: _at(row["started_at"])  # noqa: E731
    return sorted(rows, key=newest, reverse=True), sorted(others, key=newest, reverse=True)


def summarize(
    records: list[Record],
    sessions: list[dict[str, Any]],
    status: dict[str, Any],
    now: datetime,
    days: int,
) -> dict[str, Any]:
    """`sessions` are workouts and cardio sessions with a `kind`; those with `in_workout` belong to a workout
    of the list and only serve to recognise the device's copies. `status` is HealthStore.status()["types"]."""
    newest = max((at for r in records if (at := _at(r["start_at"])) and at <= now), default=None)
    today = now.astimezone(newest.tzinfo if newest else UTC).date()
    first = today - timedelta(days=days - 1)
    steps, nights = steps_per_day(records), sleep_per_day(records)
    resting = _daily_mean(records, "resting_heart_rate", "bpm")
    hrv = _daily_mean(records, "hrv_rmssd", "ms")
    mass, fat = _daily_first(records, "body_mass", "kg"), _daily_first(records, "body_fat", "percent")
    zone = newest.tzinfo if newest else UTC
    trained: dict[date, list[float]] = defaultdict(list)
    recent = []
    for s in sessions:
        at = _at(s.get("started_at"))
        if at is None:
            continue
        day = at.astimezone(zone).date()
        span = _span(s)
        if not s.get("in_workout"):
            trained[day].append((span[1] - span[0]).total_seconds() / 60 if span else 0)
        if first <= day <= today:
            recent.append(s)
    rows = []
    for offset in range(days):
        day = today - timedelta(days=offset)
        rows.append(
            {
                "date": day.isoformat(),
                "partial": offset == 0,
                "steps": round(steps[day]) if day in steps else None,
                "sleep": nights.get(day),
                "resting_hr_bpm": _round(resting.get(day)),
                "hrv_ms": _round(hrv.get(day)),
                "body_mass_kg": _round(mass.get(day), 2),
                "body_fat_percent": _round(fat.get(day)),
                "workouts": len(trained.get(day, [])),
                "workout_min": round(sum(trained.get(day, []))),
            }
        )
    in_view = {id(r) for day, found in _by_day(records, "exercise").items() if first <= day <= today for r in found}
    shown = [r for r in records if r["type"] != "exercise" or id(r) in in_view]
    workouts, activities = _sessions(recent, shown)
    arrived = {k: at for k in WANTED_TYPES if (at := _at((status.get(k) or {}).get("last_at")))}
    for r in records:  # body mass typed into the app is not in the status
        at = _at(r["start_at"]) if r["type"] == "body_mass" else None
        if at and at > arrived.get("body_mass", datetime.min.replace(tzinfo=UTC)):
            arrived["body_mass"] = at
    stale = [
        {"type": k, "last_at": at.astimezone(UTC).isoformat()}
        for k, at in arrived.items()
        if now - at > timedelta(days=STALE_DAYS.get(k, DEFAULT_STALE_DAYS))
    ]
    return {
        "from": first.isoformat(),
        "to": today.isoformat(),
        "days": rows,
        "trends": {
            "steps": trend(steps, today - timedelta(days=1)),
            "asleep_min": trend({d: n["asleep_min"] for d, n in nights.items()}, today),
            "resting_hr_bpm": trend(resting, today),
            "hrv_ms": trend(hrv, today),
        },
        "body_mass": body_mass_trend(mass, today),
        "workouts": workouts,
        "activities": activities,
        "missing": [k for k in WANTED_TYPES if k not in arrived],
        "stale": stale,
    }
