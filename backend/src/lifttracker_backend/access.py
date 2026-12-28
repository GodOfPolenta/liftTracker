# SPDX-License-Identifier: AGPL-3.0-or-later
"""First run, pairing codes, devices, people and leaving (docs/api.md, "Access" and "Leaving"; ADR 0024)."""

import hmac
import secrets
import sqlite3
import time
from collections import deque
from collections.abc import Callable
from datetime import timedelta
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Request
from fastapi.responses import StreamingResponse
from starlette.concurrency import run_in_threadpool

from . import personal
from .assistant import Assistant, add_assistant_routes
from .coaching import add_coaching_routes
from .config import Settings
from .copying import add_copy_routes
from .db import Database, Principal
from .feedback import add_feedback_routes
from .oauth import add_oauth_routes

#: Crockford's base 32: no letter that looks like a digit, and no U.
ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
CODE_LENGTH = 8
DEVICE_CODE_LIFE = timedelta(minutes=10)
PERSON_CODE_LIFE = timedelta(hours=24)
MAX_NAME = 60
MAX_FAILURES = 10
FAILURE_WINDOW_S = 60.0


def new_code() -> str:
    text = "".join(secrets.choice(ALPHABET) for _ in range(CODE_LENGTH))
    return f"{text[:4]}-{text[4:]}"


def clean_code(value: Any) -> str:
    """The code as it is stored: capital letters, no separators, look-alikes read as digits."""
    text = value if isinstance(value, str) else ""
    text = "".join(text.upper().split()).replace("-", "")
    return text.translate(str.maketrans("OIL", "011"))


class Attempts:
    """Wrong codes of the last minute, for the whole server: there is no way to tell who is asking."""

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._failed: deque[float] = deque()

    def blocked(self) -> bool:
        while self._failed and self._failed[0] <= self._clock() - FAILURE_WINDOW_S:
            self._failed.popleft()
        return len(self._failed) >= MAX_FAILURES

    def failed(self) -> None:
        self._failed.append(self._clock())


