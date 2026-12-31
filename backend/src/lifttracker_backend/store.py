# SPDX-License-Identifier: AGPL-3.0-or-later
"""Synced documents, routine revisions and proposals, shared by the REST API and the MCP server."""

import json
import sqlite3
import uuid
from datetime import UTC, datetime
from typing import Any

from . import catalog
from .db import OWN, Database, Principal, next_seq, now_iso
from .validation import validate_routine

KINDS = ("routine", "folder", "exercise", "gym", "measurement", "profile", "cardio", "coach_note", "coach_comment")


def of_deleted_workouts(c: sqlite3.Connection, user_id: str) -> set[str]:
    """Ids of the cardio sessions that were part of a deleted workout and of no other: they leave with it."""
    ids: dict[bool, set[str]] = {True: set(), False: set()}
    rows = c.execute("SELECT document FROM workouts WHERE user_id = ?", (user_id,)).fetchall()
    for workout in (json.loads(r["document"]) for r in rows):
        ids[bool(workout.get("deleted_at"))] |= {
            str(s["cardio_session_id"]).lower()
            for e in workout.get("exercises", [])
            for s in e.get("sets", [])
            if s.get("cardio_session_id")
        }
    return ids[True] - ids[False]


class StoreError(Exception):
    """An error with a stable code (docs/api.md, docs/mcp.md)."""

    def __init__(self, code: str, message: str, **extra: Any) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.extra = extra


def parse_time(value: Any) -> datetime:
    if not isinstance(value, str):
        raise StoreError("invalid_document", "updated_at must be an ISO 8601 instant")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as e:
        raise StoreError("invalid_document", "updated_at must be an ISO 8601 instant") from e
    if parsed.tzinfo is None:
        raise StoreError("invalid_document", "updated_at needs a time zone")
    return parsed.astimezone(UTC)


def check_numbers(doc: Any) -> None:
    """NaN and Infinity are not JSON: stored once, they would break every later read of the document."""
    try:
        json.dumps(doc, allow_nan=False)
    except ValueError as e:
        raise StoreError("invalid_document", "numbers must be finite") from e


#: Own documents, and the gyms of others this person sees. Takes the user id twice.
VISIBLE = "(user_id = ? OR (kind = 'gym' AND id IN (SELECT gym_id FROM seen_gyms WHERE user_id = ?)))"


def _for(c: sqlite3.Connection, user_id: str, doc: dict[str, Any]) -> dict[str, Any]:
    """Only the owner of a gym knows with which groups it is shared, and only people of those groups may change it."""
    if "owner_user_id" not in doc or doc["owner_user_id"] == user_id:
        return doc
    doc = {k: v for k, v in doc.items() if k != "group_ids"}
    if doc.get("others_can_edit"):
        doc["others_can_edit"] = _in_its_groups(c, doc["id"], user_id)
    return doc


def _in_its_groups(c: sqlite3.Connection, gym_id: str, user_id: str) -> bool:
    query = (
        "SELECT 1 FROM gym_shares s JOIN memberships m ON m.group_id = s.group_id "
        "WHERE s.gym_id = ? AND m.user_id = ? LIMIT 1"
    )
    return c.execute(query, (gym_id, user_id)).fetchone() is not None


def can_edit_gym(gym: dict[str, Any], user_id: str) -> bool:
    return gym.get("owner_user_id") == user_id or bool(gym.get("others_can_edit"))


def with_days(content: Any, current: dict[str, Any]) -> Any:
    """The new content with the fixed days of the current one, when it does not speak of them: an assistant that does
    not know the days must not lose them. An empty list takes them away."""
    if not isinstance(content, dict) or "weekdays" in content or content.get("once") or not current.get("weekdays"):
        return content
    return {**content, "weekdays": current["weekdays"]}


