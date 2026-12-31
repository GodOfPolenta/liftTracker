# SPDX-License-Identifier: AGPL-3.0-or-later
"""The workout in progress, for an assistant that the person connected (docs/api.md, "Workout in progress").

It lives on the device. The app sends a copy only when there is an assistant that can read it, and shows in the workout
what that assistant proposes."""

import json
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Request

from .db import OWN, Database, Principal, now_iso
from .gym_changes import Refused
from .workout_changes import MAX_BYTES, WorkoutChanges, received

#: A copy that nobody refreshed for this long is of a workout that was left.
KEPT = timedelta(hours=12)


def _oldest() -> str:
    return (datetime.now(UTC) - KEPT).strftime("%Y-%m-%dT%H:%M:%S.000Z")


class InProgress:
    def __init__(self, db: Database) -> None:
        self._db = db
        self._changes = WorkoutChanges(db)

    def wanted(self, user_id: str) -> bool:
        """Whether the person connected an assistant: without one the copy would serve nobody."""
        with self._db.connect() as c:
            row = c.execute(
                "SELECT 1 FROM tokens WHERE user_id = ? AND actor = 'ai' AND revoked_at IS NULL LIMIT 1", (user_id,)
            ).fetchone()
        return row is not None

    def put(self, user_id: str, workout: dict[str, Any]) -> None:
        with self._db.connect() as c:
            c.execute("DELETE FROM workouts_in_progress WHERE at < ?", (_oldest(),))
            c.execute(
                "INSERT INTO workouts_in_progress (user_id, at, workout) VALUES (?, ?, ?) "
                "ON CONFLICT (user_id) DO UPDATE SET at = excluded.at, workout = excluded.workout",
                (user_id, now_iso(), json.dumps(workout, ensure_ascii=False)),
            )

    def end(self, user_id: str, workout_id: str) -> None:
        """The workout was finished or dropped, or nobody reads it any more: what was proposed for it goes too."""
        with self._db.connect() as c:
            c.execute(
                "DELETE FROM workouts_in_progress WHERE user_id = ? AND json_extract(workout, '$.id') = ?",
                (user_id, workout_id),
            )
            c.execute(
                "DELETE FROM workout_changes WHERE user_id = ? AND workout_id = ? AND outside = 1",
                (user_id, workout_id),
            )

    def current(self, user_id: str) -> tuple[dict[str, Any] | None, str | None]:
        """The workout and when the app sent it; none when it is old, or already among the finished ones."""
        with self._db.connect() as c:
            row = c.execute("SELECT at, workout FROM workouts_in_progress WHERE user_id = ?", (user_id,)).fetchone()
            if row is None:
                return None, None
            workout = json.loads(row["workout"])
            over = c.execute("SELECT 1 FROM workouts WHERE id = ? AND user_id = ?", (workout["id"], user_id)).fetchone()
            if over or row["at"] < _oldest():
                c.execute("DELETE FROM workouts_in_progress WHERE user_id = ?", (user_id,))
                return None, None
        return workout, row["at"]

    def _last(self, user_id: str, workout_id: str) -> dict[str, Any] | None:
        with self._db.connect() as c:
            row = c.execute(
                "SELECT * FROM workout_changes WHERE user_id = ? AND workout_id = ? AND outside = 1 "
                "ORDER BY rowid DESC LIMIT 1",
                (user_id, workout_id),
            ).fetchone()
        return dict(row) | {"change": json.loads(row["change"])} if row else None

    def for_assistant(self, user_id: str) -> dict[str, Any]:
        workout, at = self.current(user_id)
        if workout is None:
            return {"workout": None}
        last = self._last(user_id, workout["id"])
        change = {"id": last["id"], "status": last["status"], "note": last["change"]["note"]} if last else None
        return {"workout": workout, "updated_at": at, "last_change": change}

    def propose(self, user_id: str, doc: dict[str, Any], gym_id: str | None) -> dict[str, Any]:
        workout, _ = self.current(user_id)
        if workout is None or workout["id"] != str(doc.get("workout_id") or "").lower():
            raise Refused(
                "this workout is not in progress, or the app could not send it: ask the person to open it in the app, "
                "online, and read get_workout_in_progress again"
            )
        made = self._changes.propose(user_id, doc, workout, gym_id, outside=True)
        return made | {"status": "pending", "next": "the person sees it in the workout on their phone, and decides"}

    def for_app(self, user_id: str, workout_id: str) -> dict[str, Any]:
        if not self.wanted(user_id):
            # The last assistant may have been disconnected during the workout.
            self.end(user_id, workout_id)
            return {"wanted": False, "change": None}
        last = self._last(user_id, workout_id)
        waiting = last is not None and last["status"] == "pending"
        shown = {k: last[k] for k in ("id", "at", "workout_id", "change")} if waiting else None
        return {"wanted": True, "change": shown}

    def decide(self, user_id: str, change_id: str, approve: bool) -> str | None:
        return self._changes.decide(user_id, change_id, approve)


def add_in_progress_routes(
    app: FastAPI,
    in_progress: InProgress,
    current_principal: Callable[..., Principal],
    api_error: Callable[..., Exception],
) -> None:
    path = "/api/v1/workout-in-progress/{workout_id}"

    def own_device(who: Annotated[Principal, Depends(current_principal)]) -> str:
        # An assistant reads this through /mcp, and must not approve what it proposed.
        if who.level != OWN or who.actor != "user" or not who.can_write:
            raise api_error(403, "forbidden", "only a device of the person can do this")
        return who.user_id

    Me = Annotated[str, Depends(own_device)]

    async def body(request: Request) -> Any:
        raw = await request.body()
        try:
            return json.loads(raw) if len(raw) <= 2 * MAX_BYTES else None
        except ValueError:
            return None

    @app.get(path)
    def read(workout_id: str, me: Me) -> dict[str, Any]:
        return in_progress.for_app(me, workout_id.lower())

    @app.put(path)
    async def put(workout_id: str, me: Me, request: Request) -> dict[str, Any]:
        try:
            workout = received(await body(request))
        except ValueError as e:
            raise api_error(400, "invalid_document", str(e)) from e
        if workout is None or workout["id"] != workout_id.lower():
            raise api_error(400, "invalid_document", "not the workout of the path")
        if in_progress.wanted(me):
            in_progress.put(me, workout)
        return in_progress.for_app(me, workout["id"])

    @app.delete(path, status_code=204)
    def end(workout_id: str, me: Me) -> None:
        in_progress.end(me, workout_id.lower())

    @app.put("/api/v1/workout-changes/{change_id}")
    async def decide(change_id: str, me: Me, request: Request) -> dict[str, str]:
        doc = await body(request)
        approve = doc.get("approve") if isinstance(doc, dict) else None
        if not isinstance(approve, bool):
            raise api_error(400, "invalid_document", "approve must be true or false")
        status = in_progress.decide(me, change_id, approve)
        if status is None:
            raise api_error(404, "not_found", "change not found")
        if status != ("approved" if approve else "dismissed"):
            raise api_error(409, "already_decided", "this change was already approved or dropped")
        return {"status": status}
