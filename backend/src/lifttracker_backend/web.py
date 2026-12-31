# SPDX-License-Identifier: AGPL-3.0-or-later
"""Serves the built web app (ADR 0016) from the same container. The files hold no user data."""

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse, Response

CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; "
    "media-src 'self' blob:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; "
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
)
HEADERS = {
    "Content-Security-Policy": CSP,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
}
TYPES = {
    ".webmanifest": "application/manifest+json",
    ".js": "text/javascript",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
}


def add_web_routes(app: FastAPI, web_dir: Path) -> None:
    """Registers the catch-all last, so it never hides an API route."""
    root = web_dir.resolve()

    @app.get("/{path:path}", include_in_schema=False)
    def web(path: str) -> Response:
        if path.startswith(("api/", "oauth/", "garmin/", ".well-known/")) or path in ("mcp", "healthz"):
            return JSONResponse({"error": "not_found", "message": "no such endpoint"}, status_code=404)
        target = (root / path).resolve() if path else root / "index.html"
        if not target.is_relative_to(root) or not target.is_file():
            # Unknown paths get the app, which routes with the URL fragment; a missing asset is a 404.
            if "." in path.rsplit("/", 1)[-1]:
                return JSONResponse({"error": "not_found", "message": "no such file"}, status_code=404)
            target = root / "index.html"
        immutable = target.parent.name == "assets"
        cache = "public, max-age=31536000, immutable" if immutable else "no-cache"
        return FileResponse(target, media_type=TYPES.get(target.suffix), headers={**HEADERS, "Cache-Control": cache})
