# SPDX-License-Identifier: AGPL-3.0-or-later
"""What an AI coach needs (docs/mcp.md, "Implemented in backend 0.18"; docs/stats.md, "Progression").

Pure functions first, then CoachStore, which reads and writes the notes and comments.
"""

import copy
import itertools
import json
import math
import re
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from . import lifts, loads, stats
from .activity import activity
from .db import Database, Principal, now_iso
from .health import HealthStore
from .store import Store, StoreError
from .validation import DUMBBELL_KINDS

CATEGORIES = ("goal", "limitation", "preference", "principle", "decision", "other")
BASES = ("person", "coach", "to_confirm")
IN_USE = timedelta(weeks=4)
MAX_WORKOUT = timedelta(hours=4)
MAX_TREADMILL_MPS = 7.0  # 25 km/h
LEG_MUSCLES = {"quadriceps", "hamstrings", "glutes", "calves", "adductors", "abductors"}
NEAR = timedelta(hours=72)
MAX_TITLE = 120
MAX_BODY = 4000
MAX_NOTES = 200
PATCH_FIELDS = {"exercise_id", "rest_s", "notes", "superset_group", "rotation_group", "increase_kg", "sets"}
SET_FIELDS = {
    "set_type",
    "reps_min",
    "reps_max",
    "load_kg",
    "load_mode",
    "rir",
    "rpe",
    "duration_s",
    "distance_m",
    "rest_s",
}
PROFILE_FIELDS = (
    "birth_year",
    "sex",
    "height_m",
    "goals",
    "limitations",
    "weekly_availability",
    "external_activities",
    "preferences",
    "locale",
    "exercise_names",
    "unit_system",
)
Doc = dict[str, Any]


#: Catalog ids of exercises with two kettlebells (the same rule is in web/src/lib/plates.ts).
TWO_KETTLEBELLS = re.compile(r"^(Double|Alternating|Two-Arm)_|Two_Kettlebells|Seesaw|Thruster")


def _bad(message: str) -> StoreError:
    return StoreError("validation_failed", message)


# Progression.


def _assisted(exercise: Doc) -> bool:
    """The number of a machine that helps is the help: more of it is easier."""
    return any("assist" in str(exercise.get(k) or "").lower() for k in ("name_en", "name_it"))


def _working(sets: list[Doc]) -> list[Doc]:
    done = [s for s in sets if stats.counted(s) and s.get("set_type") != "drop"]
    return sorted(done, key=lambda s: s.get("position", 0))


def _sets_of(workout: Doc, exercise_id: str) -> list[Doc]:
    return [
        s
        for e in sorted(workout.get("exercises", []), key=lambda e: e.get("position", 0))
        if str((e.get("exercise") or {}).get("id", "")).lower() == exercise_id
        for s in _working(e.get("sets", []))
    ]


def next_load(
    gym: Doc | None, exercise: Doc, load_kg: float | None, load_mode: str | None, least: float = 0
) -> float | None:
    """The next heavier load the gym can make for the exercise, at least `least` more; None when nobody knows it."""
    if load_kg is None or _assisted(exercise):
        return None
    # Where the gym does not say, the smallest increase written in the routine is the only number there is.
    unknown = round(load_kg + least, 3) if least else None
    if gym is None:
        return unknown
    kinds = set(exercise.get("equipment_kinds") or [])
    if load_mode == "per_side":
        options = loads.plate_side_loads(gym)
    elif load_mode == "per_hand" and kinds & DUMBBELL_KINDS:
        options = loads.loads_in_hand(gym, exercise)
    elif load_mode == "total" and "barbell" in kinds:
        options = loads.barbell_totals(gym)
    elif load_mode == "total" and loads.kinds_needed(exercise) == {"kettlebell"}:
        # With two of them the load is written for both, or for one: the weights there are do not say it.
        two = TWO_KETTLEBELLS.search(str(exercise.get("source_ref") or ""))
        options = [] if two else loads.kettlebell_loads(gym)
    else:
        machines = [
            e.get("attributes") or {}
            for e in gym.get("equipment", [])
            if e.get("kind") in kinds & {"cable_stack", "machine"}
        ]
        steps = {m.get("increment_kg") for m in machines}
        step = steps.pop() if len(steps) == 1 else None
        if not isinstance(step, int | float) or step <= 0:
            return unknown
        tops = [m["max_kg"] for m in machines if isinstance(m.get("max_kg"), int | float)]
        more = step * max(1, math.ceil(least / step - loads.EPS))
        if tops and load_kg + more > max(tops) + loads.EPS:
            return None
        options = [load_kg + more]
    if not options:
        return unknown
    return next((round(v, 3) for v in options if v > load_kg + loads.EPS and v >= load_kg + least - loads.EPS), None)


