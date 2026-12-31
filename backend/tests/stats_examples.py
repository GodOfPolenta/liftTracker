# SPDX-License-Identifier: AGPL-3.0-or-later
"""Examples for the rules of docs/stats.md, checked here and by the web app, which has the same rules for use
without a server. Invented workouts with a fixed seed; run this file to write the examples again."""

import json
import random
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from lifttracker_backend import activity, lifts, progress, stats

FILE = Path(__file__).parents[2] / "web" / "src" / "lib" / "stats-examples.json"
NOW = datetime(2026, 11, 18, 21, 30, tzinfo=UTC)
WEEKS = (0, 4, 12, 26)


def identifier(kind: int, number: int) -> str:
    return f"0192f3a4-0000-7000-8000-{kind:04d}{number:08d}"


def an_exercise(number: int, name: str, primary: list[str], secondary: list[str], **more: Any) -> dict[str, Any]:
    base = {
        "id": identifier(1, number),
        "source": "custom",
        "name_en": name,
        "equipment_kinds": [],
        "category": "strength",
    }
    base |= {"tracking_type": "weight_reps", "default_load_mode": "total"}
    return base | {"primary_muscles": primary, "secondary_muscles": secondary} | more


EXERCISES = [
    an_exercise(1, "Bench", ["chest"], ["triceps", "shoulders"]),
    an_exercise(2, "Squat", ["quadriceps"], ["glutes", "hamstrings", "calves"]),
    an_exercise(3, "Curl", ["biceps"], ["forearms"], default_load_mode="per_hand"),
    an_exercise(4, "Pull-up", ["lats"], ["biceps"], tracking_type="reps_only"),
    an_exercise(5, "Row", ["middle back"], ["biceps"], default_load_mode="per_side"),
    an_exercise(6, "Walk", ["calves"], [], tracking_type="distance", category="cardio"),
    an_exercise(7, "Plank", ["abdominals"], [], tracking_type="duration"),
]


def workouts(seed: int) -> list[dict[str, Any]]:
    """Two years with regular months, breaks, changes of the clock, workouts past midnight and trips."""
    rnd = random.Random(seed)  # noqa: S311
    out: list[dict[str, Any]] = []
    day, end = datetime(2025, 1, 7), datetime(2026, 11, 18)
    level = {e["id"]: rnd.choice([20, 42.5, 61.25, 80]) for e in EXERCISES}
    while day <= end:
        place = rnd.choices(["Europe/Rome", "America/New_York", None, "Nowhere/Land"], [20, 2, 2, 1])[0]
        zone = ZoneInfo(place if place and "Land" not in place else "Europe/Rome")
        begun = day.replace(hour=rnd.choice([7, 18, 21, 23, 0]), minute=rnd.randrange(60), tzinfo=zone)
        exercises = []
        for position, exercise in enumerate(rnd.sample(EXERCISES, rnd.randint(1, 5)), 1):
            kind = exercise["tracking_type"]
            level[exercise["id"]] *= rnd.choice([1, 1, 1.01, 1.025, 0.995])
            load = round(level[exercise["id"]] / 1.25) * 1.25 if rnd.random() < 0.8 else round(level[exercise["id"]], 2)
            mode = exercise["default_load_mode"] if rnd.random() < 0.95 else rnd.choice(["total", "per_hand", None])
            reps = rnd.choice([1, 3, 5, 5, 8, 8, 10, 12, 15])
            sets = []
            for number in range(1, rnd.randint(2, 6)):
                s: dict[str, Any] = {
                    "id": identifier(3, len(out) * 100 + position * 10 + number),
                    "position": number,
                    "set_type": rnd.choices(["normal", "warmup", "drop", "failure"], [12, 2, 1, 1])[0],
                    "completed": rnd.random() < 0.93,
                    "load_kg": None,
                    "load_mode": None,
                    "reps": None,
                }
                if kind == "distance":
                    s |= {"duration_s": rnd.randrange(200, 2400), "distance_m": rnd.randrange(300, 4000)}
                elif kind == "duration":
                    s |= {"duration_s": rnd.randrange(20, 90)}
                else:
                    done = max(1, reps + rnd.choice([-2, -1, 0, 0, 0, 1]))
                    s |= {"reps": done}
                    if kind == "weight_reps" or rnd.random() < 0.2:
                        s |= {"load_kg": load, "load_mode": mode}
                    if exercise["name_en"] == "Curl" and rnd.random() < 0.4:
                        s |= {"reps_left": done, "reps_right": done + rnd.randint(0, 2)}
                sets.append(s)
            ref = {"id": exercise["id"], "name": exercise["name_en"], "source": "custom"}
            exercises.append(
                {"id": identifier(4, len(out) * 10 + position), "position": position, "exercise": ref, "sets": sets}
            )
        length = timedelta(seconds=rnd.randrange(1500, 6000))
        held = [(300, 500), (900, 1400 if len(out) % 8 else None)] if len(out) % 4 == 0 else []
        clock = [(begun + timedelta(seconds=a), b and begun + timedelta(seconds=b)) for a, b in held]
        out.append(
            {
                "id": identifier(2, len(out) + 1),
                "name": "Workout",
                "started_at": begun.isoformat(),
                "ended_at": (begun.astimezone(UTC) + length).isoformat(),
                "time_zone": place,
                "routine_id": rnd.choice([None, identifier(5, 1), identifier(5, 2)]),
                "exercises": exercises,
                "pauses": [{"started_at": a.isoformat(), "ended_at": b and b.isoformat()} for a, b in clock],
            }
        )
        day += timedelta(days=rnd.choices([0, 1, 2, 3, 5, 30], [1, 4, 10, 8, 3, 0.7])[0])
    return out


def answers(history: list[dict[str, Any]]) -> dict[str, Any]:
    """What the app shows of the rules; the rest of the server's answers is left out."""
    exercises, zone = {e["id"]: e for e in EXERCISES}, "Europe/Rome"
    best, events = stats.records(history)

    def of_workout(workout_id: str) -> dict[str, Any]:
        found = stats.workout_stats(history, workout_id, exercises) or {}
        before = found["previous_same_routine"]
        shown = ("duration_s", "sets", "reps", "volume_kg")
        return {
            "records": found["records"],
            "previous_same_routine": before and {k: before[k] for k in shown},
        }

    return {
        "sessions": {e: stats.exercise_sessions(history, e) for e in best},
        "records": {e: entry["records"] for e, entry in best.items()},
        "events": events,
        "workouts": {w["id"]: of_workout(w["id"]) for w in history[-12:]},
        "days": stats.periods(history, exercises, "day", zone),
        "weeks": stats.periods(history, exercises, "week", zone),
        "activity": activity.activity(history, [], [], exercises, zone, NOW),
        "lifts": lifts.lifts(history, exercises, zone, NOW),
        "progress": {str(n): progress.overview(history, [], exercises, n, zone, NOW) for n in WEEKS},
    }


def examples() -> dict[str, Any]:
    history = workouts(3)
    return {"now": NOW.isoformat(), "exercises": EXERCISES, "workouts": history, "answers": answers(history)}


if __name__ == "__main__":
    FILE.write_text(json.dumps(examples(), separators=(",", ":")) + "\n", encoding="utf-8")
