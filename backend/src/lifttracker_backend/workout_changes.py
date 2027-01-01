# SPDX-License-Identifier: AGPL-3.0-or-later
"""Changes to a workout written in the chat, for the person to approve (docs/assistant.md, "A workout").

The workout in progress is only on the device of the person. So the server checks a change and keeps it, and the app
shows what it does to the workout as it is there, and applies it (web/src/lib/workoutchange.ts)."""

import json
import uuid
from typing import Any

from .db import Database, now_iso
from .gym_changes import Refused
from .store import Store
from .text import clean
from .validation import LOAD_MODES, SET_TYPES

Doc = dict[str, Any]

MAX_EXERCISES = 60
MAX_SETS = 40
MAX_ITEMS = 100
MAX_BYTES = 200_000
MAX_NOTE = 300
MAX_NEW_SETS = 100
MAX_REST_S = 3600
#: What the assistant gets of the workout in progress: no heart rate, sensor data or answers on how the person feels.
_WORKOUT = ("id", "name", "started_at", "time_zone", "notes", "routine_id")
_EXERCISE = ("id", "planned_key", "superset_group", "notes", "session_notes")
_REF = ("id", "name", "name_it", "source")
_SET = (
    "id",
    "set_type",
    "load_kg",
    "load_mode",
    "reps",
    "reps_prefilled",
    "reps_left",
    "reps_right",
    "duration_s",
    "duration_left_s",
    "duration_right_s",
    "distance_m",
    "rir",
    "completed",
    "ended_at",
)
_PLANNED = ("reps_min", "reps_max", "load_kg", "load_mode", "duration_s", "distance_m", "rir")
#: Most that each number can be; all start from 0.
_NUMBERS = {"load_kg": 1000, "reps": 1000, "duration_s": 86_400, "distance_m": 1_000_000, "rir": 10}
_WHOLE = ("reps", "duration_s", "rir")

_VALUES: Doc = {
    "set_type": {"type": "string", "enum": list(SET_TYPES)},
    "load_kg": {"type": ["number", "null"]},
    "load_mode": {"type": "string", "enum": list(LOAD_MODES)},
    "reps": {"type": "integer", "description": "of one side, for a set logged per side"},
    "duration_s": {"type": "integer", "description": "of one side, for a set held on each side"},
    "distance_m": {"type": "number"},
    "rir": {"type": "integer"},
    "done": {"type": "boolean", "description": "true for a set the person has done, false for one still to do"},
}
_NEW_SETS: Doc = {
    "type": "array",
    "items": {"type": "object", "properties": _VALUES, "required": ["done"]},
}
#: What can change of a whole exercise, one that is there or one that is added.
_ABOUT: Doc = {
    "rest_s": {
        "type": "integer",
        "description": "seconds after each working set still to do; in a superset, before the next exercise, and for "
        "the last one after the round",
    },
    "warmup_rest_s": {"type": "integer", "description": "seconds between the warm-up sets"},
    "per_side": {"type": "boolean", "description": "reps, or the time held, counted for each side"},
    "session_notes": {
        "type": "string",
        "description": "the note of this exercise for today, whole: it takes the place of the one there, so repeat "
        "what has to stay. Empty to delete it",
    },
}
PROPOSE_WORKOUT_CHANGE: Doc = {
    "name": "propose_workout_change",
    "description": "Writes down a change to the workout in progress or to a finished one: sets logged wrong or "
    "forgotten, or what is left of it. The app shows it to the person, who approves it or not. Put everything in one "
    "call: it takes the place of the one still waiting for the same workout. Ids are those of get_workout.",
    "input_schema": {
        "type": "object",
        "properties": {
            "workout_id": {"type": "string"},
            "note": {
                "type": "string",
                "description": "needed when what is left of the workout in progress changes: one short line in the "
                "person's language with what was changed and the reason they gave. No loads, no numbers of sets: the "
                "workout shows them. Once they approve it is added to the notes of the workout, for who reviews the "
                "routines later",
            },
            "sets": {
                "type": "array",
                "description": "sets that are there: only the fields that change",
                "items": {
                    "type": "object",
                    "properties": {"id": {"type": "string"}} | _VALUES,
                    "required": ["id"],
                },
            },
            "exercises": {
                "type": "array",
                "description": "rests, sides and note of exercises that are there",
                "items": {
                    "type": "object",
                    "properties": {
                        "id": {"type": "string", "description": "id of the exercise in the workout"},
                    }
                    | _ABOUT,
                    "required": ["id"],
                },
            },
            "remove_sets": {"type": "array", "items": {"type": "string"}, "description": "ids of sets"},
            "add_sets": {
                "type": "array",
                "description": "more sets of an exercise that is there",
                "items": {
                    "type": "object",
                    "properties": {
                        "exercise": {"type": "string", "description": "id of the exercise in the workout"},
                        "sets": _NEW_SETS,
                    },
                    "required": ["exercise", "sets"],
                },
            },
            "add_exercises": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "exercise_id": {"type": "string", "description": "of the catalog, from search_exercises"},
                        "in_place_of": {
                            "type": "string",
                            "description": "id of the exercise in the workout it replaces; the sets already done of "
                            "that one stay, and so does the rest of that place unless rest_s says another. Without it "
                            "the new one goes at the end. Only for another exercise: to move one use order",
                        },
                        "ref": {"type": "string", "description": "a name of your choice, to put it in order or next"},
                        "sets": _NEW_SETS,
                    }
                    | _ABOUT,
                    "required": ["exercise_id", "sets"],
                },
            },
            "order": {
                "type": "array",
                "items": {"type": "array", "items": {"type": "string"}},
                "description": "only when the order or the supersets change: all the exercises that stay, done ones "
                "too, as a list of lists of ids. Alone in its list: done on its own. Two or more in one list: a "
                "superset or circuit. One that is replaced keeps its id here, a new one without in_place_of its ref",
            },
            "next": {
                "type": "string",
                "description": "id or ref of the exercise to do now, before the others; needed when one that was "
                "begun has to wait",
            },
            "remove_exercises": {
                "type": "array",
                "items": {"type": "string"},
                "description": "ids of exercises in the workout, removed with all their sets, done ones too",
            },
        },
        "required": ["workout_id"],
    },
}