def _bounds(planned: Doc) -> tuple[int | None, int | None]:
    low, high = planned.get("reps_min"), planned.get("reps_max")
    return (low if low is not None else high), (high if high is not None else low)


def _load_kept(sets: list[Doc], targets: list[Doc]) -> bool:
    """Whether no set was made lighter than the plan makes it, next to the heaviest one."""

    def shares(rows: list[Doc]) -> list[float]:
        loads_kg = [float(r.get("load_kg") or 0) for r in rows]
        top = max(loads_kg, default=0.0)
        return [load / top if top else 1.0 for load in loads_kg]

    wanted = shares(targets) if all(t.get("load_kg") for t in targets) else [1.0] * len(targets)
    # A plan that goes down by a few percent is rounded to the plates there are.
    return all(s >= w - 0.02 for s, w in zip(shares(sets[: len(targets)]), wanted, strict=False))


def progression(content: Doc, routine_id: str, workouts: list[Doc], exercises: dict[str, Doc], gym: Doc | None) -> list:
    """Per exercise of a routine: targets, the last three sessions and whether more load is due."""
    history = stats.ordered(workouts)
    rows = []
    for item in content.get("exercises", []):
        exercise_id = str(item.get("exercise_id", "")).lower()
        exercise = exercises.get(exercise_id) or {}
        increase = item.get("increase_kg")
        planned = [s for s in item.get("sets", []) if s.get("set_type") not in ("warmup", "drop")]
        done = [(w, sets) for w in history if (sets := _sets_of(w, exercise_id))]
        same = [(w, sets) for w, sets in done if str(w.get("routine_id") or "").lower() == routine_id]
        done = same or done
        latest = done[-1][1][: len(planned) or None] if done else []
        heaviest = max((s for s in latest if s.get("load_kg")), key=lambda s: s["load_kg"], default=None)
        load, mode = (heaviest["load_kg"], heaviest.get("load_mode")) if heaviest else (None, None)

        def reached(sets: list[Doc], targets: list[Doc] = planned) -> bool:
            return (
                len(sets) >= len(targets)
                and all((stats.reps_of(s) or 0) >= _bounds(p)[1] for s, p in zip(sets, targets, strict=False))
                and _load_kept(sets, targets)
            )

        def missed(sets: list[Doc], targets: list[Doc] = planned) -> bool:
            below = sum((stats.reps_of(s) or 0) < _bounds(p)[0] for s, p in zip(sets, targets, strict=False))
            return below * 2 >= len(targets)

        def heaviest_of(sets: list[Doc]) -> float:
            return max((float(s["load_kg"]) for s in sets if s.get("load_kg")), default=0.0)

        has_target = bool(planned) and all(_bounds(p)[1] is not None for p in planned)
        misses = 0
        for _, sets in reversed(done if has_target else []):
            if reached(sets) or not loads.has([heaviest_of(sets[: len(planned)])], load or 0.0):
                break
            misses += 1

        rises = 0
        tops = [heaviest_of(sets[: len(planned) or None]) for _, sets in done]
        for later, earlier in zip(reversed(tops), reversed(tops[:-1]), strict=False):
            if later <= earlier + loads.EPS or not earlier:
                break
            rises += 1

        if not has_target:
            status = "no_target"
        elif not done:
            status = "no_history"
        elif reached(done[-1][1]):
            status = "increase"
        elif len(done) >= 2 and missed(done[-1][1]) and missed(done[-2][1]):
            status = "too_heavy"
        else:
            status = "continue"
        rows.append(
            {
                "key": item.get("key"),
                "exercise_id": exercise_id,
                "exercise": exercise.get("name_en"),
                "status": status,
                "load_kg": load,
                "load_mode": mode,
                "next_load_kg": None if increase == 0 else next_load(gym, exercise, load, mode, increase or 0),
                **({"increase_kg": increase} if increase is not None else {}),
                "misses_at_load": misses,
                "increases_in_a_row": rises,
                "targets": [
                    {k: p.get(k) for k in ("reps_min", "reps_max", "load_kg", "duration_s") if p.get(k) is not None}
                    for p in planned
                ],
                "sessions": [
                    {
                        "workout_id": w.get("id"),
                        "started_at": w.get("started_at"),
                        "sets": [
                            {
                                k: v
                                for k, v in {
                                    "load_kg": s.get("load_kg"),
                                    "reps": stats.reps_of(s),
                                    "duration_s": s.get("duration_s"),
                                    "duration_left_s": s.get("duration_left_s"),
                                    "duration_right_s": s.get("duration_right_s"),
                                    "rpe": s.get("rpe"),
                                    "rir": s.get("rir"),
                                }.items()
                                if v is not None
                            }
                            for s in sets
                        ],
                    }
                    for w, sets in reversed(done[-3:])
                ],
            }
        )
    return rows


