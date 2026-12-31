# SPDX-License-Identifier: AGPL-3.0-or-later
"""Aggregates over workout documents, as specified in docs/stats.md. Pure functions, no storage."""

from collections import defaultdict
from datetime import UTC, datetime, timedelta
from statistics import median
from typing import Any
from zoneinfo import ZoneInfo

E1RM_MAX_REPS = 12
Exercises = dict[str, dict[str, Any]]
RECORD_KINDS = ("max_load", "e1rm", "set_volume", "session_volume", "reps_at_load")
MAX_PAUSES = 200
Workout = dict[str, Any]


def _instant(value: Any) -> datetime | None:
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def counted(s: dict[str, Any]) -> bool:
    """Sets that count for records and volume: completed, not warm-ups."""
    return bool(s.get("completed")) and s.get("set_type") != "warmup"


def is_cardio(entry: dict[str, Any], exercises: Exercises) -> bool:
    """Whether an exercise of a workout is cardio: by its catalog entry, or because a cardio machine recorded it."""
    known = exercises.get(str((entry.get("exercise") or {}).get("id", "")).lower()) or {}
    if known.get("category") == "cardio" or known.get("tracking_type") == "distance":
        return True
    return any(s.get("cardio_session_id") for s in entry.get("sets", []))


def cardio_part(w: Workout, exercises: Exercises) -> dict[str, Any] | None:
    """Time and distance of the cardio in a workout; `only` when nothing else was done in it."""
    done = [e for e in w.get("exercises", []) if any(s.get("completed") for s in e.get("sets", []))]
    entries = [e for e in done if is_cardio(e, exercises)]
    if not entries:
        return None
    sets = [s for e in entries for s in e.get("sets", []) if s.get("completed")]
    only = len(entries) == len(done)
    seconds = sum(s.get("duration_s") or 0 for s in sets)
    if not seconds and only:
        seconds = _duration(w) or 0
    return {
        "only": only,
        "duration_s": round(seconds),
        "distance_m": round(sum(s.get("distance_m") or 0 for s in sets)),
    }


def separate_sessions(workouts: list[Workout], cardio: list[Workout], exercises: Exercises) -> list[Workout]:
    """Recorded cardio sessions that no workout already holds: neither linked to a set, nor at the time of a
    workout of cardio only."""
    linked = {
        str(s["cardio_session_id"]).lower()
        for w in workouts
        for e in w.get("exercises", [])
        for s in e.get("sets", [])
        if s.get("cardio_session_id")
    }
    spans = [_span(w) for w in workouts if (cardio_part(w, exercises) or {}).get("only")]

    def logged(session: Workout) -> bool:
        own = _span(session)
        return own is not None and any(s is not None and own[0] < s[1] and s[0] < own[1] for s in spans)

    return [c for c in cardio if str(c.get("id", "")).lower() not in linked and not logged(c)]


def reps_of(s: dict[str, Any]) -> int | None:
    if s.get("reps") is not None:
        return int(s["reps"])
    sides = [s.get("reps_left"), s.get("reps_right")]
    return int(min(x for x in sides if x is not None)) if any(x is not None for x in sides) else None


def set_volume(s: dict[str, Any]) -> float:
    reps, load = reps_of(s), s.get("load_kg")
    if not counted(s) or not load or not reps:
        return 0.0
    mode = s.get("load_mode", "total")
    left, right = s.get("reps_left"), s.get("reps_right")
    if left is not None or right is not None:
        # Per side, every rep moves one hand's load: a per-hand load is not doubled.
        return float(load) * (2 if mode == "per_side" else 1) * (int(left or 0) + int(right or 0))
    return float(load) * (1 if mode == "total" else 2) * reps


def set_e1rm(s: dict[str, Any]) -> float | None:
    reps, load = reps_of(s), s.get("load_kg")
    if not counted(s) or not load or load <= 0 or not reps or not 1 <= reps <= E1RM_MAX_REPS:
        return None
    return float(load) if reps == 1 else float(load) * (1 + reps / 30)


def _r(value: float | None, digits: int = 1) -> float | None:
    return None if value is None else round(value, digits)


def ordered(workouts: list[Workout]) -> list[Workout]:
    return sorted(workouts, key=lambda w: _instant(w.get("started_at")) or datetime.min.replace(tzinfo=UTC))


