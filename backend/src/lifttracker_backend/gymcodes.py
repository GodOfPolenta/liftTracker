# SPDX-License-Identifier: AGPL-3.0-or-later
"""Codes that give a copy of a gym (docs/api.md, "Gyms"): nothing else of who shares it, and nothing that lasts."""

from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Request

from .codes import Attempts, clean_code, new_code
from .db import Database, Principal, _iso, hash_token, now_iso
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
        gym_id, code = mine(gym_id, who), new_code()
        now = datetime.now(UTC)
        expires = _iso(now + LIFE)
        with db.connect() as c:
            c.execute("DELETE FROM gym_codes WHERE gym_id = ? OR expires_at <= ?", (gym_id, _iso(now)))
            c.execute(
                "INSERT INTO gym_codes (code_hash, gym_id, user_id, expires_at) VALUES (?, ?, ?, ?)",
                (hash_token(clean_code(code)), gym_id, who.user_id, expires),
            )
        return {"code": code, "expires_at": expires}

    @app.delete("/api/v1/gyms/{gym_id}/code")
    def stop(gym_id: str, who: Own) -> dict[str, str]:
        gym_id = mine(gym_id, who)
        with db.connect() as c:
            c.execute("DELETE FROM gym_codes WHERE gym_id = ?", (gym_id,))
        return {"id": gym_id}

    @app.post("/api/v1/gym-codes")
    async def read(request: Request, who: Own) -> dict[str, Any]:
        doc = await body(request)
        if attempts.blocked():
            raise api_error(429, "too_many_attempts", "too many wrong codes, try again in a minute")
        with db.connect() as c:
            row = c.execute(
                "SELECT gym_id, user_id FROM gym_codes WHERE code_hash = ? AND expires_at > ?",
                (hash_token(clean_code(doc.get("code"))), now_iso()),
            ).fetchone()
        gym = store.get("gym", row["gym_id"], row["user_id"]) if row else None
        # A code goes with its gym: also when the gym now belongs to someone else.
        if gym is None or gym.get("deleted_at") or gym.get("owner_user_id") != row["user_id"]:
            attempts.failed()
            raise api_error(404, "wrong_code", "the code is wrong or expired")
        return {"gym": {k: gym[k] for k in GIVEN if k in gym}}
