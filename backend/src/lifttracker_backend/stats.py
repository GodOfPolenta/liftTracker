# SPDX-License-Identifier: AGPL-3.0-or-later
"""Aggregates over workout documents, as specified in docs/stats.md. Pure functions, no storage."""

from collections import defaultdict
from datetime import UTC, datetime, timedelta
from statistics import median
from typing import Any
from zoneinfo import ZoneInfo

E1RM_MAX_REPS = 12
RECORD_KINDS = ("max_load", "e1rm", "set_volume", "session_volume", "reps_at_load")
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
            }
        )
    return rows


def records(workouts: list[Workout]) -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]]]:
    """Current records per exercise, and every time one was set or beaten (oldest first)."""
    best: dict[str, dict[str, Any]] = {}
    events: list[dict[str, Any]] = []

    def beat(exercise: dict[str, Any], kind: str, key: str, value: float, w: Workout, reps: int | None = None) -> None:
        slot = best[exercise["id"]]["records"]
        previous = slot.get(key)
        if previous is not None and value <= previous["value"]:
            return
        entry = {"value": _r(value, 2), "workout_id": w.get("id"), "at": w.get("started_at")}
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
        gap = max(0, round((end - previous_end).total_seconds()))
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
        "after_last_set_s": max(0, round((ended - previous_end).total_seconds())) if ended else None,
        "longest": sorted(gaps[1:], key=lambda g: -g["since_previous_s"])[:5],
        "per_exercise": list(per_exercise.values()),
        "sets": gaps,
    }


def summary(w: Workout) -> dict[str, Any]:
    start, end = _instant(w.get("started_at")), _instant(w.get("ended_at"))
    sets = [s for e in w.get("exercises", []) for s in e.get("sets", []) if counted(s)]
    return {
        "workout_id": w.get("id"),
        "name": w.get("name"),
        "started_at": w.get("started_at"),
        "duration_s": round((end - start).total_seconds()) if start and end and end >= start else None,
        "exercises": sum(1 for e in w.get("exercises", []) if any(counted(s) for s in e.get("sets", []))),
        "sets": len(sets),
        "reps": sum(reps_of(s) or 0 for s in sets),
        "volume_kg": _r(sum(map(set_volume, sets))),
    }


def workout_stats(workouts: list[Workout], workout_id: str) -> dict[str, Any] | None:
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
        **summary(target),
        "records": [e for e in events if e["workout_id"] == target.get("id") and e["previous"] is not None],
        "first_time": sorted(
            {
                e["exercise"] or e["exercise_id"]
                for e in events
                if e["workout_id"] == target.get("id") and e["previous"] is None and e["kind"] == "session_volume"
            }
        ),
        "timing": timing(target),
        "previous_same_routine": summary(previous) if previous else None,
    }


def _period_start(instant: datetime, zone_name: str | None, group: str, fallback: ZoneInfo) -> str:
    try:
        zone = ZoneInfo(zone_name) if zone_name else fallback
    except (KeyError, ValueError):
        zone = fallback
    local = instant.astimezone(zone).date()
    first = local.replace(day=1) if group == "month" else local - timedelta(days=local.weekday())
    return first.isoformat()


def periods(
    workouts: list[Workout], exercises: dict[str, dict[str, Any]], group: str = "week", time_zone: str = "UTC"
) -> list[dict[str, Any]]:
    """Totals per calendar week (from Monday) or month, oldest first, with sets per muscle."""
    try:
        fallback = ZoneInfo(time_zone)
    except (KeyError, ValueError):
        fallback = ZoneInfo("UTC")
    buckets: dict[str, dict[str, Any]] = {}
    for w in ordered(workouts):
        start = _instant(w.get("started_at"))
        if start is None:
            continue
        key = _period_start(start, w.get("time_zone"), group, fallback)
        bucket = buckets.setdefault(
            key,
            {
                "start": key,
                "workouts": 0,
                "duration_s": 0,
                "sets": 0,
                "reps": 0,
                "volume_kg": 0.0,
                "sets_per_muscle": {},
            },
        )
        one = summary(w)
        bucket["workouts"] += 1
        bucket["duration_s"] += one["duration_s"] or 0
        bucket["sets"] += one["sets"]
        bucket["reps"] += one["reps"]
        bucket["volume_kg"] += one["volume_kg"] or 0
        for e in w.get("exercises", []):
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
