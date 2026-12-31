# SPDX-License-Identifier: AGPL-3.0-or-later
"""What an assistant may do with a friend of the person: read the training that friend shares, to compare or to write
a routine that the person sends (docs/shared-routine.md, "With an assistant")."""

import json
from datetime import UTC, datetime, timedelta
from typing import Any

from .coaching import friends
from .copying import AWAY, Copier, Unreachable
from .db import Database
from .stats import counted
from .store import Store, StoreError, parse_time
from .text import clean
from .validation import EXERCISE_FIELDS, LOAD_MODES, SET_FIELDS, SET_TYPES

WEEKS = 26
#: Workouts read of one friend, and how many days with an exercise are given back.
MAX_WORKOUTS = 20
SESSIONS = 3
MAX_EXERCISES = 80
NUMBERS = ("reps", "reps_left", "reps_right", "load_kg", "duration_s", "duration_left_s", "duration_right_s")
NUMBERS += ("distance_m", "rir")


def _objects(value: Any) -> list[dict[str, Any]]:
    return [x for x in value if isinstance(x, dict)] if isinstance(value, list) else []


def _set(done: dict[str, Any]) -> dict[str, Any]:
    """Only numbers and words of our own: what another person's device wrote may be anything."""
    found = {k: done[k] for k in NUMBERS if type(done.get(k)) in (int, float) and abs(done[k]) < 1e6}
    if done.get("set_type") in SET_TYPES and done["set_type"] != "normal":
        found["set_type"] = done["set_type"]
    if done.get("load_mode") in LOAD_MODES:
        found["load_mode"] = done["load_mode"]
    return found


def by_exercise(workouts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Newest workout first: for each exercise the sets of the last days it was trained, and of the oldest one."""
    found: dict[str, dict[str, Any]] = {}
    for workout in workouts:
        today: dict[str, tuple[dict[str, Any], list[dict[str, Any]]]] = {}
        for entry in _objects(workout.get("exercises")):
            what = entry.get("exercise")
            sets = [s for s in _objects(entry.get("sets")) if counted(s)]
            if isinstance(what, dict) and sets:
                # The same exercise twice in a workout is one day of it.
                today.setdefault(str(what.get("id", "")).lower()[:60], (what, []))[1].extend(sets)
        for exercise_id, (what, sets) in today.items():
            seen = found.setdefault(
                exercise_id,
                {"exercise_id": exercise_id, "name": clean(str(what.get("name", "")))[:120], "days": 0, "last": []},
            )
            seen["days"] += 1
            day = {"on": str(workout.get("started_at", ""))[:10], "sets": [_set(s) for s in sets[:20]]}
            if len(seen["last"]) < SESSIONS:
                seen["last"].append(day)
            else:
                seen["first"] = day
    return list(found.values())[:MAX_EXERCISES]


class ForFriends:
    def __init__(self, db: Database, store: Store, copier: Copier | None) -> None:
        self.db = db
        self.store = store
        self.copier = copier

    def friends(self, user_id: str) -> dict[str, Any]:
        """Both servers; the other one may not answer, and that is not the same as having no friends there."""
        with self.db.connect() as c:
            found = [{"id": f["id"], "name": f["name"]} for f in friends(c, user_id)]
        if self.copier is None:
            return {"friends": found}
        try:
            away = [{"id": f["id"], "name": f["name"]} for f in self.copier.friends(user_id)]
        except Unreachable:
            return {"friends": found, "other_server": "does not answer: friends there are missing from this list"}
        return {"friends": found + away}

    def friend(self, user_id: str, friend_id: str) -> dict[str, Any]:
        known = self.friends(user_id)
        friend = next((f for f in known["friends"] if f["id"] == friend_id.strip().lower()), None)
        if friend is None and "other_server" in known and friend_id.startswith(AWAY):
            raise StoreError("unreachable", "the server of this friend does not answer: try again later")
        if friend is None:
            raise StoreError("not_found", "this is not a friend of the person: call list_friends")
        return friend

    def training(self, user_id: str, friend_id: str) -> dict[str, Any]:
        friend = self.friend(user_id, friend_id)
        away = friend["id"].startswith(AWAY)
        try:
            workouts = self._away(user_id, friend["id"]) if away else self._here(friend["id"])
        except Unreachable as e:
            raise StoreError("unreachable", "the server of this friend does not answer: try again later") from e
        return {"friend": friend, "workouts_read": len(workouts), "exercises": by_exercise(workouts)}

    def _recent(self, started_at: Any) -> bool:
        try:
            return parse_time(started_at) >= datetime.now(UTC) - timedelta(weeks=WEEKS)
        except StoreError:
            return False

    def _here(self, person_id: str) -> list[dict[str, Any]]:
        with self.db.connect() as c:
            rows = c.execute(
                "SELECT document, started_at FROM live_workouts WHERE user_id = ? AND ended_at IS NOT NULL "
                "ORDER BY julianday(started_at) DESC LIMIT ?",
                (person_id, MAX_WORKOUTS),
            ).fetchall()
        return [json.loads(r["document"]) for r in rows if self._recent(r["started_at"])]

    def _away(self, user_id: str, person: str) -> list[dict[str, Any]]:
        if self.copier is None:
            return []
        there = person.removeprefix(AWAY)
        answer = self.copier.read(user_id, "/workouts?limit=500", there)
        if answer.status != 200:
            raise Unreachable
        ids = [w["id"] for w in _objects(answer.body.get("workouts")) if w.get("ended_at") and self._usable(w)]
        found = []
        for workout_id in ids[:MAX_WORKOUTS]:
            answer = self.copier.read(user_id, f"/workouts/{workout_id}", there)
            if answer.status == 200 and not answer.body.get("deleted_at"):
                found.append(answer.body)
        return found

    def _usable(self, w: dict[str, Any]) -> bool:
        workout_id = w.get("id")
        plain = isinstance(workout_id, str) and workout_id.replace("-", "").isalnum() and workout_id.isascii()
        return plain and self._recent(w.get("started_at"))


def visible(value: Any) -> Any:
    """The same value with every text in it without the characters nobody sees."""
    if isinstance(value, str):
        return clean(value)
    if isinstance(value, dict):
        return {k: visible(v) for k, v in value.items()}
    return [visible(v) for v in value] if isinstance(value, list) else value


def for_friend(content: Any) -> Any:
    """A load only where it is a guess for that friend; no week days, and whether it is for once is theirs to say.

    Nothing the person would not see on the card before sending: no fields of its own invention, no invisible text."""
    if not isinstance(content, dict) or not isinstance(content.get("exercises"), list):
        return content
    content = visible(content)
    kept = {k: v for k, v in content.items() if k == "notes"}
    items = []
    for e in content["exercises"]:
        if isinstance(e, dict) and isinstance(e.get("sets"), list):
            bare = {} if e.get("estimated") else {"load_kg": None, "load_mode": None}
            sets = [
                {**{k: v for k, v in s.items() if k in SET_FIELDS}, **bare} if isinstance(s, dict) else s
                for s in e["sets"]
            ]
            e = {**{k: v for k, v in e.items() if k in EXERCISE_FIELDS - {"increase_kg"}}, "sets": sets}
        items.append(e)
    return {**kept, "exercises": items}
