# SPDX-License-Identifier: AGPL-3.0-or-later
"""Changes to a gym written in the chat, which the person approves or drops (docs/assistant.md, "Gyms")."""

import json
import uuid
from typing import Any

from .db import Database, Principal, now_iso
from .store import Store, StoreError, can_edit_gym

NUMBERS = ("bar_kg", "mass_kg", "min_kg", "max_kg", "increment_kg", "handle_kg", "max_plates_kg", "resistance_kg")
#: What each kind needs before a load can be worked out from it.
NEEDED = {
    "barbell": ("bar_kg",),
    "plate": ("mass_kg",),
    "dumbbell_handle": ("handle_kg",),
    "fixed_weight": ("mass_kg",),
    "adjustable_dumbbell": ("min_kg", "max_kg", "increment_kg"),
    "cable_stack": (),
    "machine": (),
    "bench": (),
    "rack": (),
    "band": (),
    "cardio": (),
    "other": (),
}
TEXTS = ("description", "type")
MAX_ITEMS = 80
MAX_NAME = 80
MAX_KG = 1000

_ATTRIBUTES = {
    "type": "object",
    "description": "kg: bar_kg of a barbell, mass_kg of a plate or of one fixed weight, handle_kg of a handle to load "
    "with plates, min_kg, max_kg and increment_kg of dumbbells with a range (per hand), of a cable or of a machine",
    "properties": {k: {"type": "number"} for k in NUMBERS}
    | {k: {"type": "string"} for k in TEXTS}
    | {"subkind": {"type": "string", "enum": ["dumbbell", "kettlebell"]}},
}
PROPOSE_GYM_CHANGE = {
    "name": "propose_gym_change",
    "description": "Writes down a change to the equipment of a gym, or a new gym. The app shows it to the person, who "
    "approves it or not. Put everything in one call: it takes the place of the one still waiting for the same gym.",
    "input_schema": {
        "type": "object",
        "properties": {
            "gym_id": {"type": "string", "description": "the gym to change; leave it out for a new one"},
            "name": {"type": "string", "description": "of a new gym, or the new name of this one"},
            "add": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "kind": {"type": "string", "enum": list(NEEDED)},
                        "name": {"type": "string", "description": "in the language of the person, without the kg"},
                        "quantity": {
                            "type": "integer",
                            "description": "how many identical ones; of plates all of them, both sides together",
                        },
                        "attributes": _ATTRIBUTES,
                    },
                    "required": ["kind", "name"],
                },
            },
            "change": {
                "type": "array",
                "description": "only the fields that change",
                "items": {
                    "type": "object",
                    "properties": {
                        "id": {"type": "string", "description": "of the equipment, from get_equipment"},
                        "name": {"type": "string"},
                        "quantity": {"type": "integer"},
                        "attributes": _ATTRIBUTES,
                    },
                    "required": ["id"],
                },
            },
            "remove": {"type": "array", "items": {"type": "string"}, "description": "ids of equipment"},
        },
    },
}


class Refused(ValueError):
    """Why a change cannot be written down, for the model."""


def _name(value: Any) -> str:
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > MAX_NAME:
        raise Refused(f"every name must be 1 to {MAX_NAME} characters")
    return value.strip()


def _attributes(value: Any) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise Refused("attributes must be an object")
    kept: dict[str, Any] = {}
    for key, v in value.items():
        if key in NUMBERS:
            if isinstance(v, bool) or not isinstance(v, int | float) or not 0 < v <= MAX_KG:
                raise Refused(f"{key} must be a number of kg above 0, at most {MAX_KG}")
        elif key in TEXTS:
            v = _name(v)
        elif key != "subkind" or v not in ("dumbbell", "kettlebell"):
            raise Refused(f"unknown attribute {key}")
        kept[key] = v
    return kept


def _fields(item: dict[str, Any]) -> dict[str, Any]:
    kept: dict[str, Any] = {}
    if "name" in item:
        kept["name"] = _name(item["name"])
    if "quantity" in item:
        n = item["quantity"]
        if isinstance(n, bool) or not isinstance(n, int) or not 1 <= n <= 200:
            raise Refused("quantity must be 1 to 200")
        kept["quantity"] = n
    if "attributes" in item:
        kept["attributes"] = _attributes(item["attributes"])
    return kept


