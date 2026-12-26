# SPDX-License-Identifier: AGPL-3.0-or-later
"""Events for home automations, passed to one webhook (docs/automations.md)."""

import json
import logging
import urllib.request
from collections.abc import Callable
from typing import Annotated, Any

from fastapi import BackgroundTasks, Depends, FastAPI, Request

from .config import Settings
from .db import Principal, now_iso

EVENTS = ("workout.started", "workout.ended", "treadmill.opened", "treadmill.started", "treadmill.stopped")
TIMEOUT_S = 5

log = logging.getLogger("uvicorn.error")


def deliver(url: str, event: dict[str, str]) -> None:
    """One attempt: an event that arrives late is worse than a lost one."""
    request = urllib.request.Request(  # noqa: S310 - the scheme is checked in config.py
        url, json.dumps(event).encode(), {"Content-Type": "application/json", "User-Agent": "liftTracker"}
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_S):  # noqa: S310
            pass
    except Exception as e:
        # The address is a secret and some errors quote it: only their type is logged.
        reason = getattr(e, "code", None) or type(getattr(e, "reason", None) or e).__name__
        log.warning("webhook: %s not delivered (%s)", event["event"], reason)


def add_event_routes(
    app: FastAPI, settings: Settings, current_principal: Callable[..., Principal], api_error: type[Exception]
) -> None:
    @app.post("/api/v1/events", status_code=202)
    async def post_event(
        request: Request, tasks: BackgroundTasks, principal: Annotated[Principal, Depends(current_principal)]
    ) -> dict[str, Any]:
        if not principal.can_write or principal.actor != "user":
            raise api_error(403, "forbidden", "events need a read-write token of the user")
        try:
            body = await request.json()
        except ValueError:
            body = None
        name = body.get("event") if isinstance(body, dict) else None
        if name not in EVENTS:
            raise api_error(400, "invalid_document", f"event is one of: {', '.join(EVENTS)}")
        if settings.webhook_url:
            tasks.add_task(deliver, settings.webhook_url, {"event": name, "user": principal.user_name, "at": now_iso()})
        return {"forwarding": bool(settings.webhook_url)}