def _some(doc: Any, keys: tuple[str, ...]) -> Doc:
    return {k: doc[k] for k in keys if doc.get(k) is not None}


def _objects(value: Any, most: int) -> list[Doc]:
    if not isinstance(value, list) or len(value) > most or not all(isinstance(v, dict) for v in value):
        raise ValueError("workout is not valid")
    return value


def _rest(sets: list[Doc]) -> int | None:
    """Seconds after a working set still to do, as `plannedRest` in web/src/lib/workout.ts."""
    work = [s for s in sets if s.get("set_type") != "warmup"]
    found = next((s for s in work if s.get("completed") is not True), work[-1] if work else {}).get("rest_planned_s")
    return found if isinstance(found, int) and not isinstance(found, bool) else None


def received(raw: Any) -> Doc | None:
    """The workout in progress as the app sent it, with only what is needed; ValueError when it is not one."""
    if raw is None:
        return None
    if not isinstance(raw, dict):
        raise ValueError("workout must be an object")
    exercises = []
    for e in _objects(raw.get("exercises"), MAX_EXERCISES):
        if not isinstance(e.get("exercise"), dict):
            raise ValueError("workout has an exercise that is not valid")
        sets = []
        for s in _objects(e.get("sets"), MAX_SETS):
            planned = s.get("planned")
            sets.append(
                _some(s, _SET)
                | {"completed": s.get("completed") is True}
                | ({"planned": _some(planned, _PLANNED)} if isinstance(planned, dict) else {})
            )
        rest = _rest(e["sets"])
        exercises.append(
            _some(e, _EXERCISE)
            | ({} if rest is None else {"rest_s": rest})
            | {"exercise": _some(e["exercise"], _REF), "sets": sets}
        )
    doc = _some(raw, _WORKOUT) | {"exercises": exercises}
    ids = [doc.get("id")]
    ids += [i for e in exercises for i in (e.get("id"), e["exercise"].get("id"), *(s.get("id") for s in e["sets"]))]
    if not all(isinstance(i, str) and i for i in ids) or len(json.dumps(doc)) > MAX_BYTES:
        raise ValueError("workout is not valid")
    doc["id"] = doc["id"].lower()
    return doc