def compare_with_plan(workout: Doc, content: Doc, exercises: dict[str, Doc]) -> Doc:
    """What was planned next to what was done, per exercise: skipped, added, missing sets, other loads."""

    def done_sets(entries: list[Doc]) -> list[Doc]:
        sets = [s for e in entries for s in _working(e.get("sets", []))]
        keys = ("reps_prefilled", "load_kg", "load_mode", "rpe", "rir")
        keys += ("duration_s", "duration_left_s", "duration_right_s", "notes")
        return [{"reps": stats.reps_of(s)} | {k: s[k] for k in keys if s.get(k) is not None} for s in sets]

    entries = sorted(workout.get("exercises", []), key=lambda e: e.get("position", 0))
    used: set[int] = set()
    rows = []
    for item in content.get("exercises", []):
        exercise_id = str(item.get("exercise_id", "")).lower()
        mine = [
            i
            for i, e in enumerate(entries)
            if i not in used
            and (
                e.get("planned_key") == item.get("key")
                if e.get("planned_key")
                else str((e.get("exercise") or {}).get("id", "")).lower() == exercise_id
            )
        ]
        used |= set(mine)
        planned = [s for s in item.get("sets", []) if s.get("set_type") not in ("warmup", "drop")]
        done = done_sets([entries[i] for i in mine])
        pairs = list(zip(done, planned, strict=False))
        rows.append(
            {
                "key": item.get("key"),
                "exercise": (exercises.get(exercise_id) or {}).get("name_en"),
                "result": "skipped" if not done else "partial" if len(done) < len(planned) else "done",
                "planned": [
                    {k: p[k] for k in ("reps_min", "reps_max", "load_kg", "duration_s", "rir") if p.get(k) is not None}
                    for p in planned
                ],
                "done": done,
                "sets_below_range": sum(
                    1 for d, p in pairs if _bounds(p)[0] is not None and (d["reps"] or 0) < _bounds(p)[0]
                ),
                "sets_with_other_load": sum(
                    1
                    for d, p in pairs
                    if p.get("load_kg") is not None and not loads.has([p["load_kg"]], d.get("load_kg") or 0.0)
                ),
            }
        )
    added = [
        {"exercise": (e.get("exercise") or {}).get("name"), "done": sets}
        for i, e in enumerate(entries)
        if i not in used and (sets := done_sets([e]))
    ]
    return {"exercises": rows, "added": added}


def exercise_trends(workouts: list[Doc], since: datetime, held: dict[str, Doc]) -> list[Doc]:
    """Every exercise done since a date, with its best e1RM over the whole history and the loads held."""
    names: dict[str, str | None] = {}
    for w in stats.ordered(workouts):
        for e in w.get("exercises", []):
            ref = e.get("exercise") or {}
            if ref.get("id"):
                names[str(ref["id"]).lower()] = ref.get("name")
    rows = []
    for exercise_id, name in names.items():
        sessions = stats.exercise_sessions(workouts, exercise_id)
        recent = [s for s in sessions if (stats._instant(s["started_at"]) or since) >= since]
        if not recent:
            continue
        values = [s["e1rm_kg"] for s in sessions if s["e1rm_kg"] is not None]
        rows.append(
            {
                "exercise_id": exercise_id,
                "exercise": name,
                "sessions": len(recent),
                "last_done_at": recent[-1]["started_at"],
                "best_e1rm_kg": max(values) if values else None,
                "latest_e1rm_kg": values[-1] if values else None,
                "held": lifts.compact(held[exercise_id]) if exercise_id in held else None,
            }
        )
    return sorted(rows, key=lambda r: (-r["sessions"], r["exercise"] or ""))


def weekly(workouts: list[Doc], cardio: list[Doc], exercises: dict[str, Doc], weeks: int, now: datetime) -> list[Doc]:
    """The last calendar weeks, oldest first, empty ones included."""
    dated = [d for d in (*workouts, *cardio) if stats._instant(d.get("started_at"))]
    zone_name = max(dated, key=lambda d: stats._instant(d["started_at"])).get("time_zone") if dated else None
    try:
        zone = ZoneInfo(zone_name or "UTC")
    except (KeyError, ValueError):
        zone = ZoneInfo("UTC")
    totals = {p["start"]: p for p in stats.periods(workouts, exercises, "week", zone.key, cardio)}
    this_week = date.fromisoformat(stats._period_start(now, None, "week", zone))
    empty: Doc = {"workouts": 0, "duration_s": 0, "sets": 0, "reps": 0, "volume_kg": 0.0, "sets_per_muscle": {}}
    empty |= {"cardio_sessions": 0, "cardio_duration_s": 0, "cardio_distance_m": 0}
    rows: dict[str, Doc] = {}
    for back in range(weeks - 1, -1, -1):
        start = (this_week - timedelta(weeks=back)).isoformat()
        rows[start] = {"start": start, **copy.deepcopy(empty), **totals.get(start, {}), "partial": back == 0}
    return list(rows.values())


