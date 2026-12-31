# SPDX-License-Identifier: AGPL-3.0-or-later
"""Codes that give a copy of a gym, or pass the gym itself to a new owner (docs/api.md, "Gyms")."""

import json
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Request

from .codes import Attempts, clean_code, new_code
from .db import Database, Principal, _iso, hash_token, next_seq, now_iso
from .store import Store

LIFE = timedelta(hours=24)
#: What is in a gym, without whose it is and who else uses it.
GIVEN = ("name", "notes", "stations", "equipment")


def add_gym_code_routes(
    app: FastAPI,
    db: Database,
    own: Any,
    body: Callable[[Request], Awaitable[dict[str, Any]]],
    api_error: type[Exception],
) -> None:
    Own = Annotated[Principal, Depends(own)]
    store = Store(db)
    attempts = Attempts()

    def mine(gym_id: str, who: Principal) -> str:
        gym = store.get("gym", gym_id.lower(), who.user_id)
        if gym is None or gym.get("deleted_at"):
            raise api_error(404, "not_found", "gym not found")
        if gym.get("owner_user_id") != who.user_id:
            raise api_error(403, "forbidden", "only the owner can share this gym")
        return gym["id"]

    @app.post("/api/v1/gyms/{gym_id}/code")
    def share(gym_id: str, who: Own) -> dict[str, str]:
        return made(gym_id, who, owner=False)

    @app.post("/api/v1/gyms/{gym_id}/owner-code")
    def give(gym_id: str, who: Own) -> dict[str, str]:
        return made(gym_id, who, owner=True)

    def made(gym_id: str, who: Principal, owner: bool) -> dict[str, str]:
        gym_id, code = mine(gym_id, who), new_code()
        now = datetime.now(UTC)
        expires = _iso(now + LIFE)
        with db.connect() as c:
            c.execute("DELETE FROM gym_codes WHERE gym_id = ? OR expires_at <= ?", (gym_id, _iso(now)))
            c.execute(
                "INSERT INTO gym_codes (code_hash, gym_id, user_id, expires_at, owner) VALUES (?, ?, ?, ?, ?)",
                (hash_token(clean_code(code)), gym_id, who.user_id, expires, owner),
            )
        return {"code": code, "expires_at": expires}

    @app.delete("/api/v1/gyms/{gym_id}/code")
    def stop(gym_id: str, who: Own) -> dict[str, str]:
        gym_id = mine(gym_id, who)
        with db.connect() as c:
            c.execute("DELETE FROM gym_codes WHERE gym_id = ?", (gym_id,))
        return {"id": gym_id}

    async def found(request: Request) -> tuple[str, dict[str, Any], bool]:
        """The code of a request, what is in its gym and whether it passes the gym itself."""
        code = clean_code((await body(request)).get("code"))
        if attempts.blocked():
            raise api_error(429, "too_many_attempts", "too many wrong codes, try again in a minute")
        with db.connect() as c:
            row = c.execute(
                "SELECT gym_id, user_id, owner FROM gym_codes WHERE code_hash = ? AND expires_at > ?",
                (hash_token(code), now_iso()),
            ).fetchone()
        gym = store.get("gym", row["gym_id"], row["user_id"]) if row else None
        # A code goes with its gym: also when the gym now belongs to someone else.
        if gym is None or gym.get("deleted_at") or gym.get("owner_user_id") != row["user_id"]:
            attempts.failed()
            raise api_error(404, "wrong_code", "the code is wrong or expired")
        return code, gym, bool(row["owner"])

    @app.post("/api/v1/gym-codes")
    async def read(request: Request, who: Own) -> dict[str, Any]:
        _, gym, owner = await found(request)
        return {"gym": {k: gym[k] for k in GIVEN if k in gym}, "owner": owner}

    @app.post("/api/v1/gym-codes/owner")
    async def accept(request: Request, who: Own) -> dict[str, str]:
        code, gym, owner = await found(request)
        if not owner:
            raise api_error(400, "invalid_document", "this code gives a copy, not the gym")
        if gym["owner_user_id"] == who.user_id:
            raise api_error(409, "already_owner", "the gym already belongs to this person")
        with db.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            # Read again inside the transaction: a code works once, and the gym may have changed in the meantime.
            used = c.execute(
                "DELETE FROM gym_codes WHERE code_hash = ? AND owner = 1 RETURNING gym_id, user_id", (hash_token(code),)
            ).fetchone()
            row = (
                used
                and c.execute(
                    "SELECT document FROM docs WHERE kind = 'gym' AND id = ? AND user_id = ? AND deleted = 0",
                    (used["gym_id"], used["user_id"]),
                ).fetchone()
            )
            if not row:
                raise api_error(404, "wrong_code", "the code is wrong or expired")
            # It stays shared where the new owner is too. Whoever gives it must be among them, or would lose it.
            groups = [
                r["group_id"]
                for r in c.execute(
                    "SELECT s.group_id FROM gym_shares s JOIN memberships m ON m.group_id = s.group_id "
                    "WHERE s.gym_id = ? AND m.user_id = ? ORDER BY s.rowid",
                    (used["gym_id"], who.user_id),
                )
            ]
            theirs = {
                r["group_id"]
                for r in c.execute("SELECT group_id FROM memberships WHERE user_id = ?", (used["user_id"],))
            }
            if not theirs & set(groups):
                raise api_error(409, "not_shared", "the gym is not shared with a group of both")
            doc = json.loads(row["document"])
            now = max(now_iso(), str(doc["updated_at"]))
            doc |= {"owner_user_id": who.user_id, "group_ids": groups, "updated_at": now}
            c.execute("DELETE FROM gym_shares WHERE gym_id = ?", (used["gym_id"],))
            # Who had it by an invitation was invited by the owner before; the new one could not take it back.
            c.execute("DELETE FROM gym_people WHERE gym_id = ?", (used["gym_id"],))
            c.executemany(
                "INSERT INTO gym_shares (gym_id, group_id) VALUES (?, ?)", [(used["gym_id"], g) for g in groups]
            )
            c.execute(
                "UPDATE docs SET user_id = ?, updated_at = ?, document = ?, seq = ? WHERE kind = 'gym' AND id = ?",
                (who.user_id, now, json.dumps(doc, ensure_ascii=False), next_seq(c), used["gym_id"]),
            )
        return {"id": used["gym_id"]}