class Store:
    def __init__(self, db: Database) -> None:
        self.db = db

    # Generic documents.

    def get(self, kind: str, doc_id: str, user_id: str) -> dict[str, Any] | None:
        with self.db.connect() as c:
            row = c.execute(
                f"SELECT document FROM docs WHERE kind = ? AND id = ? AND {VISIBLE}",  # noqa: S608 (a constant)
                (kind, doc_id, user_id, user_id),
            ).fetchone()
            return _for(c, user_id, json.loads(row["document"])) if row is not None else None

    def all(self, kind: str, user_id: str, include_deleted: bool = False) -> list[dict[str, Any]]:
        query = f"SELECT document FROM docs WHERE kind = ? AND {VISIBLE}"  # noqa: S608 (a constant)
        if not include_deleted:
            query += " AND deleted = 0"
        with self.db.connect() as c:
            rows = c.execute(query + " ORDER BY id", (kind, user_id, user_id)).fetchall()
            gone = of_deleted_workouts(c, user_id) if kind == "cardio" and not include_deleted else set()
            docs = (json.loads(r["document"]) for r in rows)
            return [_for(c, user_id, d) for d in docs if str(d.get("id", "")).lower() not in gone]

    def put(self, kind: str, doc_id: str, principal: Principal, doc: Any) -> dict[str, Any]:
        """Stores a document (newest updated_at wins). Returns {"id", "updated_at"} plus "revision" for routines."""
        if not principal.can_write:
            raise StoreError("forbidden", "this token cannot write")
        if not isinstance(doc, dict):
            raise StoreError("invalid_document", "the body must be a JSON object")
        if str(doc.get("id", "")).lower() != doc_id:
            raise StoreError("id_mismatch", "the document id differs from the path")
        updated = parse_time(doc.get("updated_at"))
        doc = {**doc, "id": doc_id}
        check_numbers(doc)
        user_id = principal.user_id
        with self.db.connect() as c:
            row = c.execute(
                f"SELECT user_id, {VISIBLE} AS visible, updated_at, document "  # noqa: S608 (a constant)
                "FROM docs WHERE kind = ? AND id = ?",
                (user_id, user_id, kind, doc_id),
            ).fetchone()
            if row is not None and not row["visible"]:
                raise StoreError("not_found", f"{kind} not found")
            if row is not None and parse_time(row["updated_at"]) > updated:
                raise StoreError("stale_document", "the stored copy is newer", updated_at=row["updated_at"])
            owner = row["user_id"] if row is not None else user_id
            shared = 0
            if kind == "gym":
                stored = json.loads(row["document"]) if row is not None else {}
                # Who does not know with whom a gym is shared leaves that as it is.
                doc["shared"] = bool(doc.get("shared", stored.get("shared")))
                shared = int(doc["shared"])
                doc["others_can_edit"] = bool(doc.get("others_can_edit", stored.get("others_can_edit")))
                if owner != user_id:
                    if not can_edit_gym(_for(c, user_id, stored), user_id):
                        raise StoreError("forbidden", "only the owner can change this gym")
                    if not shared or doc.get("deleted_at"):
                        raise StoreError("forbidden", "only the owner can unshare or delete a gym")
                    doc["others_can_edit"] = True
                doc["owner_user_id"] = owner
                self._share(c, doc_id, doc, stored, user_id)
            result: dict[str, Any] = {"id": doc_id, "updated_at": doc["updated_at"]}
            if kind == "routine":
                previous = json.loads(row["document"]) if row is not None else None
                doc.pop("revision", None)
                number = self._revise(c, doc_id, previous, doc, principal.actor)
                doc["revision"] = number
                result["revision"] = number
            c.execute(
                "INSERT INTO docs (kind, id, user_id, shared, updated_at, deleted, document, seq) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(kind, id) DO UPDATE SET shared = excluded.shared, "
                "updated_at = excluded.updated_at, deleted = excluded.deleted, document = excluded.document, "
                "seq = excluded.seq",
                (
                    kind,
                    doc_id,
                    owner,
                    shared,
                    doc["updated_at"],
                    int(bool(doc.get("deleted_at"))),
                    json.dumps(doc, ensure_ascii=False),
                    next_seq(c),
                ),
            )
        return result

    def _revise(self, c: sqlite3.Connection, routine_id: str, previous: dict | None, doc: dict, author: str) -> int:
        content = doc.get("content")
        if not isinstance(content, dict) or not isinstance(content.get("exercises"), list):
            raise StoreError("invalid_document", "a routine needs content.exercises")
        if not isinstance(doc.get("name"), str) or not doc["name"].strip():
            raise StoreError("invalid_document", "a routine needs a name")
        last = c.execute(
            "SELECT MAX(number) AS n FROM routine_revisions WHERE routine_id = ?", (routine_id,)
        ).fetchone()["n"]
        if previous is not None and last and previous.get("content") == content:
            return last
        number = (last or 0) + 1
        c.execute(
            "INSERT INTO routine_revisions (routine_id, number, author, comment, content, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (routine_id, number, author, doc.get("comment"), json.dumps(content, ensure_ascii=False), now_iso()),
        )
        return number

    def revisions(self, routine_id: str, user_id: str) -> list[dict[str, Any]]:
        if self.get("routine", routine_id, user_id) is None:
            raise StoreError("not_found", "routine not found")
        with self.db.connect() as c:
            rows = c.execute(
                "SELECT number, author, comment, created_at FROM routine_revisions "
                "WHERE routine_id = ? ORDER BY number",
                (routine_id,),
            ).fetchall()
        return [dict(r) for r in rows]

    def revision(self, routine_id: str, number: int, user_id: str) -> dict[str, Any]:
        if self.get("routine", routine_id, user_id) is None:
            raise StoreError("not_found", "routine not found")
        with self.db.connect() as c:
            row = c.execute(
                "SELECT number, author, comment, created_at, content FROM routine_revisions "
                "WHERE routine_id = ? AND number = ?",
                (routine_id, number),
            ).fetchone()
        if row is None:
            raise StoreError("not_found", "revision not found")
        return {**dict(row), "content": json.loads(row["content"])}

    # Profile, catalog, gyms.

    def profile(self, user_id: str) -> dict[str, Any]:
        return self.get("profile", user_id, user_id) or {}

    def exercises(self, user_id: str) -> dict[str, dict[str, Any]]:
        """Built-in exercises plus the user's custom ones, by id."""
        result = dict(catalog.builtin()[0])
        for doc in self.all("exercise", user_id):
            result[doc["id"]] = {**doc, "source": "custom"}
        return result

    def exercise_in_workouts(self, user_id: str, exercise_id: str) -> dict[str, Any] | None:
        """An exercise that only the user's workouts know, as happens with imported ones, as written there."""
        with self.db.connect() as c:
            rows = c.execute(
                "SELECT document FROM workouts WHERE user_id = ? AND document LIKE ?", (user_id, f"%{exercise_id}%")
            )
            for row in rows:
                for entry in json.loads(row["document"]).get("exercises", []):
                    if str(entry["exercise"].get("id", "")).lower() == exercise_id:
                        return entry["exercise"]
        return None

    def gym(self, user_id: str, gym_id: str | None = None) -> dict[str, Any] | None:
        """The named gym, else the user's default, else the only one of their own: never someone else's unasked."""
        wanted = gym_id or self.profile(user_id).get("default_gym_id")
        if wanted:
            doc = self.get("gym", str(wanted).lower(), user_id)
            if doc is not None and not doc.get("deleted_at"):
                return doc
            # A default that its owner no longer shares is as good as none.
            if gym_id:
                raise StoreError("not_found", "gym not found")
        own = [g for g in self.all("gym", user_id) if g.get("owner_user_id") == user_id]
        return own[0] if len(own) == 1 else None

    def copy_gym(self, principal: Principal, doc: dict[str, Any]) -> dict[str, Any]:
        """Stores a gym, as changed from someone else's, as this person's own and makes it the one they use."""
        gym_id, now = str(uuid.uuid4()), now_iso()
        own = {k: v for k, v in doc.items() if k not in ("owner_user_id", "group_ids")}
        own |= {"id": gym_id, "shared": False, "others_can_edit": False, "updated_at": now, "deleted_at": None}
        saved = self.put("gym", gym_id, principal, own)
        self.use_gym(principal, gym_id)
        return saved

    def use_gym(self, principal: Principal, gym_id: str) -> None:
        """Makes a gym the one this person uses, also when a device whose clock is ahead wrote the profile last."""
        user_id = principal.user_id
        profile = self.profile(user_id)
        stamp = max(now_iso(), str(profile.get("updated_at") or ""))
        self.put(
            "profile", user_id, principal, {**profile, "id": user_id, "default_gym_id": gym_id, "updated_at": stamp}
        )

    @staticmethod
    def _share(c: sqlite3.Connection, gym_id: str, doc: dict[str, Any], stored: dict[str, Any], user_id: str) -> None:
        """Keeps with which groups a gym is shared: the ones the owner names, all of theirs when it is new to it."""
        before = stored.get("group_ids") or []
        if doc["owner_user_id"] != user_id:
            chosen = before
        elif not doc.get("shared"):
            chosen = []
        else:
            mine = [r["group_id"] for r in c.execute("SELECT group_id FROM memberships WHERE user_id = ?", (user_id,))]
            # An app that knows nothing of groups does not send them: nothing changes, or it goes to all of them.
            chosen = doc.get("group_ids") or before or mine
            if not isinstance(chosen, list) or not set(map(str, chosen)) <= {*mine, *before}:
                raise StoreError("invalid_document", "group_ids must be groups of the owner")
            chosen = list(dict.fromkeys(chosen))
        doc["group_ids"] = chosen
        c.execute("DELETE FROM gym_shares WHERE gym_id = ?", (gym_id,))
        c.executemany("INSERT INTO gym_shares (gym_id, group_id) VALUES (?, ?)", [(gym_id, g) for g in chosen])

    # Changes feed.

    def changes(self, user_id: str, since: int, limit: int) -> dict[str, Any]:
        with self.db.connect() as c:
            rows = c.execute(
                f"SELECT seq, kind, id, updated_at, deleted FROM docs WHERE {VISIBLE} AND seq > ? "  # noqa: S608
                "UNION ALL SELECT seq, 'workout', id, updated_at, 0 FROM workouts WHERE user_id = ? AND seq > ? "
                "UNION ALL SELECT seq, 'proposal', id, COALESCE(decided_at, created_at), 0 FROM proposals "
                "WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?",
                (user_id, user_id, since, user_id, since, user_id, since, limit + 1),
            ).fetchall()
        page = rows[:limit]
        items = [{**dict(r), "deleted": bool(r["deleted"])} for r in page]
        return {"changes": items, "next": page[-1]["seq"] if page else since, "more": len(rows) > limit}

    # Proposals.

    @staticmethod
    def _proposal(row: sqlite3.Row) -> dict[str, Any]:
        item = dict(row)
        item.pop("seq", None)
        item.pop("idempotency_key", None)
        item.pop("user_id", None)
        item["content"] = json.loads(item["content"])
        item["validation"] = json.loads(item["validation"])
        # Only there when it is for a friend: the others keep the form they had.
        send_to = item.pop("send_to", None)
        if send_to:
            item["send_to"] = json.loads(send_to)
        return item

    def proposals(self, who: Principal, status: str | None = None) -> list[dict[str, Any]]:
        """What the person has for a friend, with the message in it, is not for their coach."""
        found = self._proposals(who.user_id, status)
        return [p for p in found if who.level == OWN or not p.get("send_to")]

    def _proposals(self, user_id: str, status: str | None = None) -> list[dict[str, Any]]:
        query, args = "SELECT * FROM proposals WHERE user_id = ?", [user_id]
        if status:
            query += " AND status = ?"
            args.append(status)
        with self.db.connect() as c:
            return [self._proposal(r) for r in c.execute(query + " ORDER BY created_at DESC", args).fetchall()]

    def proposal(self, proposal_id: str, who: Principal) -> dict[str, Any]:
        with self.db.connect() as c:
            row = c.execute(
                "SELECT * FROM proposals WHERE id = ? AND user_id = ?", (proposal_id, who.user_id)
            ).fetchone()
        if row is None or (row["send_to"] and who.level != OWN):
            raise StoreError("not_found", "proposal not found")
        return self._proposal(row)

    def end_one_off(self, user_id: str, routine_id: str) -> None:
        """A routine made for one workout goes once that workout is finished (docs/data-model.md, `once`)."""
        routine = self.get("routine", routine_id.lower(), user_id)
        if routine is None or routine.get("deleted_at") or routine["content"].get("once") is not True:
            return
        # Not earlier than the last edit, whatever the clock of that device says.
        now = max(now_iso(), routine["updated_at"], key=parse_time)
        owner = Principal(user_id, "", "read_write", "user")
        self.put("routine", routine["id"], owner, {**routine, "updated_at": now, "deleted_at": now})

    def validate(self, user_id: str, content: Any, gym_id: str | None = None) -> dict[str, Any]:
        return validate_routine(content, self.exercises(user_id), self.gym(user_id, gym_id))

    def propose(
        self,
        principal: Principal,
        name: str,
        content: Any,
        routine_id: str | None = None,
        rationale: str | None = None,
        gym_id: str | None = None,
        idempotency_key: str | None = None,
        send_to: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Validates and stores a proposal; applies it at once when the user allows that, unless it is for a friend."""
        if not principal.can_write:
            raise StoreError("forbidden", "this token cannot write")
        user_id = principal.user_id
        if idempotency_key:
            with self.db.connect() as c:
                row = c.execute(
                    "SELECT * FROM proposals WHERE user_id = ? AND idempotency_key = ?", (user_id, idempotency_key)
                ).fetchone()
            if row is not None:
                if row["send_to"] and principal.level != OWN:
                    raise StoreError("conflict", "this idempotency_key is already used")
                return self._proposal(row)
        if not isinstance(name, str) or not name.strip():
            raise StoreError("validation_failed", "name is required")
        base = None
        if routine_id:
            routine_id = routine_id.lower()
            routine = self.get("routine", routine_id, user_id)
            if routine is None or routine.get("deleted_at"):
                raise StoreError("not_found", "routine not found")
            base = routine.get("revision")
            content = with_days(content, routine["content"])
            if isinstance(content, dict) and content.get("once") and not routine["content"].get("once"):
                raise StoreError("validation_failed", "a routine in use cannot become one for a single workout")
        # A friend who is not invited trains in a gym this person knows nothing of.
        elsewhere = send_to is not None and not gym_id
        validation = (
            validate_routine(content, self.exercises(user_id), None)
            if elsewhere
            else self.validate(user_id, content, gym_id)
        )
        if routine_id and content == routine["content"]:
            # Only the name changes: what the gym cannot make was there before.
            found = [*validation["errors"], *validation["warnings"]]
            validation = {"ok": True, "errors": [], "warnings": found}
        proposal = {
            "id": str(uuid.uuid4()),
            "routine_id": routine_id,
            "base_revision": base,
            "name": name.strip(),
            "content": content,
            "rationale": rationale,
            "validation": validation,
            "status": "pending",
            "author": principal.actor,
            "created_at": now_iso(),
            "decided_at": None,
            **({"send_to": send_to} if send_to else {}),
        }
        if not validation["ok"]:
            return {**proposal, "id": None, "status": "rejected", "saved": False}
        with self.db.connect() as c:
            if routine_id:
                # One version to decide on: approving an older proposal later would undo the newer one.
                older = c.execute(
                    "SELECT id FROM proposals WHERE user_id = ? AND routine_id = ? AND status = 'pending'",
                    (user_id, routine_id),
                ).fetchall()
                for row in older:
                    c.execute(
                        "UPDATE proposals SET status = 'superseded', decided_at = ?, seq = ? WHERE id = ?",
                        (proposal["created_at"], next_seq(c), row["id"]),
                    )
            c.execute(
                "INSERT INTO proposals (id, user_id, routine_id, base_revision, name, content, rationale, validation, "
                "status, author, created_at, idempotency_key, seq, send_to) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    proposal["id"],
                    user_id,
                    routine_id,
                    base,
                    proposal["name"],
                    json.dumps(content, ensure_ascii=False),
                    rationale,
                    json.dumps(validation, ensure_ascii=False),
                    "pending",
                    principal.actor,
                    proposal["created_at"],
                    idempotency_key,
                    next_seq(c),
                    json.dumps(send_to, ensure_ascii=False) if send_to else None,
                ),
            )
        # What goes to someone else is always read by the person first.
        if principal.direct and not send_to and self.profile(user_id).get("ai_can_apply"):
            return self.decide(principal, proposal["id"], "approve", author=principal.actor)
        return proposal

    def decide(
        self, principal: Principal, proposal_id: str, decision: str, author: str | None = None
    ) -> dict[str, Any]:
        """Approves (stores the content as the routine's next revision), rejects or withdraws a proposal."""
        if not principal.can_write:
            raise StoreError("forbidden", "this token cannot write")
        status = {"approve": "approved", "reject": "rejected", "withdraw": "superseded"}.get(decision)
        if status is None:
            raise StoreError("validation_failed", "decision must be approve or reject")
        proposal = self.proposal(proposal_id, principal)
        if proposal["status"] != "pending":
            raise StoreError("conflict", f"the proposal is already {proposal['status']}")
        result: dict[str, Any] = {}
        if status == "approved" and not proposal.get("send_to"):
            routine_id = proposal["routine_id"] or str(uuid.uuid4())
            current = self.get("routine", routine_id, principal.user_id) or {"folder_id": None, "position": 0}
            doc = {
                **current,
                "id": routine_id,
                "name": proposal["name"],
                "content": with_days(proposal["content"], current.get("content") or {}),
                "comment": proposal["rationale"],
                "updated_at": now_iso(),
                "deleted_at": None,
            }
            writer = Principal(principal.user_id, principal.user_name, "read_write", author or proposal["author"])
            saved = self.put("routine", routine_id, writer, doc)
            result = {"routine_id": routine_id, "revision": saved["revision"]}
        decided = now_iso()
        with self.db.connect() as c:
            c.execute(
                "UPDATE proposals SET status = ?, decided_at = ?, routine_id = COALESCE(?, routine_id), seq = ? "
                "WHERE id = ?",
                (status, decided, result.get("routine_id"), next_seq(c), proposal_id),
            )
        return {**self.proposal(proposal_id, principal), **result}