# Partial changes to a routine.


def apply_changes(content: Doc, changes: Any) -> Doc:
    """The routine content with `changes` applied in order (docs/mcp.md, "propose_routine_patch")."""
    if not isinstance(changes, list) or not changes:
        raise _bad("changes must be a list with at least one change")
    result = copy.deepcopy(content)
    items: list[Doc] = result.setdefault("exercises", [])
    # Every key there is or was here, and those that come with a change: a new one is none of them.
    new = [c["exercise"] for c in changes if isinstance(c, dict) and isinstance(c.get("exercise"), dict)]
    used = {str(e.get("key")) for e in [*items, *new]}

    def find(key: Any) -> int:
        index = next((i for i, e in enumerate(items) if e.get("key") == key), None)
        if index is None:
            raise _bad(f"no exercise with key {key!r}; the keys are {[e.get('key') for e in items]}")
        return index

    for number, change in enumerate(changes, 1):
        op = change.get("op") if isinstance(change, dict) else None
        if op == "set_load":
            item, load, only = items[find(change.get("key"))], change.get("load_kg"), change.get("from_load_kg")
            if not isinstance(load, int | float) or isinstance(load, bool) or load < 0:
                raise _bad(f"change {number}: load_kg must be a number >= 0")
            working = [s for s in item.get("sets", []) if s.get("set_type") != "warmup"]
            if only is None and len({s.get("load_kg") for s in working}) > 1:
                raise _bad(f"change {number}: the working sets have different loads, say which with from_load_kg")
            chosen = [
                s for s in working if only is None or (s.get("load_kg") is not None and loads.has([s["load_kg"]], only))
            ]
            if not chosen:
                raise _bad(f"change {number}: no working set to change")
            for one in chosen:
                one["load_kg"] = load
                if change.get("load_mode"):
                    one["load_mode"] = change["load_mode"]
        elif op == "update_set":
            sets, at, fields = items[find(change.get("key"))].get("sets") or [], change.get("set"), change.get("fields")
            if not isinstance(at, int) or isinstance(at, bool) or not 1 <= at <= len(sets):
                raise _bad(f"change {number}: set is the place in `sets`, warm-ups included, from 1 to {len(sets)}")
            if not isinstance(fields, dict) or not fields or not set(fields) <= SET_FIELDS:
                raise _bad(f"change {number}: fields must be some of {', '.join(sorted(SET_FIELDS))}")
            sets[at - 1] = {**sets[at - 1], **copy.deepcopy(fields)}
        elif op == "update":
            fields = change.get("fields")
            if not isinstance(fields, dict) or not fields or not set(fields) <= PATCH_FIELDS:
                raise _bad(f"change {number}: fields must be some of {', '.join(sorted(PATCH_FIELDS))}")
            items[find(change.get("key"))].update(copy.deepcopy(fields))
        elif op == "set_weekdays":
            if not isinstance(change.get("weekdays"), list):
                raise _bad(f"change {number}: weekdays must be a list of 1 (Monday) to 7, empty for the rotation")
            result["weekdays"] = change["weekdays"]
        elif op == "remove":
            items.pop(find(change.get("key")))
        elif op in ("add", "move"):
            after = change.get("after_key")
            if op == "add":
                item = copy.deepcopy(change.get("exercise"))
                if not isinstance(item, dict):
                    raise _bad(f"change {number}: exercise must be an object")
                if not item.get("key"):
                    item["key"] = next(k for n in itertools.count(1) if (k := f"e{n}") not in used)
                    used.add(item["key"])
            else:
                if "after_key" not in change or after == change.get("key"):
                    raise _bad(f"change {number}: after_key must be another exercise's key, or null for first")
                if after is not None:
                    find(after)
                item = items.pop(find(change.get("key")))
            if op == "add" and "after_key" not in change:
                items.append(item)
            else:
                items.insert(0 if after is None else find(after) + 1, item)
        else:
            raise _bad(f"change {number}: op is set_load, update, update_set, set_weekdays, add, remove or move")
    return result


# Notes, comments and the context.


