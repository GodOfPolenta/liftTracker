# SPDX-License-Identifier: AGPL-3.0-or-later
"""Limits and headers for every API and MCP request (docs/api.md, "Limits and headers")."""

import json

from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

MAX_BODY = 10 * 1024 * 1024
MAX_IMPORT = 20 * 1024 * 1024
#: Asked for by programs nobody has let in yet, and by watches.
MAX_SIGN_IN = 64 * 1024
IMPORT_PREFIX = "/api/v1/import/"


class _TooLarge(Exception):
    pass


def body_limit(path: str) -> int | None:
    """Bytes accepted by an endpoint, or None where it streams the body to disk and counts by itself."""
    if path.startswith("/api/v1/recordings/") or (path.startswith("/api/v1/exercises/") and path.endswith("/media")):
        return None
    if path.startswith(("/oauth/", "/garmin/")):
        return MAX_SIGN_IN
    return MAX_IMPORT if path.startswith(IMPORT_PREFIX) else MAX_BODY


class GuardMiddleware:
    """Stops a body that is too large before it fills the memory, and marks the answers as private."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        path = scope.get("path", "")
        if scope["type"] != "http" or not (path.startswith(("/api/", "/oauth/", "/garmin/")) or path == "/mcp"):
            await self.app(scope, receive, send)
            return
        limit = body_limit(path)
        size = 0
        started = False

        async def counted() -> Message:
            nonlocal size
            message = await receive()
            size += len(message.get("body", b""))
            if limit is not None and size > limit:
                raise _TooLarge
            return message

        async def marked(message: Message) -> None:
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
                headers = MutableHeaders(scope=message)
                headers.setdefault("Cache-Control", "no-store")
                headers["X-Content-Type-Options"] = "nosniff"
            await send(message)

        declared = Headers(scope=scope).get("content-length", "")
        try:
            if limit is not None and declared.isdigit() and int(declared) > limit:
                raise _TooLarge
            await self.app(scope, counted, marked)
        except _TooLarge:
            if started:
                raise
            body = json.dumps({"error": "too_large", "message": f"at most {limit} bytes per request"}).encode()
            head = [(b"content-type", b"application/json"), (b"connection", b"close")]
            await marked({"type": "http.response.start", "status": 413, "headers": head})
            await marked({"type": "http.response.body", "body": body})