def _list(doc: Doc, part: str, kind: type) -> list[Any]:
    found = doc.get(part) or []
    if not isinstance(found, list) or len(found) > MAX_ITEMS or not all(isinstance(i, kind) for i in found):
        raise Refused(f"{part} must be a list of at most {MAX_ITEMS}")
    return found


def _note(raw: Any) -> str | None:
    note = " ".join(clean(raw).split()) if isinstance(raw, str) else ""
    if len(note) > MAX_NOTE:
        raise Refused(f"note must be at most {MAX_NOTE} characters")
    return note or None


def _values(raw: Doc) -> Doc:
    kept: Doc = {}
    for key, v in raw.items():
        if key == "id":
            continue
        if key not in _VALUES:
            raise Refused(f"a set has no {key}")
        if key == "set_type" and v not in SET_TYPES:
            raise Refused(f"set_type must be one of {', '.join(SET_TYPES)}")
        if key == "load_mode" and v not in LOAD_MODES:
            raise Refused(f"load_mode must be one of {', '.join(LOAD_MODES)}")
        if key == "done" and not isinstance(v, bool):
            raise Refused("done must be true or false")
        if key in _NUMBERS and not (key == "load_kg" and v is None):
            number = isinstance(v, int if key in _WHOLE else int | float) and not isinstance(v, bool)
            if not number or not 0 <= v <= _NUMBERS[key]:
                raise Refused(f"{key} must be a {'whole ' if key in _WHOLE else ''}number, 0 to {_NUMBERS[key]}")
        kept["completed" if key == "done" else key] = v
    return kept


def _about(raw: Doc, finished: bool) -> Doc:
    """What changes of a whole exercise, only what is given."""
    kept: Doc = {}
    for key in ("rest_s", "warmup_rest_s"):
        rest = raw.get(key)
        if rest is None:
            continue
        if finished:
            raise Refused("a finished workout has no rests to change")
        if not isinstance(rest, int) or isinstance(rest, bool) or not 0 <= rest <= MAX_REST_S:
            raise Refused(f"{key} must be a whole number, 0 to {MAX_REST_S}")
        kept[key] = rest
    if raw.get("per_side") is not None:
        if not isinstance(raw["per_side"], bool):
            raise Refused("per_side must be true or false")
        kept["per_side"] = raw["per_side"]
    if isinstance(raw.get("session_notes"), str):
        kept["session_notes"] = _note(raw["session_notes"]) or ""
    return kept


def _order(raw: Any, staying: list[str], refs: dict[str, str]) -> list[list[str]] | None:
    """The blocks of the workout, by id; each exercise that stays is there once."""
    if raw is None:
        return None
    blocks = raw if isinstance(raw, list) else [raw]
    if not all(isinstance(b, list) and b and all(isinstance(i, str) for i in b) for b in blocks):
        raise Refused("order must be a list of lists of ids")
    named = [refs.get(i, i) for b in blocks for i in b]
    if sorted(named) != sorted(staying):
        wrong = sorted(set(named) ^ set(staying)) or sorted({i for i in named if named.count(i) > 1})
        known = {v: k for k, v in refs.items()}
        raise Refused(
            f"order must name once each exercise that stays: look at {', '.join(known.get(i, i) for i in wrong)}"
        )
    return [[refs.get(i, i) for i in b] for b in blocks]