def session_notes(workout: Doc) -> list[Doc]:
    """What the person wrote about single exercises for that workout only."""
    return [
        {"exercise": (e.get("exercise") or {}).get("name"), "note": e["session_notes"]}
        for e in sorted(workout.get("exercises") or [], key=lambda e: e.get("position", 0))
        if e.get("session_notes")
    ]


class CoachStore:
    def __init__(self, db: Database) -> None:
        self.db = db
        self.store = Store(db)

    def workouts(self, user_id: str) -> list[Doc]:
        with self.db.connect() as c:
            rows = c.execute("SELECT document FROM live_workouts WHERE user_id = ?", (user_id,)).fetchall()
        documents = (json.loads(r["document"]) for r in rows)
        return stats.ordered([d for d in documents if not d.get("deleted_at")])

    def waiting(self, user_id: str, routine_id: str) -> bool:
        """Whether a proposal for this routine is still to be decided."""
        query = "SELECT 1 FROM proposals WHERE user_id = ? AND routine_id = ? AND status = 'pending'"
        with self.db.connect() as c:
            return c.execute(query, (user_id, routine_id)).fetchone() is not None

    def notes(self, user_id: str) -> list[Doc]:
        newest = sorted(self.store.all("coach_note", user_id), key=lambda n: n.get("updated_at", ""), reverse=True)
        return sorted(newest, key=lambda n: CATEGORIES.index(n["category"]))

    def comments(self, user_id: str, target_id: str | None = None) -> list[Doc]:
        found = [
            c
            for c in self.store.all("coach_comment", user_id)
            if target_id is None or c.get("target_id") == target_id.lower()
        ]
        return sorted(found, key=lambda c: c.get("created_at", ""), reverse=True)

    @staticmethod
    def _text(doc: Doc, field: str, limit: int) -> str:
        value = doc.get(field)
        if not isinstance(value, str) or not value.strip() or len(value) > limit:
            raise StoreError("invalid_document", f"{field} must be a text of 1 to {limit} characters")
        return value.strip()

    def put_note(self, principal: Principal, note_id: str, doc: Any) -> Doc:
        """Stores a note, or its deletion. Returns the stored document."""
        before = self.store.get("coach_note", note_id, principal.user_id)
        if not isinstance(doc, dict):
            raise StoreError("invalid_document", "the body must be a JSON object")
        if doc.get("deleted_at"):
            if before is None:
                raise StoreError("not_found", "note not found")
            clean = {**before, "deleted_at": doc["deleted_at"]}
        else:
            if doc.get("category") not in CATEGORIES:
                raise StoreError("invalid_document", f"category is one of: {', '.join(CATEGORIES)}")
            if doc.get("basis", "person") not in BASES:
                raise StoreError("invalid_document", f"basis is one of: {', '.join(BASES)}")
            if before is None and len(self.store.all("coach_note", principal.user_id)) >= MAX_NOTES:
                raise StoreError("conflict", f"there are already {MAX_NOTES} notes: merge or delete some first")
            clean = {
                "category": doc["category"],
                "basis": doc.get("basis", "person"),
                "title": self._text(doc, "title", MAX_TITLE),
                "body": self._text(doc, "body", MAX_BODY),
                "deleted_at": None,
            }
        clean |= {
            "id": str(doc.get("id", "")),
            "updated_by": principal.actor,
            "created_at": (before or {}).get("created_at") or now_iso(),
            "updated_at": doc.get("updated_at"),
        }
        self.store.put("coach_note", note_id, principal, clean)
        return {**clean, "id": note_id}

    def put_comment(self, principal: Principal, comment_id: str, doc: Any) -> Doc:
        """Stores a comment on one of the user's workouts, or its deletion. Returns the stored document."""
        before = self.store.get("coach_comment", comment_id, principal.user_id)
        if not isinstance(doc, dict):
            raise StoreError("invalid_document", "the body must be a JSON object")
        if doc.get("deleted_at"):
            if before is None:
                raise StoreError("not_found", "comment not found")
            clean = {**before, "deleted_at": doc["deleted_at"]}
        else:
            target = str(doc.get("target_id", "")).lower()
            if doc.get("target_type") != "workout":
                raise StoreError("invalid_document", "target_type must be workout")
            with self.db.connect() as c:
                known = c.execute(
                    "SELECT 1 FROM workouts WHERE id = ? AND user_id = ?", (target, principal.user_id)
                ).fetchone()
            if known is None:
                raise StoreError("not_found", "workout not found")
            clean = {
                "target_type": "workout",
                "target_id": target,
                "body": self._text(doc, "body", MAX_BODY),
                "deleted_at": None,
            }
        clean |= {
            "id": str(doc.get("id", "")),
            "author": (before or {}).get("author") or principal.actor,
            "created_at": (before or {}).get("created_at") or now_iso(),
            "updated_at": doc.get("updated_at"),
        }
        self.store.put("coach_comment", comment_id, principal, clean)
        return {**clean, "id": comment_id}

    def save_note(
        self, principal: Principal, category: str, basis: str, title: str, body: str, note_id: str | None
    ) -> Doc:
        """A note written by the assistant: a new one, or a new text for an existing one."""
        note_id = note_id.strip().lower() if note_id else None
        if note_id:
            existing = self.store.get("coach_note", note_id, principal.user_id)
            if existing is None or existing.get("deleted_at"):
                raise StoreError("not_found", "note not found")
            if not principal.direct and existing.get("updated_by") == "user":
                raise StoreError("forbidden", "the person wrote this note: only they can change it, in the app")
        note_id = note_id or str(uuid.uuid4())
        doc = {
            "id": note_id,
            "category": category,
            "basis": basis,
            "title": title,
            "body": body,
            "updated_at": now_iso(),
        }
        return self.put_note(principal, note_id, doc)

    def routine(self, user_id: str, routine_id: str) -> Doc:
        routine = self.store.get("routine", routine_id.strip().lower(), user_id)
        if routine is None or routine.get("deleted_at"):
            raise StoreError("not_found", "routine not found")
        return routine

    def _gym(self, user_id: str, gym_id: str | None = None) -> Doc | None:
        if gym_id:
            return self.store.gym(user_id, gym_id)
        try:
            return self.store.gym(user_id)
        except StoreError:  # the default gym was deleted
            return None

    def progression(self, user_id: str, routine_id: str, gym_id: str | None = None) -> Doc:
        routine = self.routine(user_id, routine_id)
        rows = progression(
            routine["content"],
            routine["id"],
            self.workouts(user_id),
            self.store.exercises(user_id),
            self._gym(user_id, gym_id),
        )
        return {
            "routine_id": routine["id"],
            "name": routine.get("name"),
            "revision": routine.get("revision"),
            "exercises": rows,
        }

    def compare(self, user_id: str, workout_id: str) -> Doc:
        wanted = workout_id.strip().lower()
        workout = next((w for w in self.workouts(user_id) if str(w.get("id", "")).lower() == wanted), None)
        if workout is None:
            raise StoreError("not_found", "workout not found")
        routine_id = str(workout.get("routine_id") or "").lower()
        routine = self.store.get("routine", routine_id, user_id) if routine_id else None
        if routine is None:
            raise StoreError("not_found", "the workout was not started from a routine that still exists")
        number = workout.get("routine_revision") or routine.get("revision")
        revision = self.store.revision(routine_id, number, user_id)
        return {
            "workout_id": wanted,
            "started_at": workout.get("started_at"),
            "routine_id": routine_id,
            "routine": routine.get("name"),
            "revision": number,
            "notes": workout.get("notes"),
            "session_notes": session_notes(workout),
            "feedback": workout.get("feedback"),
            **compare_with_plan(workout, revision["content"], self.store.exercises(user_id)),
        }

    def context(self, principal: Principal, weeks: int, now: datetime | None = None) -> Doc:
        now = now or datetime.now(UTC)
        user_id = principal.user_id
        profile, exercises, gym = self.store.profile(user_id), self.store.exercises(user_id), self._gym(user_id)
        workouts, notes = self.workouts(user_id), self.notes(user_id)
        cardio = self.store.all("cardio", user_id)
        rows = weekly(workouts, cardio, exercises, weeks, now)
        zone = str(workouts[-1].get("time_zone") or "UTC") if workouts else "UTC"
        health_store = HealthStore(self.db)
        seen = health_store.exercises(user_id) if principal.health else []
        moved = activity(workouts, cardio, seen, exercises, zone, now)
        minutes = {w["start"]: w["minutes"] for w in moved["weeks"]}
        for row in rows:
            row["aerobic_min"] = minutes.get(row["start"], 0)
        held = {r["exercise_id"]: r for r in lifts.lifts(workouts, exercises, zone, now)["exercises"]}
        since = now - timedelta(weeks=weeks)
        recent = [w for w in workouts if (stats._instant(w.get("started_at")) or now) >= since]
        recent_ids = {w.get("id") for w in recent}
        routines = self.store.all("routine", user_id)
        _, events = stats.records(workouts)
        comments = self.comments(user_id)
        latest = [
            {
                **stats.summary(w, exercises),
                "routine_id": w.get("routine_id"),
                "notes": w.get("notes"),
                "session_notes": session_notes(w),
                "feedback": w.get("feedback"),
                "records": [
                    {k: e.get(k) for k in ("exercise", "kind", "value", "previous")}
                    for e in events
                    if e["workout_id"] == w.get("id") and e["previous"] is not None and e["kind"] != "reps_at_load"
                ],
                "comments": sum(1 for c in comments if c.get("target_id") == str(w.get("id", "")).lower()),
            }
            for w in reversed(workouts[-5:])
        ]
        plans = []
        for r in routines:
            done = [w for w in workouts if str(w.get("routine_id") or "").lower() == r["id"]]
            keys = (
                "key",
                "exercise_id",
                "exercise",
                "status",
                "load_kg",
                "load_mode",
                "next_load_kg",
                "misses_at_load",
            )
            plans.append(
                {
                    "id": r["id"],
                    "name": r.get("name"),
                    "revision": r.get("revision"),
                    "once": r["content"].get("once") is True,
                    "weekdays": weekdays(r["content"]),
                    "last_done_at": done[-1].get("started_at") if done else None,
                    "times_done": sum(1 for w in done if w.get("id") in recent_ids),
                    "exercises": [
                        {k: row[k] for k in keys}
                        for row in progression(r["content"], r["id"], workouts, exercises, gym)
                    ],
                }
            )
        revisions = {r["id"]: r.get("revision") for r in routines}
        pending, decided = [], []
        for p in self.store.proposals(principal):
            item = {k: p[k] for k in ("id", "routine_id", "name", "rationale", "status", "created_at", "decided_at")}
            if p["status"] == "pending":
                item["outdated"] = p["routine_id"] is not None and revisions.get(p["routine_id"]) != p["base_revision"]
                pending.append(item)
            elif p["status"] in ("approved", "rejected"):
                decided.append(item)
        decided = sorted(decided, key=lambda p: p["decided_at"] or "", reverse=True)[:5]
        health = None
        if principal.health:
            summary = health_store.summary(user_id, 14, now)
            health = {k: summary[k] for k in ("trends", "body_mass", "missing", "stale")}
            health["activities"] = [
                a | {"leg_workouts": leg_workouts(a, workouts, exercises)} if a["loads_legs"] else a
                for a in summary["activities"]
            ]
        return {
            "now": now.isoformat(timespec="seconds").replace("+00:00", "Z"),
            "permissions": {
                "can_write": principal.can_write,
                "ai_can_apply": principal.direct and bool(profile.get("ai_can_apply")),
                "health": principal.health,
            },
            "profile": {k: profile[k] for k in PROFILE_FIELDS if profile.get(k) not in (None, "", [], {})},
            "notes": [
                {k: n.get(k) for k in ("id", "category", "basis", "title", "body", "updated_by", "updated_at")}
                for n in notes
            ],
            "gyms": [
                {
                    "id": g["id"],
                    "name": g.get("name"),
                    "in_use": gym is not None and g["id"] == gym["id"],
                    "mine": g.get("owner_user_id") == user_id,
                    "equipment_known": bool(g.get("equipment")),
                }
                for g in self.store.all("gym", user_id)
            ],
            "weeks": rows,
            "recent_workouts": latest,
            "routines": sorted(plans, key=lambda r: r["name"] or ""),
            "next_routine_id": _next_routine(plans, {r["id"]: r for r in routines}, zone, now),
            "exercises": exercise_trends(workouts, since, held),
            "proposals": {"pending": pending, "decided": decided},
            "health": health,
            "gaps": _gaps(profile, notes, gym, recent, exercises, [c for c in cardio if _since(c, since)]),
        }


