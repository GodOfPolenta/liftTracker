# SPDX-License-Identifier: AGPL-3.0-or-later
"""HTTP API (docs/api.md)."""

import asyncio
import hashlib
import hmac
import json
import os
import re
import tempfile
import threading
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse
from mcp.server.transport_security import TransportSecuritySettings
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, ValidationError
from starlette.routing import Route

from . import __version__
from .access import add_access_routes
from .animations import keep_updated
from .assistant import Assistant
from .coaching import PERSON_HEADER, acting, allowed, shown_workout
from .config import Settings, load_settings
from .copying import COPY_HEADER, AwayMiddleware, Copier, sends_copies
from .db import Database, Principal, next_seq, now_iso
from .events import add_event_routes
from .feedback import Feedback
from .garmin import add_garmin_routes
from .guard import GuardMiddleware
from .health import add_health_routes
from .heart import problem as heart_problem
from .hub import add_hub_routes
from .in_progress import InProgress, add_in_progress_routes
from .mcp_server import AuthMiddleware, create_mcp
from .stats import pauses_problem
from .store import Store, check_numbers
from .web import add_web_routes

WORKOUT_SCHEMA = "lifttracker.workout/1"
UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
CHUNK = 1024 * 1024


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, **extra: Any) -> None:
        self.status = status
        self.code = code
        self.message = message
        self.extra = extra


class Flexible(BaseModel):
    model_config = ConfigDict(extra="allow")


class SetDoc(Flexible):
    id: str
    position: int
    completed: bool = False


class ExerciseRef(Flexible):
    id: str
    name: str


class WorkoutExerciseDoc(Flexible):
    id: str
    position: int
    exercise: ExerciseRef
    sets: list[SetDoc] = Field(default_factory=list)


class RecordingRef(Flexible):
    id: str
    sha256: str | None = None


class WorkoutDoc(Flexible):
    schema_: str = Field(alias="schema")
    id: str
    name: str
    started_at: AwareDatetime
    ended_at: AwareDatetime | None = None
    updated_at: AwareDatetime
    exercises: list[WorkoutExerciseDoc] = Field(default_factory=list)
    recordings: list[RecordingRef] = Field(default_factory=list)


