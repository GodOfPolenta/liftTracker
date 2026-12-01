# SPDX-License-Identifier: AGPL-3.0-or-later
"""Read-only MCP server (docs/mcp.md, "Implemented in backend 0.2")."""

import json
import zipfile
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any

from mcp.server.mcpserver import Context, MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import Field
from starlette.types import ASGIApp, Receive, Scope, Send

from . import __version__
from .config import Settings
from .db import Database

USER_KEY = "lifttracker_user_id"
READ_ONLY = ToolAnnotations(readOnlyHint=True, openWorldHint=False)
MAX_EVENTS = 5000

INSTRUCTIONS = """\
liftTracker: the user's own workout logger with wrist/bar sensors. Read-only access to the
workouts the phone app uploaded and to their raw sensor recordings (.lt-rec.zip).
Units are SI (load_kg, seconds); times are ISO 8601 UTC unless a field says otherwise.
To match these workouts with another tracker (for example one logged in another app), compare start
times and exercise names: exercise names are free text and may differ between apps.
Sets carry started_at/ended_at when known; recording events carry a wall-clock 'at'.
"""

DateArg = Annotated[
    str | None,
    Field(description="ISO 8601 date (UTC) or instant; filters on started_at"),
]


class AuthMiddleware:
    """Bearer-token check in front of the MCP app; the user id goes into the request state."""

    def __init__(self, app: ASGIApp, db: Database) -> None:
        self.app = app
        self.db = db

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            headers = dict(scope["headers"])
            scheme, _, token = headers.get(b"authorization", b"").decode("latin-1").partition(" ")
            user_id = self.db.user_for_token(token.strip()) if scheme.lower() == "bearer" and token else None
            if user_id is None:
                body = json.dumps({"error": "unauthorized", "message": "a valid bearer token is required"}).encode()
                await send(
                    {
                        "type": "http.response.start",
                        "status": 401,
                        "headers": [(b"content-type", b"application/json"), (b"www-authenticate", b"Bearer")],
                    }
                )
                await send({"type": "http.response.body", "body": body})
                return
            scope.setdefault("state", {})[USER_KEY] = user_id
        await self.app(scope, receive, send)


def parse_instant(value: str | None, name: str) -> datetime | None:
    if value is None or value == "":
        return None
    try:
        if len(value) == 10:
            return datetime.combine(date.fromisoformat(value), datetime.min.time(), UTC)
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as e:
        raise ToolError(f"validation_failed: {name} must be an ISO 8601 date or instant") from e
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def in_range(started_at: str | None, start: datetime | None, end: datetime | None) -> bool:
    if start is None and end is None:
        return True
    if started_at is None:
        return False
    t = datetime.fromisoformat(started_at.replace("Z", "+00:00"))
    return (start is None or t >= start) and (end is None or t < end)


def e1rm(sets: list[dict[str, Any]]) -> float | None:
    best = None
    for s in sets:
        load, reps = s.get("load_kg"), s.get("reps")
        if s.get("set_type") == "warmup" or not isinstance(load, int | float) or not isinstance(reps, int):
            continue
        if 1 <= reps <= 12 and load > 0:
            value = load * (1 + reps / 30)
            best = value if best is None else max(best, value)
    return round(best, 1) if best is not None else None


