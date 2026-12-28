# SPDX-License-Identifier: AGPL-3.0-or-later
"""Configuration, only from environment variables."""

import os
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit


@dataclass(frozen=True)
class Settings:
    data_dir: Path
    max_recording_bytes: int
    web_dir: Path | None = None
    #: The project's own exercise animations, shipped inside the image (docs/api.md, "Exercise media").
    animations_dir: Path | None = None
    #: Where events for home automations go (docs/automations.md); a secret, so kept out of repr().
    webhook_url: str | None = field(default=None, repr=False)
    #: The other server that people may send copies to (docs/api.md, "Copy to another server").
    copy_url: str | None = None
    #: Asked for when the first profile is created, on a server others can reach (docs/api.md, "Access").
    setup_code: str | None = None
    #: Where the internet reaches this server; turns on the sign-in of assistants (docs/mcp.md).
    public_url: str | None = None

    @property
    def db_path(self) -> Path:
        return self.data_dir / "lifttracker.sqlite3"

    @property
    def recordings_dir(self) -> Path:
        return self.data_dir / "recordings"

    @property
    def media_dir(self) -> Path:
        """Exercise media installed on this instance (docs/api.md, "Exercise media")."""
        return self.data_dir / "media"

    @property
    def user_media_dir(self) -> Path:
        return self.data_dir / "user-media"


def _webhook_url() -> str | None:
    url = os.environ.get("LIFTTRACKER_WEBHOOK_URL", "").strip()
    if url and not url.lower().startswith(("http://", "https://")):
        raise ValueError("LIFTTRACKER_WEBHOOK_URL must start with http:// or https://")
    return url or None


def _server_url(name: str) -> str | None:
    url = os.environ.get(name, "").strip().rstrip("/")
    if not url:
        return None
    parts = urlsplit(url)
    # Keys and someone's training travel there: in clear only inside this computer.
    if parts.scheme != "https" and not (parts.scheme == "http" and parts.hostname in ("127.0.0.1", "localhost")):
        raise ValueError(f"{name} must start with https://")
    if not parts.hostname or parts.username or parts.query or parts.fragment:
        raise ValueError(f"{name} must be the address of a server, such as https://lift.example.org")
    return url


def _public_url() -> str | None:
    url = _server_url("LIFTTRACKER_PUBLIC_URL")
    if url and urlsplit(url).path:
        raise ValueError("LIFTTRACKER_PUBLIC_URL must have nothing after the name of the server")
    return url.lower() if url else None


def load_settings() -> Settings:
    return Settings(
        data_dir=Path(os.environ.get("LIFTTRACKER_DATA_DIR", "/data")),
        max_recording_bytes=int(os.environ.get("LIFTTRACKER_MAX_RECORDING_MB", "200")) * 1024 * 1024,
        web_dir=Path(os.environ.get("LIFTTRACKER_WEB_DIR", "/app/web")),
        animations_dir=Path(os.environ.get("LIFTTRACKER_ANIMATIONS_DIR", "/app/animations")),
        webhook_url=_webhook_url(),
        copy_url=_server_url("LIFTTRACKER_COPY_URL"),
        setup_code=os.environ.get("LIFTTRACKER_SETUP_CODE", "").strip() or None,
        public_url=_public_url(),
    )
