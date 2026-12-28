# SPDX-License-Identifier: AGPL-3.0-or-later
"""What people say about the app: written in the chat, read by the administrator only (docs/assistant.md)."""

import uuid
from collections.abc import Awaitable, Callable
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Request
from starlette.concurrency import run_in_threadpool

from . import __version__
from .copying import AWAY, Copier, Unreachable
from .db import Database, Principal, now_iso

KINDS = ("problem", "idea")
MAX_TEXT = 1500
SHOWN = 200
_FIELDS = ("id", "at", "name", "kind", "text", "version")


class Feedback:
    def __init__(self, db: Database, copier: Copier | None) -> None:
        self._db = db
        self._copier = copier

    # The person who writes it.

    def draft(self, user_id: str, kind: Any, text: Any) -> dict[str, str]:
        text = text.strip() if isinstance(text, str) else ""
        if kind not in KINDS or not text or len(text) > MAX_TEXT:
            raise ValueError(f"kind must be one of {', '.join(KINDS)} and text 1 to {MAX_TEXT} characters")
        doc = {"id": str(uuid.uuid4()), "kind": kind, "text": text}
        with self._db.connect() as c:
            c.execute(
                "INSERT INTO feedback (id, user_id, at, kind, text, version, status) "
                "VALUES (?, ?, ?, ?, ?, ?, 'draft')",
                (doc["id"], user_id, now_iso(), kind, text, __version__),
            )
        return doc

    def decide(self, user_id: str, feedback_id: str, send: bool) -> str | None:
        """The status it has now; None when the person has no such feedback."""
        with self._db.connect() as c:
            c.execute(
                "UPDATE feedback SET status = ?, at = ? WHERE id = ? AND user_id = ? AND status = 'draft'",
                ("sent" if send else "dismissed", now_iso(), feedback_id, user_id),
            )
            row = c.execute("SELECT status FROM feedback WHERE id = ? AND user_id = ?", (feedback_id, user_id))
            found = row.fetchone()
        return found["status"] if found else None

    # The administrator.

    def here(self) -> list[dict[str, Any]]:
        with self._db.connect() as c:
            rows = c.execute(
                "SELECT f.id, f.at, u.name, f.kind, f.text, f.version FROM feedback f JOIN users u ON u.id = f.user_id "
                "WHERE f.status = 'sent' ORDER BY f.at DESC, f.rowid DESC LIMIT ?",
                (SHOWN,),
            ).fetchall()
        return [dict(r) for r in rows]

    def away(self, user_id: str) -> dict[str, Any] | None:
        """That of the server the copies go to, for who is administrator there too."""
        state = self._copier.state(user_id) if self._copier else None
        if self._copier is None or state is None or state["connected"] is None:
            return None
        try:
            answer = self._copier.read(user_id, "/feedback")
        except Unreachable:
            return {"server": state["server"], "feedback": None}
        found = answer.body.get("feedback") if answer.status == 200 else None
        if not isinstance(found, list):
            return None
        kept = [
            {k: f[k][: MAX_TEXT if k == "text" else 60] for k in _FIELDS} | {"id": AWAY + f["id"]}
            for f in found[:SHOWN]
            if isinstance(f, dict) and all(isinstance(f.get(k), str) for k in _FIELDS) and f["kind"] in KINDS
        ]
        return {"server": state["server"], "feedback": kept}

    def done(self, user_id: str, feedback_id: str) -> bool:
        """Takes one off the list, here or over there. Unreachable when the other server does not answer."""
        if feedback_id.startswith(AWAY):
            return self._copier is not None and self._copier.feedback_done(user_id, feedback_id)
        with self._db.connect() as c:
            query = "UPDATE feedback SET status = 'done' WHERE id = ? AND status IN ('sent', 'done')"
            return c.execute(query, (feedback_id,)).rowcount > 0


def add_feedback_routes(
    app: FastAPI,
    feedback: Feedback,
    administrator: Callable[..., Principal],
    body: Callable[[Request], Awaitable[dict[str, Any]]],
    api_error: type[Exception],
) -> None:
    Admin = Annotated[Principal, Depends(administrator)]

    @app.get("/api/v1/feedback")
    def list_feedback(who: Admin) -> dict[str, Any]:
        return {"feedback": feedback.here(), "away": feedback.away(who.user_id)}

    @app.put("/api/v1/feedback/{feedback_id}")
    async def feedback_done(feedback_id: str, who: Admin, request: Request) -> dict[str, Any]:
        if (await body(request)).get("done") is not True:
            raise api_error(400, "invalid_document", "done must be true")
        try:
            found = await run_in_threadpool(feedback.done, who.user_id, feedback_id)
        except Unreachable as e:
            raise api_error(502, "unreachable", "the other server does not answer") from e
        if not found:
            raise api_error(404, "not_found", "feedback not found")
        return {"id": feedback_id}
