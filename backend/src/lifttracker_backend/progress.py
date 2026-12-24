# SPDX-License-Identifier: AGPL-3.0-or-later
"""How regularly someone trains and how much stronger they got, as specified in docs/stats.md
("Consistency" and "Strength compared"). Pure functions, no storage."""

from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from itertools import pairwise
from statistics import median
from typing import Any
from zoneinfo import ZoneInfo

from .stats import (
    Exercises,
    Workout,
    _instant,
    _period_start,
    _r,
    counted,
    is_cardio,
    ordered,
    periods,
    records,
    reps_of,
    set_e1rm,
)

WINDOW_DAYS = 28
STREAK_DAYS = 2
BREAK_DAYS = 21
MIN_SESSIONS = 2
LEARNING_SESSIONS = 2
STRENGTH_RECORDS = ("max_load", "e1rm")


def _zone(name: str) -> ZoneInfo:
    try:
        return ZoneInfo(name)
    except (KeyError, ValueError):
        return ZoneInfo("UTC")


def _day(doc: Workout, zone: ZoneInfo) -> date | None:
    start = _instant(doc.get("started_at"))
    return None if start is None else date.fromisoformat(_period_start(start, doc.get("time_zone"), "day", zone))


def _monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


def _streaks(days: set[date], today: date) -> tuple[int, int]:
    """Weeks in a row with enough training days: up to now, and the longest ever. This week counts once it has them."""
    per_week: dict[date, int] = defaultdict(int)
    for day in days:
        per_week[_monday(day)] += 1
    good = {week for week, n in per_week.items() if n >= STREAK_DAYS}
    longest = run = 0
    previous = None
    for week in sorted(good):
        run = run + 1 if previous is not None and week - previous == timedelta(days=7) else 1
        longest, previous = max(longest, run), week
    week = _monday(today)
    if week not in good:
        week -= timedelta(days=7)
    current = 0
    while week in good:
        current += 1
        week -= timedelta(days=7)
    return current, longest


def consistency(
    workouts: list[Workout], cardio: list[Workout], exercises: Exercises, today: date, time_zone: str
) -> dict[str, Any]:
    zone = _zone(time_zone)
    rows = {date.fromisoformat(row["start"]): row for row in periods(workouts, exercises, "day", time_zone, cardio)}
    rows = {day: row for day, row in rows.items() if day <= today}
    broken: set[tuple[str, str]] = set()
    beaten: dict[date, int] = defaultdict(int)
    days_of = {str(w.get("id")): _day(w, zone) for w in workouts}
    for event in records(workouts)[1]:
        pair = (str(event["workout_id"]), event["exercise_id"])
        day = days_of.get(pair[0])
        if event["kind"] not in STRENGTH_RECORDS or event["previous"] is None or day is None or pair in broken:
            continue
        broken.add(pair)
        beaten[day] += 1

    def totals(end: date) -> dict[str, Any]:
        """The 28 days that end on `end`, included."""
        inside = [day for day in rows if end - timedelta(days=WINDOW_DAYS) < day <= end]
        chosen = [rows[day] for day in inside]
        return {
            "training_days": len(chosen),
            "workouts": sum(r["workouts"] for r in chosen),
            "cardio_sessions": sum(r["cardio_sessions"] for r in chosen),
            "duration_s": sum(r["duration_s"] + r["cardio_duration_s"] for r in chosen),
            "volume_kg": _r(sum(r["volume_kg"] for r in chosen)),
            "records": sum(n for day, n in beaten.items() if end - timedelta(days=WINDOW_DAYS) < day <= end),
        }

    first = min(rows, default=None)
    current, longest = _streaks(set(rows), today)
    whole = first is not None and first <= today - timedelta(days=2 * WINDOW_DAYS - 1)
    return {
        "first_day": first.isoformat() if first else None,
        "recent": totals(today),
        "previous": totals(today - timedelta(days=WINDOW_DAYS)) if whole else None,
        "streak_weeks": current,
        "longest_streak_weeks": longest,
        "streak_min_days": STREAK_DAYS,
    }


Best = dict[str, tuple[float, dict[str, Any]]]


def _rank(found: tuple[float, dict[str, Any]]) -> tuple[float, int]:
    """Of two equal values, the set with more reps is the better one."""
    return found[0], reps_of(found[1]) or 0


def _best_of(sets: list[dict[str, Any]]) -> Best:
    """The best set by each measure: estimated 1RM, heaviest load, most reps without a load."""
    best: Best = {}

    def offer(measure: str, value: float | None, s: dict[str, Any]) -> None:
        if value:
            best[measure] = max(best.get(measure, (value, s)), (value, s), key=_rank)

    for s in sets:
        reps, load = reps_of(s), s.get("load_kg")
        if not counted(s) or not reps:
            continue
        if load and load > 0:
            offer("e1rm", set_e1rm(s), s)
            offer("max_load", float(load), s)
        else:
            offer("reps", reps, s)
    return best


def _better(a: Best, b: Best) -> Best:
    return {k: max((x[k] for x in (a, b) if k in x), key=_rank) for k in {**a, **b}}


def _shown(found: tuple[float, dict[str, Any]]) -> dict[str, Any]:
    value, s = found
    return {"value": _r(value), "load_kg": s.get("load_kg"), "reps": reps_of(s)}


def _middle(ratios: list[float]) -> float | None:
    """The change of the exercise in the middle: a single one that grew ten times the others does not carry it."""
    return _r(100 * (median(ratios) - 1)) if ratios else None