def add_access_routes(
    app: FastAPI,
    db: Database,
    settings: Settings,
    current_principal: Callable[..., Principal],
    api_error: type[Exception],
    assistant: Assistant,
) -> None:
    attempts = Attempts()
    app.state.attempts = attempts

    def own_device(who: Annotated[Principal, Depends(current_principal)]) -> Principal:
        """A device of the person, not an assistant: whoever can connect devices can get any right."""
        if who.actor != "user" or not who.can_write:
            raise api_error(403, "forbidden", "this needs a device of the user that can write")
        return who

    def administrator(who: Annotated[Principal, Depends(own_device)]) -> Principal:
        if db.role(who.user_id) != "admin":
            raise api_error(403, "forbidden", "only the administrator of this server can do this")
        return who

    Own = Annotated[Principal, Depends(own_device)]
    Admin = Annotated[Principal, Depends(administrator)]

    async def body(request: Request) -> dict[str, Any]:
        # A page of another site can send a form or plain text here without asking the browser, but not JSON.
        if request.headers.get("content-type", "").partition(";")[0].strip().lower() != "application/json":
            raise api_error(415, "json_required", "the body must be application/json")
        try:
            doc = await request.json()
        except ValueError as e:
            raise api_error(400, "invalid_document", "the body is not JSON") from e
        if not isinstance(doc, dict):
            raise api_error(400, "invalid_document", "the body must be a JSON object")
        return doc

    def text(doc: dict[str, Any], field: str) -> str:
        value = doc.get(field)
        value = " ".join(value.split()) if isinstance(value, str) else ""
        if not value or len(value) > MAX_NAME or not value.isprintable():
            raise api_error(400, "invalid_document", f"{field} must be 1 to {MAX_NAME} characters")
        return value

    def check_attempts() -> None:
        if attempts.blocked():
            raise api_error(429, "too_many_attempts", "too many wrong codes, try again in a minute")

    @app.get("/api/v1/setup")
    def setup_state() -> dict[str, bool]:
        return {"needed": not db.has_users(), "code_required": settings.setup_code is not None}

    @app.post("/api/v1/setup")
    async def setup(request: Request) -> dict[str, Any]:
        doc = await body(request)
        name, label = text(doc, "name"), text(doc, "label")
        if db.has_users():
            raise api_error(409, "already_set_up", "this server already has a user")
        if settings.setup_code is not None:
            check_attempts()
            given = doc.get("setup_code")
            given = given.strip() if isinstance(given, str) else ""
            if not hmac.compare_digest(given.encode(), settings.setup_code.encode()):
                attempts.failed()
                raise api_error(403, "wrong_setup_code", "the setup code is wrong")
        user_id = db.create_first_user(name)
        if user_id is None:
            raise api_error(409, "already_set_up", "this server already has a user")
        return {"token": db.create_token(user_id, label), "user": {"id": user_id, "name": name}}

    @app.post("/api/v1/pairings/claim")
    async def claim(request: Request) -> dict[str, Any]:
        doc = await body(request)
        label = text(doc, "label")
        check_attempts()
        claimed = db.claim_pairing(clean_code(doc.get("code")), label)
        if claimed is None:
            attempts.failed()
            raise api_error(404, "wrong_code", "the code is wrong, already used or expired")
        token, user_id, name = claimed
        return {"token": token, "user": {"id": user_id, "name": name}}

    def pairing(user_id: str, life: timedelta) -> dict[str, str]:
        code = new_code()
        return {"code": code, "expires_at": db.create_pairing(user_id, clean_code(code), life)}

    @app.post("/api/v1/pairings")
    def pair(who: Own) -> dict[str, str]:
        return pairing(who.user_id, DEVICE_CODE_LIFE)

    @app.get("/api/v1/devices")
    def devices(who: Own, request: Request) -> dict[str, Any]:
        token = request.headers["authorization"].partition(" ")[2].strip()
        return {"devices": db.devices(who.user_id, token)}

    @app.delete("/api/v1/devices/{device_id}")
    def disconnect(device_id: str, who: Own) -> dict[str, str]:
        if not db.revoke_device(who.user_id, device_id):
            raise api_error(404, "not_found", "device not found")
        return {"id": device_id}

    @app.post("/api/v1/assistants")
    async def add_assistant(request: Request, who: Own) -> dict[str, str]:
        """A token for an assistant, shown this once: it can do less than a device (docs/api.md, "Conventions")."""
        doc = await body(request)
        write, health = doc.get("write", True), doc.get("health", True)
        if not isinstance(write, bool) or not isinstance(health, bool):
            raise api_error(400, "invalid_document", "write and health must be true or false")
        scope = "read_write" if write else "read"
        return {"token": db.create_token(who.user_id, text(doc, "label"), scope, "ai", health)}

    @app.get("/api/v1/people")
    def people(_: Admin) -> dict[str, Any]:
        return {"people": [p | {"assistant": assistant.summary(p["id"])} for p in db.people()]}

    @app.post("/api/v1/people")
    async def add_person(request: Request, _: Admin) -> dict[str, str]:
        doc = await body(request)
        name, group_id = text(doc, "name"), doc.get("group_id")
        if group_id is not None and not db.has_group(group_id):
            raise api_error(404, "not_found", "group not found")
        try:
            user_id = db.create_user(name, group_id)
        except sqlite3.IntegrityError as e:
            raise api_error(409, "name_taken", "there is already someone with this name") from e
        return {"id": user_id, "name": name, **pairing(user_id, PERSON_CODE_LIFE)}

    @app.post("/api/v1/people/{user_id}/pairings")
    def pair_person(user_id: str, _: Admin) -> dict[str, str]:
        if db.role(user_id) is None:
            raise api_error(404, "not_found", "person not found")
        return pairing(user_id, PERSON_CODE_LIFE)

    add_coaching_routes(app, db, own_device, administrator, body, text, api_error)

    add_copy_routes(app, db, app.state.copier, own_device, body, api_error)
    add_feedback_routes(app, app.state.feedback, administrator, body, api_error)

    add_assistant_routes(app, assistant, own_device, administrator, body, api_error)
    add_oauth_routes(app, db, settings, own_device, body, api_error)

    # Leaving.

    async def confirmed_delete(user_id: str, request: Request) -> dict[str, str]:
        """There is no way back: the request must name the person, and the administrator cannot leave."""
        name = db.user_name(user_id)
        if name is None:
            raise api_error(404, "not_found", "person not found")
        if (await body(request)).get("name") != name:
            raise api_error(400, "wrong_name", "name must be the name of the person to delete")
        if db.role(user_id) == "admin":
            raise api_error(409, "administrator", "the administrator cannot be deleted while the server is in use")
        await run_in_threadpool(personal.delete, db, settings, user_id)
        return {"id": user_id}

    @app.get("/api/v1/me/export")
    def export(who: Own) -> StreamingResponse:
        file, size = personal.export(db, settings, who.user_id)
        headers = {"Content-Length": str(size), "Content-Disposition": 'attachment; filename="lifttracker-export.zip"'}
        return StreamingResponse(personal.chunks(file), media_type="application/zip", headers=headers)

    @app.delete("/api/v1/me")
    async def leave(who: Own, request: Request) -> dict[str, str]:
        return await confirmed_delete(who.user_id, request)

    @app.delete("/api/v1/people/{user_id}")
    async def delete_person(user_id: str, _: Admin, request: Request) -> dict[str, str]:
        return await confirmed_delete(user_id, request)