def recording_summary(path: Any, max_events: int) -> dict[str, Any]:
    try:
        with zipfile.ZipFile(path) as z:
            names = z.namelist()
            meta = json.loads(z.read("meta.json")) if "meta.json" in names else None
            labels = json.loads(z.read("labels.json")) if "labels.json" in names else None
            lines = z.read("events.jsonl").decode().splitlines() if "events.jsonl" in names else []
            entries = [{"name": i.filename, "size_bytes": i.file_size} for i in z.infolist()]
    except (zipfile.BadZipFile, ValueError, KeyError) as e:
        raise ToolError(f"validation_failed: the stored recording is not a readable .lt-rec.zip ({e})") from e
    clock = (meta or {}).get("phone_clock") or {}
    origin_ns = clock.get("monotonic_start_ns")
    try:
        wall = datetime.fromisoformat(clock["wall_clock_start"].replace("Z", "+00:00"))
    except (KeyError, AttributeError, ValueError):
        wall = None
    events = []
    for line in lines:
        if not line.strip():
            continue
        if len(events) >= max_events:
            break
        try:
            event = json.loads(line)
        except ValueError:
            continue
        t_ns = event.get("t_ns")
        if wall is not None and isinstance(origin_ns, int) and isinstance(t_ns, int):
            at = wall + timedelta(microseconds=(t_ns - origin_ns) / 1000)
            event["at"] = at.astimezone(UTC).isoformat().replace("+00:00", "Z")
        events.append(event)
    total = sum(1 for line in lines if line.strip())
    return {
        "meta": meta,
        "entries": entries,
        "events": events,
        "events_total": total,
        "events_truncated": total > len(events),
        "labels": labels,
    }


