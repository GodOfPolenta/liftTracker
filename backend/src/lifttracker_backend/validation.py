# SPDX-License-Identifier: AGPL-3.0-or-later
"""Routine validation (docs/mcp.md, "Implemented in backend 0.3")."""

from typing import Any

from . import loads

LOAD_MODES = ("total", "per_hand", "per_side")
DUMBBELL_KINDS = {"fixed_weight", "dumbbell_handle", "adjustable_dumbbell"}
SET_TYPES = ("warmup", "normal", "drop", "failure")
SET_FIELDS = {"set_type", "reps_min", "reps_max", "load_kg", "load_mode", "duration_s", "distance_m", "rir", "rest_s"}
EXERCISE_FIELDS = {"key", "exercise_id", "superset_group", "rotation_group", "rest_s", "notes", "sets"}
EXERCISE_FIELDS |= {"estimated", "increase_kg"}


def _entry(code: str, key: Any, set_index: int | None, message: str, suggested: list[float] | None = None) -> dict:
    return {
        "code": code,
        "exercise_key": key,
        "set_index": set_index,
        "message": message,
        "suggested_load_kg": suggested,
    }


def _only_station(exercise: dict[str, Any], gym: dict[str, Any]) -> str | None:
    """The one station where this gym lets the exercise be done; None when there is a choice or no way to tell.

    The kinds of an exercise are alternatives, so one usable item without a station, elsewhere or
    owned more than once leaves the exercise free. "other" says nothing about what is needed.
    """
    kinds = set(exercise.get("equipment_kinds") or []) - {"other"}
    usable = [e for e in gym.get("equipment", []) if e.get("kind") in kinds]
    stations = {e.get("station_id") for e in usable}
    if len(stations) != 1 or any((e.get("quantity") or 1) > 1 for e in usable):
        return None
    return stations.pop()


def _shared_stations(content: dict[str, Any], exercises: dict[str, dict[str, Any]], gym: dict[str, Any]) -> list[dict]:
    """Exercises of one superset that need the same station: nobody can alternate them without a queue."""
    names = {s.get("id"): s.get("name") for s in gym.get("stations", [])}
    taken: dict[tuple[str, str], str] = {}
    warnings = []
    for item in content["exercises"]:
        group = item.get("superset_group") if isinstance(item, dict) else None
        exercise = None if group is None else exercises.get(str(item.get("exercise_id", "")).lower())
        station = _only_station(exercise, gym) if exercise else None
        if exercise is None or station is None:
            continue
        name = exercise.get("name_en")
        place = (str(group), station)
        if place in taken:
            message = f"{name} and {taken[place]} are in one superset but both need {names.get(station) or station}"
            warnings.append(_entry("same_station", item.get("key"), None, message))
        else:
            taken[place] = str(name)
    return warnings


