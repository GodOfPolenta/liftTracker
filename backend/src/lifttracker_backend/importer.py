# SPDX-License-Identifier: AGPL-3.0-or-later
"""One-off import of a workout history exported by another tracking app as CSV (docs/api.md, "Import")."""

import csv
import io
import re
import unicodedata
import uuid
from datetime import UTC, datetime
from typing import Any
from zoneinfo import ZoneInfo

from .import_aliases import ALIASES

NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "lifttracker:external-import")
BUILTIN_PREFIX = "lifttracker:exercise:free-exercise-db:"
REQUIRED = {"title", "start_time", "exercise_title", "set_index"}
SET_TYPES = {"normal": "normal", "warmup": "warmup", "warm_up": "warmup", "dropset": "drop", "drop": "drop"}
SET_TYPES["failure"] = "failure"
MONTHS = {
    name: number
    for number, names in enumerate(
        (
            "jan gen",
            "feb",
            "mar",
            "apr",
            "may mag",
            "jun giu",
            "jul lug",
            "aug ago",
            "sep set",
            "oct ott",
            "nov",
            "dec dic",
        ),
        start=1,
    )
    for name in names.split()
}
TEXT_DATE = re.compile(r"^(\d{1,2})\s+([^\W\d]{3})[^\W\d]*\.?\s+(\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$")
LB_TO_KG = 0.45359237
MILE_TO_M = 1609.344