def exercise_sessions(workouts: list[Workout], exercise_id: str) -> list[dict[str, Any]]:
    """One row per workout in which the exercise has counted sets, oldest first."""
    rows = []
    for w in ordered(workouts):
        sets = [
            s
            for e in w.get("exercises", [])
            if str((e.get("exercise") or {}).get("id", "")).lower() == exercise_id
            for s in e.get("sets", [])
            if counted(s)
        ]
        if not sets:
            continue
        loads = [float(s["load_kg"]) for s in sets if s.get("load_kg")]
        e1rms = [v for v in map(set_e1rm, sets) if v is not None]
        rows.append(
            {
                "workout_id": w.get("id"),
                "started_at": w.get("started_at"),
                "sets": len(sets),
                "reps": sum(reps_of(s) or 0 for s in sets),
                "max_load_kg": max(loads) if loads else None,
                "e1rm_kg": _r(max(e1rms)) if e1rms else None,
                "volume_kg": _r(sum(map(set_volume, sets))),
                "duration_s": round(sum(s.get("duration_s") or 0 for s in sets)) or None,
                "distance_m": round(sum(s.get("distance_m") or 0 for s in sets)) or None,
            }
        )
    return rows


def records(workouts: list[Workout]) -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]]]:
    """Current records per exercise, and every time one was set or beaten (oldest first)."""
    best: dict[str, dict[str, Any]] = {}
    events: list[dict[str, Any]] = []

    def beat(exercise: dict[str, Any], kind: str, key: str, value: float, w: Workout, reps: int | None = None) -> None:
        # Rounded before the comparison: 33.333 repeated must not beat its own 33.33.
        value = round(value, 2)
        slot = best[exercise["id"]]["records"]
        previous = slot.get(key)
        if previous is not None and value <= previous["value"]:
            return
        entry = {"value": value, "workout_id": w.get("id"), "at": w.get("started_at")}
        if reps is not None and kind != "reps_at_load":
            entry["reps"] = reps
        slot[key] = entry
        event = {
            "exercise_id": exercise["id"],
            "exercise": exercise.get("name"),
            "kind": kind,
            "value": entry["value"],
            "previous": previous["value"] if previous else None,
            "workout_id": w.get("id"),
            "at": w.get("started_at"),
        }
        if kind == "reps_at_load":
            event["load_kg"] = float(key.split(":", 1)[1])
        elif reps is not None:
            event["reps"] = reps
        events.append(event)

    for w in ordered(workouts):
        session: dict[str, float] = defaultdict(float)
        refs: dict[str, dict[str, Any]] = {}
        for e in w.get("exercises", []):
            ref = e.get("exercise") or {}
            exercise_id = str(ref.get("id", "")).lower()
            if not exercise_id:
                continue
            exercise = {"id": exercise_id, "name": ref.get("name")}
            refs[exercise_id] = exercise
            best.setdefault(exercise_id, {"exercise_id": exercise_id, "exercise": ref.get("name"), "records": {}})
            for s in sorted(e.get("sets", []), key=lambda s: s.get("position", 0)):
                reps, load = reps_of(s), s.get("load_kg")
                if not counted(s) or not reps:
                    continue
                if load and load > 0:
                    beat(exercise, "max_load", "max_load", float(load), w, reps)
                    beat(exercise, "reps_at_load", f"reps_at_load:{float(load):g}", reps, w)
                    estimate = set_e1rm(s)
                    if estimate is not None:
                        beat(exercise, "e1rm", "e1rm", estimate, w, reps)
                volume = set_volume(s)
                if volume:
                    beat(exercise, "set_volume", "set_volume", volume, w, reps)
                    session[exercise_id] += volume
        for exercise_id, volume in session.items():
            beat(refs[exercise_id], "session_volume", "session_volume", volume, w)

    for entry in best.values():
        slot = entry["records"]
        at_load = {k.split(":", 1)[1]: slot.pop(k) for k in [k for k in slot if k.startswith("reps_at_load:")]}
        slot["reps_at_load"] = dict(sorted(at_load.items(), key=lambda kv: float(kv[0])))
    return best, events


def pauses(w: Workout) -> list[tuple[datetime, datetime]]:
    """When the workout was on hold; a pause without an end lasts until the end of the workout."""
    found = [
        (_instant(p.get("started_at")), _instant(p.get("ended_at") or w.get("ended_at"))) for p in w.get("pauses") or []
    ]
    return [(start, end) for start, end in found if start and end and end > start]


def pauses_problem(value: Any) -> str | None:
    """Why `pauses` of a workout document cannot be stored, or None."""
    if value is None:
        return None
    if not isinstance(value, list) or len(value) > MAX_PAUSES or not all(isinstance(p, dict) for p in value):
        return f"pauses must be a list of at most {MAX_PAUSES} pauses"
    previous = None
    for i, p in enumerate(value):
        start, end = _instant(p.get("started_at")), _instant(p.get("ended_at"))
        running = p.get("ended_at") is None and i == len(value) - 1
        if start is None or (end is None and not running) or (end and end < start) or (previous and start < previous):
            return "pauses need started_at and ended_at, in order; only the last one can be without its end"
        previous = end
    return None