def _complete(item: dict[str, Any]) -> None:
    has = item["attributes"]
    missing = [k for k in NEEDED.get(item["kind"], ()) if k not in has]
    if missing:
        raise Refused(f"{item['kind']} needs {', '.join(missing)}: ask the person")
    if all(isinstance(has.get(k), int | float) for k in ("min_kg", "max_kg")) and has["min_kg"] > has["max_kg"]:
        raise Refused("min_kg must not be above max_kg")


def _list(doc: dict[str, Any], part: str, kind: type) -> list[Any]:
    found = doc.get(part) or []
    if not isinstance(found, list) or len(found) > MAX_ITEMS or not all(isinstance(i, kind) for i in found):
        raise Refused(f"{part} must be a list of at most {MAX_ITEMS}")
    return found


def _changed(item: dict[str, Any], fields: dict[str, Any]) -> dict[str, Any]:
    attributes = {**(item.get("attributes") or {}), **fields.get("attributes", {})}
    # The app's own mark of "there is one, nothing else is known" (web/src/lib/gymform.ts).
    attributes.pop("form_flag", None)
    return {**item, **fields, "attributes": attributes}


def applied(gym: dict[str, Any], change: dict[str, Any]) -> tuple[dict[str, Any], dict[str, list[Any]]]:
    """The gym with the change, and what really changes: some of it may have been done by hand in the meantime."""
    seen: dict[str, list[Any]] = {"add": change["add"], "change": [], "remove": []}
    equipment = []
    for item in gym["equipment"]:
        fields = change["change"].get(item.get("id"))
        if item.get("id") in change["remove"]:
            seen["remove"].append(item)
            continue
        if fields is not None:
            new = _changed(item, fields)
            if new != item:
                seen["change"].append({"before": item, "after": new})
            item = new
        equipment.append(item)
    known = {i.get("id") for i in equipment}
    equipment += [i for i in change["add"] if i["id"] not in known]
    return {**gym, "name": change["name"] or gym["name"], "equipment": equipment}, seen


