# SPDX-License-Identifier: AGPL-3.0-or-later
"""Routine validation (docs/mcp.md, "Implemented in backend 0.3")."""

from typing import Any

from . import loads

LOAD_MODES = ("total", "per_hand", "per_side")
DUMBBELL_KINDS = {"fixed_weight", "dumbbell_handle", "adjustable_dumbbell"}


def _entry(code: str, key: Any, set_index: int | None, message: str, suggested: list[float] | None = None) -> dict:
    return {
        "code": code,
        "exercise_key": key,
        "set_index": set_index,
        "message": message,
        "suggested_load_kg": suggested,
    }


def validate_routine(content: Any, exercises: dict[str, dict[str, Any]], gym: dict[str, Any] | None) -> dict[str, Any]:
    errors: list[dict] = []
    warnings: list[dict] = []
    if not isinstance(content, dict) or not isinstance(content.get("exercises"), list):
        return {
            "ok": False,
            "errors": [_entry("invalid_content", None, None, "content.exercises must be a list")],
            "warnings": [],
        }
    gym_kinds = {e.get("kind") for e in gym.get("equipment", [])} if gym else set()
    bar_totals = loads.barbell_totals(gym) if gym else []
    hand_loads = loads.dumbbell_loads(gym) if gym else []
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
        if gym and kinds and not kinds & gym_kinds:
            warnings.append(_entry("equipment_missing", key, None, f"{name} needs {sorted(kinds)}, not in the gym"))
        sets = item.get("sets")
        if not isinstance(sets, list):
            errors.append(_entry("invalid_content", key, None, "sets must be a list"))
            continue
        for index, s in enumerate(sets):
            load = s.get("load_kg") if isinstance(s, dict) else None
            if not isinstance(s, dict):
                errors.append(_entry("invalid_content", key, index, "every set must be an object"))
                continue
            if load is None:
                continue
            mode = s.get("load_mode")
            if not isinstance(load, int | float) or isinstance(load, bool) or load < 0:
                errors.append(_entry("invalid_load", key, index, "load_kg must be a number >= 0"))
                continue
            if mode not in LOAD_MODES:
                errors.append(_entry("load_mode_missing", key, index, "load_mode is required when load_kg is set"))
                continue
            if not gym or load == 0:
                continue
            if "barbell" in kinds and mode == "total":
                options, what = bar_totals, "the gym's bars and plates"
            elif kinds & DUMBBELL_KINDS and mode == "per_hand":
                options, what = hand_loads, "the gym's dumbbells"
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
    return {"ok": not errors, "errors": errors, "warnings": warnings}
