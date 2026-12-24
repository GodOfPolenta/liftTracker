# SPDX-License-Identifier: AGPL-3.0-or-later
"""The load held for three sets, like with like, as specified in docs/stats.md ("Held load"). Pure functions."""

from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from .stats import Exercises, Workout, _instant, _period_start, counted, is_cardio, ordered, reps_of

# How many sets a load has to be held for, and the reps of the lines that are kept apart.
SETS = 3
LINES = (3, 5, 8, 12)
BEFORE = timedelta(weeks=12)
UNCHANGED_SESSIONS, UNCHANGED_DAYS, IN_USE_DAYS = 5, 42, 28

Held = tuple[float, int]


def held(sets: list[tuple[float, int]], reps: int) -> Held | None:
    """The heaviest load done for three sets of at least `reps`, and the reps all three reached."""
    loads = sorted((load for load, n in sets if n >= reps), reverse=True)
    if len(loads) < SETS:
        return None
    load = loads[SETS - 1]
    return load, sorted((n for other, n in sets if other >= load), reverse=True)[SETS - 1]


def line_of(sets: list[tuple[float, int]]) -> tuple[int, Held] | None:
    """The line a session was trained for: of those with its heaviest held load, the one with most reps."""
    found = [(reps, h) for reps in LINES if (h := held(sets, reps))]
    top = max((h[0] for _, h in found), default=None)
    return next(((reps, h) for reps, h in reversed(found) if h[0] == top), None)


def _shown(at: date, value: Held) -> dict[str, Any]:
    return {"date": at.isoformat(), "load_kg": value[0] or None, "reps": value[1]}


def _row(rows: list[tuple[date, Held]], own: list[date], today: date) -> dict[str, Any]:
    """`rows`: every day with its held load; `own`: the days trained for this line."""
    best_at, best = rows[0]
    for at, value in rows:
        if value > best:
            best_at, best = at, value
    earlier = [value for at, value in rows if at <= today - BEFORE]
    since = sum(1 for at in own if at > best_at)
    days = (today - best_at).days
    return {
        "best": _shown(best_at, best),
        "before": _shown(today - BEFORE, max(earlier)) if earlier else None,
        "latest": _shown(own[-1], dict(rows)[own[-1]]),
        "sessions": len(own),
        "sessions_since_best": since,
        "days_since_best": days,
        "unchanged": since >= UNCHANGED_SESSIONS and days >= UNCHANGED_DAYS and (today - own[-1]).days < IN_USE_DAYS,
        "history": [_shown(at, value) for at, value in rows if at in set(own)],
    }


def lifts(workouts: list[Workout], exercises: Exercises, time_zone: str, now: datetime | None = None) -> dict[str, Any]:
    """Per exercise, one line per range of reps with a load, and one for the reps done without."""
    try:
        zone = ZoneInfo(time_zone)
    except (KeyError, ValueError):
        zone = ZoneInfo("UTC")
    today = (now or datetime.now(UTC)).astimezone(zone).date()
    names: dict[str, str | None] = {}
    days: dict[str, dict[date, list[dict[str, Any]]]] = {}
    for w in ordered(workouts):
        start = _instant(w.get("started_at"))
        if start is None:
            continue
        day = date.fromisoformat(_period_start(start, w.get("time_zone"), "day", zone))
        for e in w.get("exercises", []) if day <= today else []:
            ref = e.get("exercise") or {}
            key = str(ref.get("id", "")).lower()
            sets = [s for s in e.get("sets", []) if counted(s) and s.get("set_type") != "drop" and reps_of(s)]
            if key and sets and not is_cardio(e, exercises):
                names[key] = ref.get("name")
                days.setdefault(key, {}).setdefault(day, []).extend(sets)
    result = []
    for key, by_day in days.items():
        # Loads per hand and in total are different numbers: only those logged as in the last session count.
        loaded = [s for sets in by_day.values() for s in sets if s.get("load_kg")]
        mode = (loaded[-1].get("load_mode") or "total") if loaded else None
        weights: dict[date, list[tuple[float, int]]] = {}
        free: list[tuple[date, Held]] = []
        for day, sets in by_day.items():
            pairs = [
                (float(s["load_kg"]), reps_of(s) or 0)
                for s in sets
                if s.get("load_kg") and (s.get("load_mode") or "total") == mode
            ]
            if pairs:
                weights[day] = pairs
            if value := held([(0.0, reps_of(s) or 0) for s in sets if not s.get("load_kg")], 1):
                free.append((day, value))
        own = {day: line[0] for day, pairs in weights.items() if (line := line_of(pairs))}
        lines: list[dict[str, Any]] = []
        for reps in reversed(LINES):
            trained = [day for day, line in own.items() if line == reps]
            if not trained:
                continue
            rows = [(day, value) for day, pairs in weights.items() if (value := held(pairs, reps))]
            line = {"reps_from": reps, **_row(rows, trained, today)}
            # As much load for more reps is already told by the line above.
            if all(line["best"]["load_kg"] > other["best"]["load_kg"] for other in lines):
                lines.insert(0, line)
        body = _row(free, [day for day, _ in free], today) if free else None
        if lines or body:
            result.append(
                {
                    "exercise_id": key,
                    "exercise": names[key],
                    "load_mode": mode,
                    "last_date": max(by_day).isoformat(),
                    "lines": lines,
                    "bodyweight": body,
                }
            )
    result.sort(key=lambda r: r["exercise"] or "")
    return {"today": today.isoformat(), "sets": SETS, "exercises": result}


def compact(row: dict[str, Any]) -> dict[str, Any]:
    """A row of `lifts` without its points, for the assistant."""

    def short(line: dict[str, Any] | None) -> dict[str, Any] | None:
        return line and {k: v for k, v in line.items() if k != "history"}

    return {
        "load_mode": row["load_mode"],
        "lines": [short(x) for x in row["lines"]],
        "bodyweight": short(row["bodyweight"]),
    }