def leg_workouts(activity: Doc, workouts: list[Doc], exercises: dict[str, Doc]) -> list[Doc]:
    """Workouts with leg sets around a day that loads the legs (docs/health-summary.md, "Activities")."""
    began, ended = stats._instant(activity["started_at"]), stats._instant(activity["ended_at"])
    rows = []
    for w in workouts:
        at = stats._instant(w.get("started_at"))
        if at is None or began is None or ended is None or not began - NEAR <= at <= ended + NEAR:
            continue
        sets = 0
        for e in w.get("exercises", []):
            known = exercises.get(str((e.get("exercise") or {}).get("id", "")).lower()) or {}
            if LEG_MUSCLES & set(known.get("primary_muscles") or []):
                sets += sum(1 for s in e.get("sets", []) if stats.counted(s))
        if sets:
            gap = at - began if at < began else max(at - ended, timedelta())
            hours = round(gap.total_seconds() / 3600)
            rows.append({"workout_id": w.get("id"), "name": w.get("name"), "hours": hours, "leg_sets": sets})
    return rows


def weekdays(content: Doc) -> list[int]:
    """Fixed days of a routine, 1 = Monday; none when it goes in rotation or is made for one workout."""
    days = content.get("weekdays")
    return [] if content.get("once") or not isinstance(days, list) else [d for d in range(1, 8) if d in days]