def create_mcp(db: Database, settings: Settings) -> MCPServer:
    mcp = MCPServer("liftTracker", instructions=INSTRUCTIONS, version=__version__)

    def user_of(ctx: Context) -> str:
        request = ctx.request_context.request
        user_id = getattr(request, "state", None) and getattr(request.state, USER_KEY, None)
        if not user_id:
            raise ToolError("forbidden: no authenticated user")
        return user_id

    def workout_rows(user_id: str, start: datetime | None, end: datetime | None) -> list[dict[str, Any]]:
        with db.connect() as c:
            rows = c.execute(
                "SELECT id, name, started_at, ended_at, updated_at, exercise_count, set_count, recording_count, "
                "document FROM workouts WHERE user_id = ? ORDER BY started_at DESC",
                (user_id,),
            ).fetchall()
        return [dict(r) for r in rows if in_range(r["started_at"], start, end)]

    @mcp.tool(annotations=READ_ONLY)
    def list_workouts(
        ctx: Context,
        from_date: DateArg = None,
        to_date: DateArg = None,
        cursor: Annotated[str | None, Field(description="next_cursor of the previous page")] = None,
        limit: Annotated[int, Field(ge=1, le=500)] = 50,
    ) -> dict[str, Any]:
        """List the user's workouts, newest first, with a short summary of each."""
        start, end = parse_instant(from_date, "from_date"), parse_instant(to_date, "to_date")
        try:
            offset = int(cursor) if cursor else 0
        except ValueError as e:
            raise ToolError("validation_failed: unknown cursor") from e
        rows = workout_rows(user_of(ctx), start, end)
        page = rows[offset : offset + limit]
        items = []
        for r in page:
            doc = json.loads(r.pop("document"))
            r["time_zone"] = doc.get("time_zone")
            r["exercises"] = [
                {
                    "name": (e.get("exercise") or {}).get("name"),
                    "completed_sets": sum(1 for s in e.get("sets", []) if s.get("completed")),
                }
                for e in sorted(doc.get("exercises", []), key=lambda e: e.get("position", 0))
            ]
            items.append(r)
        more = offset + limit < len(rows)
        return {"workouts": items, "next_cursor": str(offset + limit) if more else None}

    @mcp.tool(annotations=READ_ONLY)
    def get_workout(ctx: Context, workout_id: str) -> dict[str, Any]:
        """Full workout: exercises and sets as logged in the app, plus its uploaded sensor recordings."""
        user_id = user_of(ctx)
        with db.connect() as c:
            row = c.execute(
                "SELECT document FROM workouts WHERE id = ? AND user_id = ?", (workout_id.lower(), user_id)
            ).fetchone()
            recs = c.execute(
                "SELECT id, sha256, size_bytes, uploaded_at FROM recordings WHERE user_id = ? AND workout_id = ? "
                "ORDER BY uploaded_at",
                (user_id, workout_id.lower()),
            ).fetchall()
        if row is None:
            raise ToolError("not_found: workout not found")
        return {"workout": json.loads(row["document"]), "recordings_stored": [dict(r) for r in recs]}

    @mcp.tool(annotations=READ_ONLY)
    def get_exercise_history(
        ctx: Context,
        exercise: Annotated[str, Field(description="exercise catalog id, or part of its name (case-insensitive)")],
        from_date: DateArg = None,
        to_date: DateArg = None,
    ) -> dict[str, Any]:
        """All completed sets of one exercise over time, oldest first, with the session's estimated 1RM."""
        needle = exercise.strip().lower()
        if not needle:
            raise ToolError("validation_failed: exercise is empty")
        start, end = parse_instant(from_date, "from_date"), parse_instant(to_date, "to_date")
        sessions = []
        keys = ("set_type", "load_kg", "load_mode", "reps", "reps_left", "reps_right", "rpe", "rir")
        for r in reversed(workout_rows(user_of(ctx), start, end)):
            doc = json.loads(r["document"])
            for e in doc.get("exercises", []):
                ref = e.get("exercise") or {}
                if str(ref.get("id", "")).lower() != needle and needle not in str(ref.get("name", "")).lower():
                    continue
                sets = [
                    {k: s.get(k) for k in (*keys, "started_at", "ended_at") if s.get(k) is not None}
                    for s in sorted(e.get("sets", []), key=lambda s: s.get("position", 0))
                    if s.get("completed")
                ]
                sessions.append(
                    {
                        "workout_id": r["id"],
                        "started_at": r["started_at"],
                        "exercise": ref.get("name"),
                        "exercise_id": ref.get("id"),
                        "sets": sets,
                        "e1rm_kg": e1rm(sets),
                    }
                )
        return {"sessions": sessions}

    @mcp.tool(annotations=READ_ONLY)
    def list_recordings(
        ctx: Context,
        workout_id: str | None = None,
        from_date: DateArg = None,
        to_date: DateArg = None,
    ) -> dict[str, Any]:
        """Sensor recordings uploaded by the app (metadata only), newest first."""
        start, end = parse_instant(from_date, "from_date"), parse_instant(to_date, "to_date")
        query = (
            "SELECT r.id, r.workout_id, r.sha256, r.size_bytes, r.uploaded_at, w.started_at AS workout_started_at "
            "FROM recordings r LEFT JOIN workouts w ON w.id = r.workout_id AND w.user_id = r.user_id "
            "WHERE r.user_id = ?"
        )
        user_id = user_of(ctx)
        args = [user_id]
        if workout_id:
            query += " AND r.workout_id = ?"
            args.append(workout_id.lower())
        with db.connect() as c:
            rows = [dict(r) for r in c.execute(query + " ORDER BY r.uploaded_at DESC", args).fetchall()]
        starts = {}
        for w in workout_rows(user_id, None, None):
            for ref in json.loads(w["document"]).get("recordings", []):
                starts[str(ref.get("id", "")).lower()] = ref.get("started_at")
        items = []
        for r in rows:
            r["started_at"] = starts.get(r["id"])
            if in_range(r["started_at"] or r["workout_started_at"], start, end):
                items.append(r)
        return {"recordings": items}

    @mcp.tool(annotations=READ_ONLY)
    def get_recording(
        ctx: Context,
        recording_id: str,
        max_events: Annotated[int, Field(ge=0, le=MAX_EVENTS)] = 500,
    ) -> dict[str, Any]:
        """Decoded summary of one sensor recording: metadata, algorithm events with wall-clock times, labels."""
        user_id = user_of(ctx)
        with db.connect() as c:
            row = c.execute(
                "SELECT id, workout_id, sha256, size_bytes, uploaded_at, path FROM recordings "
                "WHERE id = ? AND user_id = ?",
                (recording_id.lower(), user_id),
            ).fetchone()
        if row is None:
            raise ToolError("not_found: recording not found")
        info = dict(row)
        path = settings.data_dir / info.pop("path")
        return info | recording_summary(path, max_events)

    return mcp