def _break(days: set[date], today: date) -> int | None:
    """Longest stretch without weights that ends within the last window, when it is long enough to cost strength."""
    ends = [*sorted(days), today]
    gaps = [(b - a).days for a, b in pairwise(ends) if b > today - timedelta(days=WINDOW_DAYS)]
    longest = max(gaps, default=0)
    return longest if longest >= BREAK_DAYS else None


def strength(workouts: list[Workout], exercises: Exercises, today: date, weeks: int, time_zone: str) -> dict[str, Any]:
    """Best sets of the last 28 days against those of 28 days that ended `weeks` weeks ago, or, with `weeks` 0,
    against the 28 days that follow the first two sessions of each exercise."""
    zone = _zone(time_zone)
    per_exercise: dict[str, dict[date, Best]] = defaultdict(dict)
    names: dict[str, str | None] = {}
    for w in ordered(workouts):
        day = _day(w, zone)
        if day is None or day > today:
            continue
        for e in w.get("exercises", []):
            ref = e.get("exercise") or {}
            key = str(ref.get("id", "")).lower()
            if not key or is_cardio(e, exercises):
                continue
            best = _best_of(e.get("sets", []))
            if best:
                names[key] = ref.get("name")
                per_exercise[key][day] = _better(per_exercise[key].get(day, {}), best)

    window = timedelta(days=WINDOW_DAYS)

    def best_in(days: dict[date, Best], start: date) -> Best:
        """The best of the 28 days from `start`."""
        found: Best = {}
        for day, best in days.items():
            if start <= day < start + window:
                found = _better(found, best)
        return found

    def sessions_in(days: dict[date, Best], start: date) -> int:
        return sum(start <= day < start + window for day in days)

    # The first sessions of an exercise are spent learning it and finding the load: the start comes after them.
    begun = {
        key: sorted(days)[LEARNING_SESSIONS] for key, days in per_exercise.items() if len(days) > LEARNING_SESSIONS
    }
    now_start = today - window + timedelta(days=1)
    rows: list[dict[str, Any]] = []
    lines: list[tuple[str, float, dict[date, Best], date]] = []
    muscles: dict[str, list[float]] = defaultdict(list)
    ratios: list[float] = []
    starts: list[date] = []
    for key, days in per_exercise.items():
        start = now_start - timedelta(days=7 * weeks) if weeks else begun.get(key, today)
        if start + window > now_start or min(sessions_in(days, start), sessions_in(days, now_start)) < MIN_SESSIONS:
            continue
        before, now = best_in(days, start), best_in(days, now_start)
        known = exercises.get(key) or {}
        # An exercise done with the body is compared by reps: the load hung on it says little about the whole.
        order = ("reps",) if known.get("tracking_type") == "reps_only" else ("e1rm", "max_load", "reps")
        measure = next((m for m in order if m in before and m in now), None)
        if measure is None:
            continue
        ratio = now[measure][0] / before[measure][0]
        # The same load for other reps, above the reps an estimate can use: better or worse, by how much is unknown.
        unknown = measure == "max_load" and ratio == 1 and reps_of(now[measure][1]) != reps_of(before[measure][1])
        rows.append(
            {
                "exercise_id": key,
                "exercise": names[key],
                "measure": measure,
                "before": _shown(before[measure]),
                "now": _shown(now[measure]),
                "change_percent": None if unknown else _r(100 * (ratio - 1)),
            }
        )
        starts.append(start)
        if measure == "reps" or unknown:
            continue
        ratios.append(ratio)
        lines.append((measure, before[measure][0], days, start))
        for muscle in known.get("primary_muscles") or []:
            muscles[muscle].append(ratio)
    rows.sort(
        key=lambda r: (
            r["measure"] == "reps",
            r["change_percent"] is None,
            -(r["change_percent"] or 0),
            r["exercise"] or "",
        )
    )

    trend: list[dict[str, Any]] = []
    if lines:
        # One point a week, the last one today, from the end of the first window compared.
        end = min(starts) + window - timedelta(days=1)
        points = [today - timedelta(days=7 * i) for i in range((today - end).days // 7, -1, -1)]
        last = [first for _, first, _, _ in lines]
        for at in points:
            for i, (measure, _, days, start) in enumerate(lines):
                found = best_in(days, at - window + timedelta(days=1))
                # Until its own first window is over an exercise stays at its starting point.
                if measure in found and (weeks or at - start >= window - timedelta(days=1)):
                    last[i] = found[measure][0]
            change = _middle([value / lines[i][1] for i, value in enumerate(last)])
            trend.append({"date": at.isoformat(), "change_percent": change})
    return {
        "weeks": weeks,
        "break_days": _break({day for days in per_exercise.values() for day in days}, today),
        "change_percent": _middle(ratios),
        "exercises": rows,
        "muscles": {m: _middle(r) for m, r in sorted(muscles.items())},
        "trend": trend,
    }


def overview(
    workouts: list[Workout],
    cardio: list[Workout],
    exercises: Exercises,
    weeks: int,
    time_zone: str,
    now: datetime | None = None,
) -> dict[str, Any]:
    today = (now or datetime.now(UTC)).astimezone(_zone(time_zone)).date()
    return {
        "today": today.isoformat(),
        "consistency": consistency(workouts, cardio, exercises, today, time_zone),
        "strength": strength(workouts, exercises, today, weeks, time_zone),
    }