class GymChanges:
    def __init__(self, db: Database) -> None:
        self._db = db
        self._store = Store(db)

    def _gym(self, user_id: str, gym_id: str | None) -> dict[str, Any] | None:
        gym = self._store.get("gym", gym_id, user_id) if gym_id else None
        return None if gym is None or gym.get("deleted_at") else gym

    def propose(self, user_id: str, doc: dict[str, Any]) -> dict[str, str]:
        """Keeps the change as a draft; raises Refused with the reason."""
        gym_id = str(doc["gym_id"]).lower() if doc.get("gym_id") else None
        gym = self._gym(user_id, gym_id)
        if gym_id and gym is None:
            raise Refused("gym not found")
        name = _name(doc.get("name")) if doc.get("name") or gym is None else None
        add = []
        for item in _list(doc, "add", dict):
            if item.get("kind") not in NEEDED:
                raise Refused(f"kind must be one of {', '.join(NEEDED)}")
            new = {"id": str(uuid.uuid4()), "kind": item["kind"], "name": _name(item.get("name")), "quantity": 1}
            new |= {"station_id": None, "attributes": {}} | _fields(item)
            _complete(new)
            add.append(new)
        there = {i.get("id"): i for i in gym["equipment"]} if gym else {}
        change = {}
        for item in _list(doc, "change", dict):
            if item.get("id") not in there:
                raise Refused("change has an id that is not in this gym: read get_equipment again")
            change[item["id"]] = _fields(item)
            _complete(_changed(there[item["id"]], change[item["id"]]))
        remove = _list(doc, "remove", str)
        if any(i not in there for i in remove):
            raise Refused("remove has an id that is not in this gym: read get_equipment again")
        kept = {"name": name, "add": add, "change": change, "remove": remove}
        if gym and name in (None, gym["name"]) and not any(applied(gym, kept)[1].values()):
            raise Refused("nothing changes")
        change_id = str(uuid.uuid4())
        with self._db.connect() as c:
            c.execute(
                "UPDATE gym_changes SET status = 'dismissed' WHERE user_id = ? AND gym_id IS ? AND status = 'pending'",
                (user_id, gym_id),
            )
            c.execute(
                "INSERT INTO gym_changes (id, user_id, at, gym_id, change, status) VALUES (?, ?, ?, ?, ?, 'pending')",
                (change_id, user_id, now_iso(), gym_id, json.dumps(kept, ensure_ascii=False)),
            )
        return {"id": change_id, "name": name or (gym or {})["name"]}

    def shown(self, user_id: str) -> dict[str, dict[str, Any]]:
        """By id, how each one stands. One still to decide comes with what it does to the gym as it is now."""
        with self._db.connect() as c:
            rows = c.execute("SELECT * FROM gym_changes WHERE user_id = ?", (user_id,)).fetchall()
        found: dict[str, dict[str, Any]] = {}
        for r in rows:
            entry: dict[str, Any] = {"status": r["status"], "gym_id": r["gym_id"]}
            if r["status"] == "pending":
                gym, change = self._gym(user_id, r["gym_id"]), json.loads(r["change"])
                if r["gym_id"] and gym is None:
                    entry["status"] = "dismissed"
                else:
                    before = gym or {"name": change["name"], "equipment": []}
                    after, seen = applied(before, change)
                    entry["change"] = {
                        "new": gym is None,
                        "copy": gym is not None and not can_edit_gym(gym, user_id),
                        "gym": before["name"],
                        "name": after["name"],
                        **seen,
                    }
            found[r["id"]] = entry
        return found

    def decide(self, who: Principal, change_id: str, approve: bool, copy: bool, copy_name: str | None) -> str | None:
        """The status it has now, None when there is no such change, "changed" when the card showed something else."""
        with self._db.connect() as c:
            row = c.execute("SELECT * FROM gym_changes WHERE id = ? AND user_id = ?", (change_id, who.user_id))
            found = row.fetchone()
            if found is None or found["status"] != "pending":
                return found["status"] if found else None
            # Taken before saving, so that two taps save once.
            c.execute(
                "UPDATE gym_changes SET status = ? WHERE id = ?", ("approved" if approve else "dismissed", change_id)
            )
        if not approve:
            return "dismissed"
        try:
            gym_id = self._save(who, found["gym_id"], json.loads(found["change"]), copy, copy_name)
        except StoreError:
            gym_id = None
        self._set(change_id, "approved" if gym_id else "pending", gym_id or found["gym_id"])
        return "approved" if gym_id else "changed"

    def _set(self, change_id: str, status: str, gym_id: str | None) -> None:
        with self._db.connect() as c:
            c.execute("UPDATE gym_changes SET status = ?, gym_id = ? WHERE id = ?", (status, gym_id, change_id))

    def _save(self, who: Principal, gym_id: str | None, change: dict[str, Any], copy: bool, name: str | None) -> Any:
        gym, now = self._gym(who.user_id, gym_id), now_iso()
        if gym_id is None:
            new_id = str(uuid.uuid4())
            new = {"id": new_id, "name": "", "shared": False, "stations": [], "equipment": [], "deleted_at": None}
            self._store.put("gym", new_id, who, applied(new, change)[0] | {"updated_at": now})
            profile = self._store.profile(who.user_id)
            if not self._gym(who.user_id, profile.get("default_gym_id")):
                mine = {**profile, "id": who.user_id, "default_gym_id": new_id, "updated_at": now}
                self._store.put("profile", who.user_id, who, mine)
            return new_id
        if gym is None or copy == can_edit_gym(gym, who.user_id):
            return None
        after = applied(gym, change)[0]
        if copy:
            named = {**after, "name": change["name"] or (name or "").strip()[:MAX_NAME] or gym["name"]}
            return self._store.copy_gym(who, named)["id"]
        self._store.put("gym", gym_id, who, {**after, "updated_at": now})
        self._db.log_change(who, "gym_change", "gym", gym_id, "approved in the chat", gym)
        return gym_id

    @staticmethod
    def forget(c: Any, user_id: str) -> None:
        c.execute("DELETE FROM gym_changes WHERE user_id = ?", (user_id,))