class WorkoutChanges:
    def __init__(self, db: Database) -> None:
        self._db = db
        self._store = Store(db)

    def _finished(self, user_id: str, workout_id: str) -> Doc | None:
        with self._db.connect() as c:
            row = c.execute(
                "SELECT document FROM live_workouts WHERE id = ? AND user_id = ?", (workout_id, user_id)
            ).fetchone()
        return json.loads(row["document"]) if row else None

    def propose(
        self, user_id: str, doc: Doc, open_one: Doc | None, gym_id: str | None, outside: bool = False
    ) -> dict[str, str]:
        """Keeps the change as a draft. `open_one` is the workout in progress; raises Refused with the reason.

        `outside` is for an assistant that the person connected: its change is shown in the workout, not in the chat."""
        workout_id = str(doc.get("workout_id") or "").lower()
        finished = open_one is None or open_one["id"] != workout_id
        workout = self._finished(user_id, workout_id) if finished else open_one
        if workout is None:
            raise Refused("workout not found")
        exercises = {e.get("id"): e for e in workout.get("exercises") or []}
        sets = {s.get("id"): (e, s) for e in exercises.values() for s in e.get("sets") or []}
        catalog = self._store.exercises(user_id)
        #: What is still to do gets the checks of a routine: loads that the gym cannot make are refused.
        to_do: list[Doc] = []

        def check(exercise_id: Any, one: Doc, changed: Doc) -> None:
            if not one.get("completed"):
                if finished:
                    raise Refused("a finished workout has only sets that were done: remove the set instead")
                if "load_kg" in changed or "load_mode" in changed:
                    kind = catalog.get(str(exercise_id).lower()) or {}
                    mode = one.get("load_mode") or kind.get("default_load_mode") or "total"
                    planned = {"set_type": one.get("set_type"), "load_kg": one.get("load_kg"), "load_mode": mode}
                    to_do.append({"key": f"{len(to_do)}", "exercise_id": exercise_id, "sets": [planned]})
            elif not any(one.get(k) is not None for k in ("reps", "duration_s", "distance_m")):
                raise Refused("a set that was done needs its reps, or its time or distance: ask the person")

        def new_sets(exercise_id: Any, raw: Any) -> list[Doc]:
            if not isinstance(raw, list) or not 1 <= len(raw) <= MAX_SETS or not all(isinstance(s, dict) for s in raw):
                raise Refused(f"sets must be a list of 1 to {MAX_SETS}")
            made = []
            for s in raw:
                one = {"id": str(uuid.uuid4()), "set_type": "normal", "completed": finished} | _values(s)
                check(exercise_id, one, one)
                made.append(one)
            return made

        def there(found: dict[Any, Any], wanted: Any, what: str) -> str:
            if not isinstance(wanted, str) or wanted not in found:
                raise Refused(f"{what} has an id that is not in this workout: read get_workout again")
            return wanted

        remove = [there(exercises, i, "remove_exercises") for i in _list(doc, "remove_exercises", str)]
        remove_sets = [there(sets, i, "remove_sets") for i in _list(doc, "remove_sets", str)]
        changed: Doc = {}
        for raw in _list(doc, "sets", dict):
            exercise, one = sets[there(sets, raw.get("id"), "sets")]
            fields = _values(raw)
            check((exercise.get("exercise") or {}).get("id"), one | fields, fields)
            if any(one.get(k) != v for k, v in fields.items()):
                changed[raw["id"]] = fields
        add = []
        for raw in _list(doc, "add_sets", dict):
            exercise = exercises[there(exercises, raw.get("exercise"), "add_sets")]
            made = new_sets((exercise.get("exercise") or {}).get("id"), raw.get("sets"))
            add.append({"exercise": raw["exercise"], "sets": made})
        new = []
        for raw in _list(doc, "add_exercises", dict):
            exercise_id = str(raw.get("exercise_id") or "").lower()
            if exercise_id not in catalog:
                raise Refused("exercise_id is not in the catalog: look for it with search_exercises")
            old = raw.get("in_place_of")
            if old is not None:
                there(exercises, old, "in_place_of")
                if old in remove or any(n["in_place_of"] == old for n in new):
                    raise Refused("in_place_of already takes that exercise away: name it once")
            made = new_sets(exercise_id, raw.get("sets"))
            one = {"id": str(uuid.uuid4()), "exercise_id": exercise_id, "in_place_of": old, "sets": made}
            new.append(one | _about(raw, finished))
        refs: dict[str, str] = {}
        for raw, one in zip(_list(doc, "add_exercises", dict), new, strict=True):
            if (ref := raw.get("ref")) is None:
                continue
            if not isinstance(ref, str) or ref in refs or ref in exercises:
                raise Refused("each ref must be a name of its own")
            # One that replaces another stands in its place.
            refs[ref] = one["in_place_of"] or one["id"]
        about = []
        for raw in _list(doc, "exercises", dict):
            there(exercises, raw.get("id"), "exercises")
            if raw["id"] in remove or any(n["in_place_of"] == raw["id"] for n in new):
                raise Refused("exercises has one that goes away: write rest_s and session_notes on the one that comes")
            if given := _about(raw, finished):
                was = exercises[raw["id"]].get("session_notes") or ""
                about.append({"id": raw["id"]} | given | ({"was": was} if "session_notes" in given else {}))
        if finished and (doc.get("order") is not None or doc.get("next") is not None):
            raise Refused("a finished workout has no order to change")
        staying = [i for i in exercises if i not in remove] + [n["id"] for n in new if not n["in_place_of"]]
        order = _order(doc.get("order"), staying, refs)
        then = doc.get("next")
        if then is not None:
            then = refs.get(str(then), then)
            if then not in staying:
                raise Refused("next must be an exercise that stays")
            then = next((n["id"] for n in new if n["in_place_of"] == then), then)
        if sum(len(a["sets"]) for a in (*add, *new)) > MAX_NEW_SETS:
            raise Refused(f"at most {MAX_NEW_SETS} new sets")
        if not (changed or remove_sets or add or new or remove or about or order or then):
            raise Refused("nothing changes")
        gone = {s.get("id") for i in remove for s in exercises[i].get("sets") or []} | set(remove_sets)
        if finished and not (add or new) and gone >= set(sets):
            raise Refused("nothing would be left: the person can delete the whole workout in its page")
        found = self._store.validate(user_id, {"exercises": to_do}, gym_id)
        # An exercise known only from an import is no reason to refuse.
        errors = [e for e in found["errors"] if e["code"] == "load_not_achievable"]
        if errors:
            raise Refused("; ".join(f"{e['message']}, nearest: {e['suggested_load_kg']}" for e in errors))
        #: Done when this was written: one that the person does in the meantime stays as they logged it.
        done = [i for i, (_, s) in sets.items() if s.get("completed")]
        note = _note(doc.get("note"))
        plan = (
            any(i not in done and not fields.get("completed") for i, fields in changed.items())
            or any(i not in done for i in gone)
            or any(not s["completed"] for a in (*add, *new) for s in a["sets"])
            or any("rest_s" in a or "warmup_rest_s" in a for a in about)
            or bool(order or then)
        )
        if plan and not finished and note is None:
            raise Refused("what is left of the workout changes: write in note what changes and why")
        kept = {"sets": changed, "remove_sets": remove_sets, "add_sets": add, "add_exercises": new, "remove": remove}
        kept |= {"exercises": about, "order": order, "next": then, "done": done, "note": note}
        change_id = str(uuid.uuid4())
        with self._db.connect() as c:
            # One in the chat stays there as a line; one from outside is shown nowhere else.
            c.execute(
                "DELETE FROM workout_changes "
                "WHERE user_id = ? AND workout_id = ? AND status = 'pending' AND outside = 1",
                (user_id, workout_id),
            )
            c.execute(
                "UPDATE workout_changes SET status = 'dismissed' "
                "WHERE user_id = ? AND workout_id = ? AND status = 'pending'",
                (user_id, workout_id),
            )
            c.execute(
                "INSERT INTO workout_changes (id, user_id, at, workout_id, change, status, outside) "
                "VALUES (?, ?, ?, ?, ?, 'pending', ?)",
                (change_id, user_id, now_iso(), workout_id, json.dumps(kept, ensure_ascii=False), int(outside)),
            )
        return {"id": change_id, "name": str(workout.get("name") or "")}

    def shown(self, user_id: str) -> dict[str, Doc]:
        """By id, how each one stands. One still to decide comes with the change itself."""
        with self._db.connect() as c:
            rows = c.execute("SELECT * FROM workout_changes WHERE user_id = ?", (user_id,)).fetchall()
        return {
            r["id"]: {"status": r["status"], "workout_id": r["workout_id"]}
            | ({"change": json.loads(r["change"])} if r["status"] == "pending" else {})
            for r in rows
        }

    def decide(self, user_id: str, change_id: str, approve: bool) -> str | None:
        """Notes what the person chose: the app has already applied it. Returns the status, None when there is none."""
        status = "approved" if approve else "dismissed"
        with self._db.connect() as c:
            c.execute(
                "UPDATE workout_changes SET status = ? WHERE id = ? AND user_id = ? AND status = 'pending'",
                (status, change_id, user_id),
            )
            row = c.execute("SELECT status FROM workout_changes WHERE id = ? AND user_id = ?", (change_id, user_id))
            found = row.fetchone()
        return found["status"] if found else None

    @staticmethod
    def forget(c: Any, user_id: str) -> None:
        c.execute("DELETE FROM workout_changes WHERE user_id = ?", (user_id,))
