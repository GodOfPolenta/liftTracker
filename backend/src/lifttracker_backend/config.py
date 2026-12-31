# SPDX-License-Identifier: AGPL-3.0-or-later
"""Configuration, only from environment variables."""

import math
import os
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

#: Models whose price is known (assistant.py).
AI_MODELS = ("claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5")


@dataclass(frozen=True)
class Settings:
    data_dir: Path
    max_recording_bytes: int
    web_dir: Path | None = None
    #: The exercise animations (docs/api.md, "Exercise media"): the files, or the list of those to download.
    animations_dir: Path | None = None
    #: Where events for home automations go (docs/automations.md); a secret, so kept out of repr().
    webhook_url: str | None = field(default=None, repr=False)
    #: The other server that people may send copies to (docs/api.md, "Copy to another server").
    copy_url: str | None = None
    #: Asked for when the first profile is created, on a server others can reach (docs/api.md, "Access").
    setup_code: str | None = None
    #: The assistant inside the app (docs/assistant.md): without a key there is none.
    ai_key: str | None = field(default=None, repr=False)
    ai_model: str = "claude-opus-5-6"
    #: Most a person and the whole server can use in a month, in USD.
    ai_person_usd: float = 5.0
    ai_server_usd: float = 20.0
    #: Where the internet reaches this server; turns on the sign-in of assistants (docs/mcp.md).
    public_url: str | None = None
    #: Where the iPhone app is downloaded from, shown to who is invited from an iPhone (docs/api.md, "Invitations").
    iphone_app: str | None = None

    def __post_init__(self) -> None:
        if self.ai_model not in AI_MODELS:
            # Without its price nothing could be limited.
            raise ValueError(f"LIFTTRACKER_AI_MODEL must be one of: {', '.join(AI_MODELS)}")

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
    def animations_manifest(self) -> Path | None:
        """The list of animations to download; none when the folder holds the animations themselves."""
        path = self.animations_dir / "manifest.json" if self.animations_dir else None
        return path if path and path.is_file() else None

    @property
    def animations_files_dir(self) -> Path | None:
        return self.data_dir / "animations" if self.animations_manifest else self.animations_dir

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


def _usd(name: str, default: str) -> float:
    text = os.environ.get(name, "").strip() or default
    try:
        value = float(text.replace(",", "."))
    except ValueError:
        value = math.nan
    if not 0 <= value < math.inf:
        raise ValueError(f"{name} must be an amount in USD, such as {default}")
    return value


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
        ai_key=os.environ.get("LIFTTRACKER_AI_KEY", "").strip() or None,
        ai_model=os.environ.get("LIFTTRACKER_AI_MODEL", "").strip() or "claude-opus-5-6",
        ai_person_usd=_usd("LIFTTRACKER_AI_PERSON_USD", "5"),
        ai_server_usd=_usd("LIFTTRACKER_AI_SERVER_USD", "20"),
        public_url=_public_url(),
        iphone_app=_server_url("LIFTTRACKER_IPHONE_APP"),
    )