def validate_routine(content: Any, exercises: dict[str, dict[str, Any]], gym: dict[str, Any] | None) -> dict[str, Any]:
    errors: list[dict] = []
    warnings: list[dict] = []
    if not isinstance(content, dict) or not isinstance(content.get("exercises"), list):
        return {
            "ok": False,
            "errors": [_entry("invalid_content", None, None, "content.exercises must be a list")],
            "warnings": [],
        }
    if not isinstance(content.get("once", False), bool):
        errors.append(_entry("invalid_content", None, None, "content.once must be true or false"))
    days = content.get("weekdays", [])
    if not isinstance(days, list) or any(type(d) is not int or not 1 <= d <= 7 for d in days):
        errors.append(_entry("invalid_content", None, None, "content.weekdays must be a list of 1 (Monday) to 7"))
    elif days and content.get("once") is True:
        errors.append(_entry("invalid_content", None, None, "a routine for one workout has no weekdays"))
    if gym and not gym.get("equipment"):
        message = f"{gym.get('name')} has no equipment written down: exercises and loads were not checked"
        warnings.append(_entry("equipment_unknown", None, None, message))
        gym = None
    gym_kinds = loads.kinds_in(gym) if gym else set()
    bar_totals = loads.barbell_totals(gym) if gym else []
    side_loads = loads.plate_side_loads(gym) if gym else []
    seen: set[Any] = set()
    for item in content["exercises"]:
        if not isinstance(item, dict):
            errors.append(_entry("invalid_content", None, None, "every exercise must be an object"))
            continue
        key = item.get("key")
        if not key or key in seen:
            errors.append(_entry("duplicate_key", key, None, "every exercise needs a unique key"))
        seen.add(key)
        exercise = exercises.get(str(item.get("exercise_id", "")).lower())
        if exercise is None:
            errors.append(_entry("unknown_exercise", key, None, f"no exercise with id {item.get('exercise_id')!r}"))
            continue
        kinds = set(exercise.get("equipment_kinds") or [])
        name = exercise.get("name_en")
        needed = loads.kinds_needed(exercise)
        if gym and needed and not needed & gym_kinds:
            warnings.append(_entry("equipment_missing", key, None, f"{name} needs {sorted(needed)}, not in the gym"))
        for field in sorted(set(item) - EXERCISE_FIELDS):
            warnings.append(
                _entry("unknown_field", key, None, f"{field!r} is not a field of a routine exercise: ignored")
            )
        if not isinstance(item.get("estimated", False), bool):
            errors.append(_entry("invalid_content", key, None, "estimated must be true or false"))
        increase = item.get("increase_kg")
        if increase is not None and (type(increase) not in (int, float) or not 0 <= increase <= 100):
            errors.append(_entry("invalid_content", key, None, "increase_kg must be a number from 0 (never) to 100"))
        sets = item.get("sets")
        if not isinstance(sets, list):
            errors.append(_entry("invalid_content", key, None, "sets must be a list"))
            continue
        for index, s in enumerate(sets):
            load = s.get("load_kg") if isinstance(s, dict) else None
            if not isinstance(s, dict):
                errors.append(_entry("invalid_content", key, index, "every set must be an object"))
                continue
            for field in sorted(set(s) - SET_FIELDS):
                warnings.append(
                    _entry("unknown_field", key, index, f"{field!r} is not a field of a routine set: ignored")
                )
            if s.get("set_type") not in SET_TYPES:
                errors.append(_entry("invalid_set_type", key, index, f"set_type must be one of {', '.join(SET_TYPES)}"))
            low, high = s.get("reps_min"), s.get("reps_max")
            if isinstance(low, int | float) and isinstance(high, int | float) and low > high:
                errors.append(_entry("invalid_reps", key, index, "reps_min is above reps_max"))
            if load is None:
                continue
            mode = s.get("load_mode")
            if not isinstance(load, int | float) or isinstance(load, bool) or load < 0:
                errors.append(_entry("invalid_load", key, index, "load_kg must be a number >= 0"))
                continue
            if mode not in LOAD_MODES:
                errors.append(_entry("load_mode_missing", key, index, "load_mode is required when load_kg is set"))
                continue
            # One weight held with two hands, as in a goblet squat, is a total.
            in_hands = kinds & DUMBBELL_KINDS and exercise.get("default_load_mode") != "total"
            if in_hands and "barbell" not in kinds and mode == "total" and load > 0:
                message = f"{name} uses dumbbells: give the load of one dumbbell with load_mode per_hand"
                warnings.append(_entry("load_mode_unusual", key, index, message))
            if not gym or load == 0:
                continue
            if "barbell" in kinds and mode == "total":
                options, what = bar_totals, "the gym's bars and plates"
            elif kinds & DUMBBELL_KINDS and mode == "per_hand":
                options, what = loads.loads_in_hand(gym, exercise), "the gym's dumbbells and kettlebells"
            elif mode == "per_side":
                options, what = side_loads, "the gym's plates"
            else:
                continue
            if options and not loads.has(options, load):
                errors.append(
                    _entry(
                        "load_not_achievable",
                        key,
                        index,
                        f"{load:g} kg ({mode}) for {name} cannot be made with {what}",
                        loads.nearest(options, load),
                    )
                )
    if gym:
        warnings.extend(_shared_stations(content, exercises, gym))
    return {"ok": not errors, "errors": errors, "warnings": warnings}