def _next_routine(plans: list[Doc], routines: dict[str, Doc], zone: str, now: datetime) -> str | None:
    """The routine the app proposes, as in web/src/lib/plan.ts (docs/data-model.md, "Which routine is next")."""
    try:
        here = ZoneInfo(zone)
    except (KeyError, ValueError, OSError):
        here = ZoneInfo("UTC")
    today = now.astimezone(here).date()
    order = []
    for p in plans:
        at = stats._instant(p["last_done_at"])
        last = at.timestamp() if at else 0.0
        done = at.astimezone(here).date() if at else date.min
        stored = routines.get(p["id"], {})
        place = (stored.get("position") or 0, str(stored.get("name") or ""))
        if not p["weekdays"]:
            if at and now - at < IN_USE and not p["once"]:
                order.append((2, 0, last, *place, p["id"]))
            continue
        changed = stats._instant(stored.get("updated_at"))
        ago = next((n for n in range(7) if (today - timedelta(days=n)).isoweekday() in p["weekdays"]), 0)
        if today.isoweekday() in p["weekdays"] and done < today:
            order.append((0, 0, last, *place, p["id"]))
            continue
        skipped = today - timedelta(days=ago)
        if ago and done < skipped and changed and changed.astimezone(here).date() <= skipped:
            order.append((1, -ago, last, *place, p["id"]))
            continue
        ahead = next(n for n in range(1, 8) if (today + timedelta(days=n)).isoweekday() in p["weekdays"])
        order.append((3, ahead, last, *place, p["id"]))
    return min(order)[-1] if order else None


