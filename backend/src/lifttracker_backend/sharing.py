# SPDX-License-Identifier: AGPL-3.0-or-later
"""Routines sent to a friend, on this server or on the other one (docs/shared-routine.md)."""

import json
import uuid
from collections.abc import Awaitable, Callable
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Request
from starlette.concurrency import run_in_threadpool

from .coaching import friends
from .copying import AWAY, Copier, Unreachable
from .db import Database, Principal, now_iso
from .store import StoreError, check_numbers

#: What travels; whatever else is sent is left out.
FIELDS = ("name", "content", "exercises", "message", "gym")
MAX_BYTES = 128 * 1024
MAX_NAME = 120
MAX_MESSAGE = 500
MAX_EXERCISES = 60
MAX_DEPTH = 10
#: Waiting at the same time for one person, from one friend and from all of them.
MAX_FROM_ONE = 5
MAX_WAITING = 30


def too_deep(value: Any, left: int = MAX_DEPTH) -> bool:
    """Stored once, a value nested without end would break every later answer to who receives it."""
    inside = value.values() if isinstance(value, dict) else value if isinstance(value, list) else ()
    return left == 0 or any(too_deep(v, left - 1) for v in inside)


def problem(doc: dict[str, Any]) -> str | None:
    """Only the size and the outline: the app reads every value again before it shows or saves it."""
    if too_deep(doc):
        return "the document is nested too deeply"
    name, content, own = doc.get("name"), doc.get("content"), doc.get("exercises", [])
    if not isinstance(name, str) or not name.strip() or len(name) > MAX_NAME:
        return f"name must be a text of 1 to {MAX_NAME} characters"
    exercises = content.get("exercises") if isinstance(content, dict) else None
    if not isinstance(exercises, list) or not 1 <= len(exercises) <= MAX_EXERCISES:
        return f"content.exercises must have 1 to {MAX_EXERCISES} exercises"
    if not all(isinstance(e, dict) for e in exercises):
        return "every exercise must be an object"
    if not isinstance(own, list) or len(own) > MAX_EXERCISES or not all(isinstance(e, dict) for e in own):
        return "exercises must be a list of objects"
    message = doc.get("message")
    if message is not None and (not isinstance(message, str) or len(message) > MAX_MESSAGE):
        return f"message must be a text of at most {MAX_MESSAGE} characters"
    if doc.get("gym") is not None and not isinstance(doc["gym"], dict):
        return "gym must be an object"
    try:
        check_numbers(doc)
    except StoreError as e:
        return e.message
    if len(json.dumps(doc, ensure_ascii=False).encode("utf-8", "replace")) > MAX_BYTES:
        return "the routine is too large"
    return None


def add_sharing_routes(
    app: FastAPI,
    db: Database,
    copier: Copier | None,
    own: Any,
    body: Callable[[Request], Awaitable[dict[str, Any]]],
    api_error: type[Exception],
) -> None:
    Own = Annotated[Principal, Depends(own)]

    def away(call: Callable[[Copier], Any]) -> Any:
        if copier is None:
            raise api_error(403, "not_shared", "this person does not share anything with you")
        try:
            return call(copier)
        except Unreachable as e:
            raise api_error(502, "unreachable", "the other server does not answer") from e

    @app.post("/api/v1/friends/{person_id}/routines")
    async def send(person_id: str, request: Request, who: Own) -> dict[str, str]:
        doc = await body(request)
        doc = {k: doc[k] for k in FIELDS if doc.get(k) is not None}
        wrong = problem(doc)
        if wrong:
            raise api_error(400, "invalid_document", wrong)
        if person_id.startswith(AWAY):
            answer = await run_in_threadpool(away, lambda c: c.send_routine(who.user_id, person_id, doc))
            if answer.status != 200:
                error = answer.body.get("error")
                if error in ("too_many", "not_shared"):
                    raise api_error(answer.status, error, "the other server did not take the routine")
                # Older than these routes, or in trouble: for the person it is the same.
                raise api_error(502, "unreachable", "the other server did not take the routine")
            return {"id": AWAY + str(answer.body.get("id"))[:40]}
        person_id, sent_id = person_id.lower(), str(uuid.uuid4())
        with db.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            if person_id not in {f["id"] for f in friends(c, who.user_id)}:
                raise api_error(403, "not_shared", "this person does not share anything with you")
            # The same routine sent again takes the place of the one still waiting.
            c.execute(
                "DELETE FROM received_routines WHERE user_id = ? AND from_id = ? AND name = ?",
                (person_id, who.user_id, doc["name"]),
            )
            waiting = c.execute(
                "SELECT COUNT(*) AS n, COALESCE(SUM(from_id = ?), 0) AS mine FROM received_routines WHERE user_id = ?",
                (who.user_id, person_id),
            ).fetchone()
            if waiting["n"] >= MAX_WAITING or waiting["mine"] >= MAX_FROM_ONE:
                raise api_error(409, "too_many", "too many routines are still waiting for an answer")
            c.execute(
                "INSERT INTO received_routines (id, user_id, from_id, name, document, sent_at) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (sent_id, person_id, who.user_id, doc["name"], json.dumps(doc, ensure_ascii=False), now_iso()),
            )
        return {"id": sent_id}

    @app.get("/api/v1/me/received")
    def received(who: Own) -> dict[str, Any]:
        with db.connect() as c:
            rows = c.execute(
                "SELECT r.id, r.sent_at, r.document, r.from_id, u.name AS sender FROM received_routines r "
                "JOIN users u ON u.id = r.from_id WHERE r.user_id = ? ORDER BY r.sent_at DESC",
                (who.user_id,),
            ).fetchall()
        return {
            "routines": [
                {
                    "id": r["id"],
                    "from": {"id": r["from_id"], "name": r["sender"]},
                    "sent_at": r["sent_at"],
                    "routine": json.loads(r["document"]),
                }
                for r in rows
            ]
        }

    @app.get("/api/v1/me/copy/received")
    def received_there(who: Own) -> dict[str, Any]:
        return {"routines": away(lambda c: c.received(who.user_id)) if copier else []}

    @app.delete("/api/v1/me/received/{sent_id}")
    def answered(sent_id: str, who: Own) -> dict[str, str]:
        if sent_id.startswith(AWAY):
            if not away(lambda c: c.received_done(who.user_id, sent_id)):
                raise api_error(502, "unreachable", "the other server did not answer")
            return {"id": sent_id}
        with db.connect() as c:
            c.execute("DELETE FROM received_routines WHERE id = ? AND user_id = ?", (sent_id.lower(), who.user_id))
        return {"id": sent_id}