class ImportFailed(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def norm(text: str) -> str:
    """Lower case, no accents, letters and digits only, single spaces."""
    plain = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", plain.lower()).split())


def _tokens(text: str) -> frozenset[str]:
    return frozenset(w[:-1] if len(w) > 3 and w.endswith("s") else w for w in norm(text).split())


def parse_instant(text: str, zone: ZoneInfo) -> datetime:
    """A local date and time as the export writes it ("29 Nov 2026, 18:30" or ISO), as an aware instant."""
    text = text.strip()
    match = TEXT_DATE.match(text)
    if match:
        day, month, year, hour, minute, second = match.groups()
        number = MONTHS.get(month.lower())
        if number is None:
            raise ValueError(f"unknown month in {text!r}")
        local = datetime(int(year), number, int(day), int(hour), int(minute), int(second or 0))
    else:
        local = datetime.fromisoformat(text)
    return local.replace(tzinfo=zone) if local.tzinfo is None else local


def _number(row: dict[str, str], *keys_and_factors: tuple[str, float]) -> float | None:
    for key, factor in keys_and_factors:
        raw = (row.get(key) or "").strip().replace(",", ".")
        if raw:
            try:
                return float(raw) * factor
            except ValueError:
                return None
    return None


def _note(text: str | None) -> str | None:
    text = (text or "").replace("\\r\\n", "\n").replace("\\n", "\n").strip()
    return text or None


def minute(instant: datetime) -> str:
    """The key two copies of the same workout share: its start, in UTC, to the minute."""
    return instant.astimezone(UTC).strftime("%Y-%m-%dT%H:%M")


class Matcher:
    """Finds the catalog exercise a title means: hand-made aliases, then the exact name, then the same words."""

    def __init__(self, exercises: dict[str, dict[str, Any]], user_id: str) -> None:
        self.exercises = exercises
        self.user_id = user_id
        self.by_ref = {e.get("source_ref"): e for e in exercises.values() if e.get("source_ref")}
        self.by_name: dict[str, dict[str, Any]] = {}
        by_tokens: dict[frozenset[str], list[dict[str, Any]]] = {}
        for exercise in exercises.values():
            for key in ("name_en", "name_it"):
                name = exercise.get(key)
                if isinstance(name, str) and name.strip():
                    self.by_name.setdefault(norm(name), exercise)
                    by_tokens.setdefault(_tokens(name), []).append(exercise)
        self.by_tokens = {k: v[0] for k, v in by_tokens.items() if len({e["id"] for e in v}) == 1}

    def find(self, title: str) -> dict[str, Any] | None:
        key = norm(title)
        alias = self.by_ref.get(ALIASES.get(key, ""))
        return alias or self.by_name.get(key) or self.by_tokens.get(_tokens(title))

    def custom(self, title: str, tracking_type: str, now: str) -> dict[str, Any]:
        return {
            "id": str(uuid.uuid5(NAMESPACE, f"exercise:{self.user_id}:{norm(title)}")),
            "source": "custom",
            "source_ref": None,
            "name_en": title,
            "name_it": None,
            "equipment_kinds": [],
            "primary_muscles": [],
            "secondary_muscles": [],
            "category": "cardio" if tracking_type == "distance" else "strength",
            "tracking_type": tracking_type,
            "unilateral": False,
            "default_load_mode": "total",
            "vbt_capable": False,
            "media_ref": None,
            "archived": False,
            "updated_at": now,
        }


def _tracking(sets: list[dict[str, Any]]) -> str:
    has = {k for s in sets for k in ("load_kg", "reps", "duration_s", "distance_m") if s.get(k) is not None}
    if "distance_m" in has:
        return "weight_distance" if "load_kg" in has else "distance"
    if "duration_s" in has and "reps" not in has:
        return "weight_duration" if "load_kg" in has else "duration"
    return "weight_reps" if "load_kg" in has else "reps_only"


def read_csv(
    text: str, time_zone: str, user_id: str, exercises: dict[str, dict[str, Any]], now: str
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    """Returns the workout documents, the custom exercises they need, and a report for the user."""
    try:
        zone = ZoneInfo(time_zone)
    except (KeyError, ValueError) as e:
        raise ImportFailed("invalid_time_zone", f"unknown time zone {time_zone!r}") from e
    reader = csv.DictReader(io.StringIO(text))
    reader.fieldnames = [(name or "").strip().lower() for name in (reader.fieldnames or [])]
    if not set(reader.fieldnames) >= REQUIRED:
        raise ImportFailed(
            "unsupported_file", "expected a CSV with the columns title, start_time, exercise_title and set_index"
        )

    matcher = Matcher(exercises, user_id)
    workouts: dict[tuple[str, str], dict[str, Any]] = {}
    skipped = 0
    for row in reader:
        title = (row.get("title") or "").strip()
        exercise_title = (row.get("exercise_title") or "").strip()
        try:
            started = parse_instant(row.get("start_time") or "", zone)
            ended = parse_instant(row["end_time"], zone) if (row.get("end_time") or "").strip() else None
        except ValueError:
            skipped += 1
            continue
        if not exercise_title:
            skipped += 1
            continue
        key = (title, minute(started))
        workout = workouts.get(key)
        if workout is None:
            workout_id = str(uuid.uuid5(NAMESPACE, f"csv:{user_id}:{key[1]}:{title}"))
            workout = workouts[key] = {
                "schema": "lifttracker.workout/1",
                "id": workout_id,
                "name": title or "Workout",
                "started_at": started.isoformat(),
                "ended_at": ended.isoformat() if ended and ended >= started else None,
                "time_zone": time_zone,
                "notes": _note(row.get("description")),
                "source": "import",
                "app_version": None,
                "updated_at": now,
                "exercises": [],
                "recordings": [],
            }
        entries = workout["exercises"]
        if not entries or entries[-1]["_title"] != exercise_title:
            position = len(entries) + 1
            group = (row.get("superset_id") or "").strip()
            entries.append(
                {
                    "id": str(uuid.uuid5(NAMESPACE, f"{workout['id']}:e{position}")),
                    "position": position,
                    "_title": exercise_title,
                    "superset_group": int(group) if group.isdigit() else None,
                    "notes": _note(row.get("exercise_notes")),
                    "sets": [],
                }
            )
        entry = entries[-1]
        position = len(entry["sets"]) + 1
        load = _number(row, ("weight_kg", 1), ("weight_lbs", LB_TO_KG))
        reps = _number(row, ("reps", 1))
        entry["sets"].append(
            {
                "id": str(uuid.uuid5(NAMESPACE, f"{entry['id']}:s{position}")),
                "position": position,
                "set_type": SET_TYPES.get((row.get("set_type") or "").strip().lower(), "normal"),
                "load_kg": round(load, 3) if load else None,
                "load_mode": "total",
                "reps": int(reps) if reps is not None else None,
                "reps_left": None,
                "reps_right": None,
                "rpe": _number(row, ("rpe", 1)),
                "duration_s": _number(row, ("duration_seconds", 1)),
                "distance_m": _number(row, ("distance_km", 1000), ("distance_miles", MILE_TO_M)),
                "completed": True,
                "started_at": None,
                "ended_at": None,
                "origin": "manual",
                "sensor_config": None,
            }
        )

    by_title: dict[str, list[dict[str, Any]]] = {}
    for workout in workouts.values():
        for entry in workout["exercises"]:
            by_title.setdefault(entry["_title"], []).extend(entry["sets"])
    customs: list[dict[str, Any]] = []
    chosen: dict[str, tuple[dict[str, Any], bool]] = {}
    for title, sets in by_title.items():
        match = matcher.find(title)
        if match is None:
            match = matcher.custom(title, _tracking(sets), now)
            if match["id"] not in exercises:
                customs.append(match)
            else:
                match = exercises[match["id"]]
        chosen[title] = (match, match.get("source") != "custom")
    for workout in workouts.values():
        for entry in workout["exercises"]:
            title = entry.pop("_title")
            exercise, builtin = chosen[title]
            entry["exercise"] = {
                "id": exercise["id"],
                "name": exercise["name_en"],
                "source": "builtin" if builtin else "custom",
                "source_ref": exercise.get("source_ref"),
                "name_it": exercise.get("name_it"),
            }

    documents = sorted(workouts.values(), key=lambda w: w["started_at"])
    starts = sorted(parse_instant(w["started_at"], zone) for w in documents)
    report = {
        "workouts": len(documents),
        "sets": sum(len(e["sets"]) for w in documents for e in w["exercises"]),
        "first_started_at": starts[0].isoformat() if starts else None,
        "last_started_at": starts[-1].isoformat() if starts else None,
        "skipped_rows": skipped,
        "exercises": sorted(
            (
                {
                    "title": title,
                    "sets": len(by_title[title]),
                    "exercise_id": exercise["id"],
                    "name": exercise["name_en"],
                    "matched": builtin,
                }
                for title, (exercise, builtin) in chosen.items()
            ),
            key=lambda e: (e["matched"], e["title"].lower()),
        ),
    }
    return documents, customs, report


def plan(
    text: str,
    time_zone: str,
    user_id: str,
    exercises: dict[str, dict[str, Any]],
    now: str,
    present_starts: list[str],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    """What importing the file would add: the workouts not yet there (by start minute), the custom
    exercises those need, and the report."""
    documents, customs, report = read_csv(text, time_zone, user_id, exercises, now)
    present = {minute(datetime.fromisoformat(started)) for started in present_starts}
    new = [d for d in documents if minute(datetime.fromisoformat(d["started_at"])) not in present]
    used = {e["exercise"]["id"] for d in new for e in d["exercises"]}
    report |= {"new": len(new), "already_present": len(documents) - len(new)}
    return new, [c for c in customs if c["id"] in used], report