def check_id(value: str) -> str:
    if not UUID_RE.match(value):
        raise ApiError(400, "invalid_id", "ids are UUID strings")
    return value.lower()


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    db = Database(settings.db_path)
    settings.recordings_dir.mkdir(parents=True, exist_ok=True)

    def save_workout_for_mcp(user_id: str, workout_id: str, raw: Any) -> dict[str, str]:
        return save_workout(user_id, workout_id, raw)

    copier = Copier(db, settings.copy_url) if settings.copy_url else None
    feedback = Feedback(db, copier)
    in_progress = InProgress(db)
    mcp = create_mcp(db, settings, save_workout_for_mcp, ApiError, feedback, in_progress, copier)
    # Stateless JSON responses: no session state to keep; Host checks are off because the
    # bearer token (checked by AuthMiddleware) is what protects the endpoint.
    mcp_app = mcp.streamable_http_app(
        streamable_http_path="/mcp",
        stateless_http=True,
        json_response=True,
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        cleaning = asyncio.create_task(app.state.assistant.keep_clean())
        if copier is not None:
            threading.Thread(target=copier.run, name="copies", daemon=True).start()
        stop = threading.Event()
        if settings.animations_manifest is not None:
            threading.Thread(target=keep_updated, args=(settings, stop), name="animations", daemon=True).start()
        async with mcp.session_manager.run():
            yield
        stop.set()
        cleaning.cancel()
        if copier is not None:
            copier.stop()

    app = FastAPI(
        title="liftTracker backend",
        version=__version__,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )
    app.state.db = db
    app.state.copier = copier
    app.state.feedback = feedback
    app.router.routes.append(Route("/mcp", AuthMiddleware(mcp_app, db, settings.public_url)))

    @app.exception_handler(ApiError)
    async def api_error(_: Request, e: ApiError) -> JSONResponse:
        return JSONResponse({"error": e.code, "message": e.message, **e.extra}, status_code=e.status)

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, e: HTTPException) -> JSONResponse:
        return JSONResponse({"error": "http_error", "message": str(e.detail)}, status_code=e.status_code)

    def current_principal(request: Request, authorization: Annotated[str | None, Header()] = None) -> Principal:
        scheme, _, token = (authorization or "").partition(" ")
        if scheme.lower() != "bearer" or not token:
            raise ApiError(401, "unauthorized", "a bearer token is required")
        principal = db.principal_for_token(token.strip())
        if principal is None:
            raise ApiError(401, "unauthorized", "unknown or revoked token")
        if not principal.health:
            # Health data is taken out of the answers of the MCP server, not of these.
            raise ApiError(403, "forbidden", "this key only opens /mcp")
        if COPY_HEADER in request.headers and sends_copies(db, principal.user_id):
            raise ApiError(409, "sends_copies", "a profile that sends copies does not take any")
        person = request.headers.get(PERSON_HEADER)
        if not person:
            return principal
        other = acting(db, principal, person)
        if other is None:
            raise ApiError(403, "not_shared", "this person does not share anything with you")
        if not allowed(request.method, request.url.path, other.level):
            raise ApiError(403, "forbidden", "this cannot be done for someone else")
        return other

    def current_user(principal: Annotated[Principal, Depends(current_principal)]) -> str:
        return principal.user_id

    def current_writer(principal: Annotated[Principal, Depends(current_principal)]) -> str:
        if not principal.can_write:
            raise ApiError(403, "forbidden", "this token cannot write")
        return principal.user_id

    User = Annotated[str, Depends(current_user)]
    Writer = Annotated[str, Depends(current_writer)]

    def save_workout(user_id: str, workout_id: str, raw: Any) -> dict[str, str]:
        try:
            doc = WorkoutDoc.model_validate(raw)
        except (ValueError, ValidationError) as e:
            raise ApiError(400, "invalid_document", f"not a valid workout document: {e}") from e
        if doc.schema_ != WORKOUT_SCHEMA:
            raise ApiError(400, "unsupported_schema", f"expected schema {WORKOUT_SCHEMA}")
        if doc.id.lower() != workout_id:
            raise ApiError(400, "id_mismatch", "the document id differs from the path")
        check_numbers(raw)
        wrong = heart_problem(raw.get("heart_rate")) or pauses_problem(raw.get("pauses"))
        if wrong:
            raise ApiError(400, "invalid_document", wrong)
        updated_at = doc.updated_at.isoformat()
        with db.connect() as c:
            row = c.execute("SELECT user_id, updated_at, document FROM workouts WHERE id = ?", (workout_id,)).fetchone()
            if row is not None and row["user_id"] != user_id:
                raise ApiError(404, "not_found", "workout not found")
            if row is not None and datetime.fromisoformat(row["updated_at"]) > doc.updated_at:
                raise ApiError(409, "stale_document", "the stored copy is newer", updated_at=row["updated_at"])
            if row is not None and "heart_rate" not in raw:
                # A writer that does not know the heart rate must not lose it.
                kept = json.loads(row["document"]).get("heart_rate")
                if kept:
                    raw = {**raw, "heart_rate": kept}
            values = (
                doc.name,
                doc.started_at.isoformat(),
                doc.ended_at.isoformat() if doc.ended_at else None,
                updated_at,
                len(doc.exercises),
                sum(len(e.sets) for e in doc.exercises),
                len(doc.recordings),
                json.dumps(raw, ensure_ascii=False),
                now_iso(),
                next_seq(c),
            )
            if row is None:
                c.execute(
                    "INSERT INTO workouts (name, started_at, ended_at, updated_at, exercise_count, set_count, "
                    "recording_count, document, received_at, seq, id, user_id) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (*values, workout_id, user_id),
                )
            else:
                c.execute(
                    "UPDATE workouts SET name = ?, started_at = ?, ended_at = ?, updated_at = ?, exercise_count = ?, "
                    "set_count = ?, recording_count = ?, document = ?, received_at = ?, seq = ? WHERE id = ?",
                    (*values, workout_id),
                )
        if doc.ended_at and not raw.get("deleted_at") and isinstance(raw.get("routine_id"), str):
            Store(db).end_one_off(user_id, raw["routine_id"])
        return {"id": workout_id, "updated_at": updated_at}

    app.state.assistant = Assistant(db, settings, mcp, feedback)
    add_access_routes(app, db, settings, current_principal, ApiError, app.state.assistant)
    add_hub_routes(app, db, settings, current_principal, ApiError, save_workout)
    add_health_routes(app, db, current_principal, ApiError)
    add_event_routes(app, settings, current_principal, ApiError)
    add_in_progress_routes(app, in_progress, current_principal, ApiError)
    add_garmin_routes(app, db, app.state.attempts, current_principal, ApiError)

    @app.get("/healthz")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.put("/api/v1/workouts/{workout_id}")
    async def put_workout(
        workout_id: str,
        request: Request,
        user_id: Writer,
        principal: Annotated[Principal, Depends(current_principal)],
    ) -> dict[str, str]:
        workout_id = check_id(workout_id)
        try:
            raw = await request.json()
        except ValueError as e:
            raise ApiError(400, "invalid_document", f"not a valid workout document: {e}") from e
        if principal.actor == "user":
            return save_workout(user_id, workout_id, raw)
        with db.connect() as c:
            row = c.execute(
                "SELECT document FROM workouts WHERE id = ? AND user_id = ?", (workout_id, user_id)
            ).fetchone()
        saved = save_workout(user_id, workout_id, raw)
        db.log_change(principal, "rest", "workout", workout_id, None, json.loads(row["document"]) if row else None)
        return saved

    @app.get("/api/v1/workouts")
    def list_workouts(
        user_id: User,
        since: Annotated[AwareDatetime | None, Query()] = None,
        limit: Annotated[int, Query(ge=1, le=500)] = 50,
    ) -> dict[str, list[dict[str, Any]]]:
        with db.connect() as c:
            rows = c.execute(
                "SELECT id, name, started_at, ended_at, updated_at, exercise_count, set_count, recording_count "
                "FROM workouts WHERE user_id = ? ORDER BY started_at DESC",
                (user_id,),
            ).fetchall()
        items = [dict(r) for r in rows if since is None or datetime.fromisoformat(r["updated_at"]) >= since]
        return {"workouts": items[:limit]}

    @app.get("/api/v1/workouts/{workout_id}")
    def get_workout(workout_id: str, who: Annotated[Principal, Depends(current_principal)]) -> JSONResponse:
        workout_id = check_id(workout_id)
        with db.connect() as c:
            row = c.execute(
                "SELECT document FROM workouts WHERE id = ? AND user_id = ?", (workout_id, who.user_id)
            ).fetchone()
        if row is None:
            raise ApiError(404, "not_found", "workout not found")
        return JSONResponse(shown_workout(who, json.loads(row["document"])))

    @app.put("/api/v1/recordings/{recording_id}")
    async def put_recording(
        recording_id: str,
        request: Request,
        user_id: Writer,
        x_sha256: Annotated[str, Header()],
        x_workout_id: Annotated[str | None, Header()] = None,
    ) -> dict[str, Any]:
        recording_id = check_id(recording_id)
        expected = x_sha256.strip().lower()
        if not SHA256_RE.match(expected):
            raise ApiError(400, "invalid_sha256", "X-Sha256 must be a hex SHA-256")
        workout_id = check_id(x_workout_id) if x_workout_id else None
        with db.connect() as c:
            row = c.execute("SELECT user_id, sha256 FROM recordings WHERE id = ?", (recording_id,)).fetchone()
        if row is not None:
            if row["user_id"] != user_id:
                raise ApiError(404, "not_found", "recording not found")
            if row["sha256"] != expected:
                raise ApiError(409, "different_content", "a recording with this id and another hash exists")
            return {"id": recording_id, "sha256": expected, "stored": False}

        user_dir = settings.recordings_dir / user_id
        user_dir.mkdir(parents=True, exist_ok=True)
        digest = hashlib.sha256()
        size = 0
        fd, tmp_name = tempfile.mkstemp(dir=user_dir, suffix=".part")
        tmp = Path(tmp_name)
        try:
            with os.fdopen(fd, "wb") as f:
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > settings.max_recording_bytes:
                        raise ApiError(413, "too_large", "the recording exceeds the size limit")
                    digest.update(chunk)
                    f.write(chunk)
            actual = digest.hexdigest()
            if not hmac.compare_digest(actual, expected):
                raise ApiError(400, "sha256_mismatch", "the body does not match X-Sha256")
            target = user_dir / f"{recording_id}.lt-rec.zip"
            tmp.replace(target)
        finally:
            tmp.unlink(missing_ok=True)
        with db.connect() as c:
            c.execute(
                "INSERT INTO recordings (id, user_id, workout_id, sha256, size_bytes, uploaded_at, path) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    recording_id,
                    user_id,
                    workout_id,
                    actual,
                    size,
                    now_iso(),
                    str(target.relative_to(settings.data_dir)),
                ),
            )
        return {"id": recording_id, "sha256": actual, "stored": True}

    @app.get("/api/v1/recordings")
    def list_recordings(
        user_id: User, workout_id: Annotated[str | None, Query()] = None
    ) -> dict[str, list[dict[str, Any]]]:
        query = "SELECT id, workout_id, sha256, size_bytes, uploaded_at FROM recordings WHERE user_id = ?"
        args = [user_id]
        if workout_id is not None:
            query += " AND workout_id = ?"
            args.append(check_id(workout_id))
        with db.connect() as c:
            rows = c.execute(query + " ORDER BY uploaded_at DESC", args).fetchall()
        return {"recordings": [dict(r) for r in rows]}

    @app.get("/api/v1/recordings/{recording_id}")
    def get_recording(recording_id: str, user_id: User) -> FileResponse:
        recording_id = check_id(recording_id)
        with db.connect() as c:
            row = c.execute(
                "SELECT path FROM recordings WHERE id = ? AND user_id = ?", (recording_id, user_id)
            ).fetchone()
        if row is None:
            raise ApiError(404, "not_found", "recording not found")
        return FileResponse(
            settings.data_dir / row["path"],
            media_type="application/zip",
            filename=f"{recording_id}.lt-rec.zip",
        )

    app.add_middleware(AwayMiddleware, db=db, copier=copier)
    app.add_middleware(GuardMiddleware)
    if settings.web_dir is not None and (settings.web_dir / "index.html").is_file():
        add_web_routes(app, settings.web_dir)
    return app