def _paused_s(w: Workout, start: datetime, end: datetime) -> float:
    """Seconds in pause between two instants."""
    return sum(max(0.0, (min(b, end) - max(a, start)).total_seconds()) for a, b in pauses(w))


def timing(w: Workout) -> dict[str, Any] | None:
    """Where the time of a session went, from the end time of each set. None when no set has one."""
    rows = sorted(
        (
            (_instant(s.get("ended_at")), _instant(s.get("started_at")), e, s)
            for e in w.get("exercises", [])
            for s in e.get("sets", [])
            if s.get("completed") and _instant(s.get("ended_at"))
        ),
        key=lambda row: row[0],
    )
    start = _instant(w.get("started_at"))
    if not rows or start is None:
        return None
    gaps: list[dict[str, Any]] = []
    per_exercise: dict[str, dict[str, Any]] = {}
    previous_end, previous_entry, previous_rest = start, None, None
    for end, begun, e, s in rows:
        name = (e.get("exercise") or {}).get("name")
        gap = max(0, round((end - previous_end).total_seconds() - _paused_s(w, previous_end, end)))
        changeover = previous_entry is not None and previous_entry != e.get("id")
        kind = "start" if previous_entry is None else "changeover" if changeover else "rest"
        row = {
            "exercise": name,
            "set": s.get("position"),
            "ended_at": s.get("ended_at"),
            "since_previous_s": gap,
            "kind": kind,
            "planned_rest_s": previous_rest if kind == "rest" else None,
        }
        if begun and begun <= end:
            row["set_duration_s"] = round((end - begun).total_seconds())
        gaps.append(row)
        bucket = per_exercise.setdefault(
            str(e.get("id")), {"exercise": name, "sets": 0, "rest_s": 0, "changeover_s": 0, "over_planned_s": 0}
        )
        bucket["sets"] += 1
        if kind == "rest":
            bucket["rest_s"] += gap
            if previous_rest:
                bucket["over_planned_s"] += max(0, gap - int(previous_rest))
        elif kind == "changeover":
            bucket["changeover_s"] += gap
        previous_end, previous_entry, previous_rest = end, e.get("id"), s.get("rest_planned_s")
    rests = [g["since_previous_s"] for g in gaps if g["kind"] == "rest"]
    changes = [g["since_previous_s"] for g in gaps if g["kind"] == "changeover"]
    ended = _instant(w.get("ended_at"))
    return {
        "sets_timed": len(rows),
        "before_first_set_s": gaps[0]["since_previous_s"],
        "rest_total_s": sum(rests),
        "rest_median_s": round(median(rests)) if rests else None,
        "rest_over_planned_s": sum(b["over_planned_s"] for b in per_exercise.values()),
        "changeover_total_s": sum(changes),
        "changeover_median_s": round(median(changes)) if changes else None,
        "after_last_set_s": max(0, round((ended - previous_end).total_seconds() - _paused_s(w, previous_end, ended)))
        if ended
        else None,
        "longest": sorted(gaps[1:], key=lambda g: -g["since_previous_s"])[:5],
        "per_exercise": list(per_exercise.values()),
        "sets": gaps,
    }


def _span(w: Workout) -> tuple[datetime, datetime] | None:
    start, end = _instant(w.get("started_at")), _instant(w.get("ended_at"))
    return (start, end) if start and end and end >= start else None


def _duration(w: Workout) -> int | None:
    """Seconds from the start to the end, without the pauses."""
    span = _span(w)
    return round((span[1] - span[0]).total_seconds() - _paused_s(w, *span)) if span else None


def summary(w: Workout, exercises: Exercises) -> dict[str, Any]:
    """Totals of a workout; cardio is in the duration only, and in `cardio`."""
    lifted = [e for e in w.get("exercises", []) if not is_cardio(e, exercises)]
    sets = [s for e in lifted for s in e.get("sets", []) if counted(s)]
    return {
        "workout_id": w.get("id"),
        "name": w.get("name"),
        "started_at": w.get("started_at"),
        "duration_s": _duration(w),
        "paused_s": round(_paused_s(w, *span)) if (span := _span(w)) else 0,
        "exercises": sum(1 for e in w.get("exercises", []) if any(counted(s) for s in e.get("sets", []))),
        "sets": len(sets),
        "reps": sum(reps_of(s) or 0 for s in sets),
        "volume_kg": _r(sum(map(set_volume, sets))),
        "cardio": cardio_part(w, exercises),
    }