def _since(doc: Doc, since: datetime) -> bool:
    started = stats._instant(doc.get("started_at"))
    return started is not None and started >= since


def _implausible(workouts: list[Doc], cardio: list[Doc]) -> list[str]:
    """Sessions whose numbers cannot be right, named by their date."""
    found = []
    for w in workouts:
        start, end = stats._instant(w.get("started_at")), stats._instant(w.get("ended_at"))
        if start and end and not (end >= start and (stats._duration(w) or 0) <= MAX_WORKOUT.total_seconds()):
            found.append(f"{str(w.get('started_at'))[:10]} {w.get('name')}: duration")
    for c in cardio:
        speed = (c.get("summary") or {}).get("max_speed_mps") or (c.get("summary") or {}).get("avg_speed_mps")
        if c.get("kind") == "treadmill" and speed and speed > MAX_TREADMILL_MPS:
            found.append(f"{str(c.get('started_at'))[:10]} {c.get('name')}: speed")
    return found


def _gaps(
    profile: Doc,
    notes: list[Doc],
    gym: Doc | None,
    recent: list[Doc],
    exercises: dict[str, Doc],
    cardio: list[Doc],
) -> list[Doc]:
    """What is missing for good advice: the assistant asks instead of guessing."""
    written = {n["category"] for n in notes}
    done = [s for w in recent for e in w.get("exercises", []) for s in e.get("sets", []) if stats.counted(s)]
    refs = {
        str((e.get("exercise") or {}).get("id", "")).lower(): (e.get("exercise") or {}).get("name")
        for w in recent
        for e in w.get("exercises", [])
    }
    unmapped = sorted({n or i for i, n in refs.items() if not (exercises.get(i) or {}).get("primary_muscles")})
    odd = _implausible(recent, cardio)
    unlinked = sum(1 for w in recent if not w.get("routine_id"))
    checks = (
        ("no_goal", "goal" not in written and not profile.get("goals"), "no goal is written down: ask, then save it"),
        (
            "no_limitations",
            "limitation" not in written and not profile.get("limitations"),
            "injuries and limitations are unknown (not the same as none): ask, then save the answer",
        ),
        ("no_gym", gym is None, "no gym in use (none, or none chosen): loads cannot be checked, ask where they train"),
        (
            "no_effort",
            bool(done) and all(s.get("rpe") is None and s.get("rir") is None for s in done),
            "no recent set has an RPE or RIR: how hard the sets were is unknown",
        ),
        (
            "workouts_without_routine",
            unlinked > 0,
            f"{unlinked} of {len(recent)} recent workouts have no routine: plan and result cannot be compared",
        ),
        ("implausible_data", bool(odd), "check before drawing conclusions: " + "; ".join(odd)),
        (
            "exercises_without_muscles",
            bool(unmapped),
            "missing from the sets per muscle: " + ", ".join(unmapped),
        ),
    )
    return [{"code": code, "message": message} for code, missing, message in checks if missing]
