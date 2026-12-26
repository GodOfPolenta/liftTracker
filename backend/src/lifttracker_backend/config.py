# SPDX-License-Identifier: AGPL-3.0-or-later
"""Configuration, only from environment variables."""

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    data_dir: Path
    max_recording_bytes: int
    web_dir: Path | None = None
    #: The project's own exercise animations, shipped inside the image (docs/api.md, "Exercise media").
    animations_dir: Path | None = None
    #: Asked for when the first profile is created, on a server others can reach (docs/api.md, "Access").
    setup_code: str | None = None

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


def load_settings() -> Settings:
    return Settings(
        data_dir=Path(os.environ.get("LIFTTRACKER_DATA_DIR", "/data")),
        max_recording_bytes=int(os.environ.get("LIFTTRACKER_MAX_RECORDING_MB", "200")) * 1024 * 1024,
        web_dir=Path(os.environ.get("LIFTTRACKER_WEB_DIR", "/app/web")),
        animations_dir=Path(os.environ.get("LIFTTRACKER_ANIMATIONS_DIR", "/app/animations")),
        setup_code=os.environ.get("LIFTTRACKER_SETUP_CODE", "").strip() or None,
    )