def workout_stats(workouts: list[Workout], workout_id: str, exercises: Exercises) -> dict[str, Any] | None:
    """Summary, timing, records set in it and the previous session of the same routine."""
    history = ordered(workouts)
    target = next((w for w in history if str(w.get("id", "")).lower() == workout_id), None)
    if target is None:
        return None
    _, events = records(history)
    before = history[: history.index(target)]
    routine = target.get("routine_id")
    previous = next((w for w in reversed(before) if routine and w.get("routine_id") == routine), None)
    return {
        **summary(target, exercises),
        "records": [e for e in events if e["workout_id"] == target.get("id") and e["previous"] is not None],
        "first_time": sorted(
            {
                e["exercise"] or e["exercise_id"]
                for e in events
                if e["workout_id"] == target.get("id") and e["previous"] is None and e["kind"] == "session_volume"
            }
        ),
        "timing": timing(target),
        "previous_same_routine": summary(previous, exercises) if previous else None,
    }


def _period_start(instant: datetime, zone_name: str | None, group: str, fallback: ZoneInfo) -> str:
    try:
        zone = ZoneInfo(zone_name) if zone_name else fallback
    except (KeyError, ValueError):
        zone = fallback
    local = instant.astimezone(zone).date()
    if group == "day":
        return local.isoformat()
    first = local.replace(day=1) if group == "month" else local - timedelta(days=local.weekday())
    return first.isoformat()


def periods(
    workouts: list[Workout],
    exercises: Exercises,
    group: str = "week",
    time_zone: str = "UTC",
    cardio: list[Workout] | None = None,
) -> list[dict[str, Any]]:
    """Totals per day, calendar week (from Monday) or month, oldest first: weights with sets per muscle, and cardio."""
    try:
        fallback = ZoneInfo(time_zone)
    except (KeyError, ValueError):
        fallback = ZoneInfo("UTC")
    buckets: dict[str, dict[str, Any]] = {}

    def bucket_of(doc: Workout) -> dict[str, Any] | None:
        start = _instant(doc.get("started_at"))
        if start is None:
            return None
        key = _period_start(start, doc.get("time_zone"), group, fallback)
        return buckets.setdefault(
            key,
            {
                "start": key,
                "workouts": 0,
                "duration_s": 0,
                "sets": 0,
                "reps": 0,
                "volume_kg": 0.0,
                "sets_per_muscle": {},
                "cardio_sessions": 0,
                "cardio_duration_s": 0,
                "cardio_distance_m": 0,
            },
        )

    def add_cardio(bucket: dict[str, Any], seconds: float | None, metres: float | None) -> None:
        bucket["cardio_sessions"] += 1
        bucket["cardio_duration_s"] += round(seconds or 0)
        bucket["cardio_distance_m"] += round(metres or 0)

    for session in separate_sessions(workouts, cardio or [], exercises):
        if (bucket := bucket_of(session)) is not None:
            totals = session.get("summary") or {}
            add_cardio(bucket, totals.get("duration_s"), totals.get("distance_m"))
    for w in ordered(workouts):
        if (bucket := bucket_of(w)) is None:
            continue
        one = summary(w, exercises)
        part = one["cardio"]
        if part:
            add_cardio(bucket, part["duration_s"], part["distance_m"])
            if part["only"]:
                continue
        bucket["workouts"] += 1
        bucket["duration_s"] += max(0, (one["duration_s"] or 0) - (part["duration_s"] if part else 0))
        bucket["sets"] += one["sets"]
        bucket["reps"] += one["reps"]
        bucket["volume_kg"] += one["volume_kg"] or 0
        for e in w.get("exercises", []):
            if is_cardio(e, exercises):
                continue
            known = exercises.get(str((e.get("exercise") or {}).get("id", "")).lower()) or {}
            done = sum(1 for s in e.get("sets", []) if counted(s))
            for muscle in known.get("primary_muscles") or []:
                bucket["sets_per_muscle"][muscle] = bucket["sets_per_muscle"].get(muscle, 0) + done
            for muscle in known.get("secondary_muscles") or []:
                bucket["sets_per_muscle"][muscle] = bucket["sets_per_muscle"].get(muscle, 0) + done / 2
    for bucket in buckets.values():
        bucket["volume_kg"] = _r(bucket["volume_kg"])
        bucket["sets_per_muscle"] = dict(sorted(bucket["sets_per_muscle"].items()))
    return [buckets[k] for k in sorted(buckets)]
