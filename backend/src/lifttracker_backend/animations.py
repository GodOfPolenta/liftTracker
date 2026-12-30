# SPDX-License-Identifier: AGPL-3.0-or-later
"""Keeps the exercise animations of this server equal to the list its version ships (ADR 0039).

The image holds the index and a list of files with their SHA-256, not the files. Only what is missing or
different is downloaded, and what the list no longer names is deleted.
"""

import hashlib
import http.client
import json
import logging
import os
import threading
import urllib.request
from pathlib import Path

from .config import Settings

log = logging.getLogger("uvicorn.error")
TIMEOUT_S = 60
MAX_FILE = 50 * 1024 * 1024
#: Seconds before trying again; the last one repeats.
RETRY_S = (60, 300, 900, 3600)


def _hash(path: Path) -> str | None:
    try:
        with path.open("rb") as f:
            return hashlib.file_digest(f, "sha256").hexdigest()
    except FileNotFoundError:
        return None


def _download(url: str, path: Path, sha256: str) -> None:
    request = urllib.request.Request(url, headers={"User-Agent": "liftTracker"})  # noqa: S310
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_S) as response:  # noqa: S310
            data = response.read(MAX_FILE + 1)
    except http.client.HTTPException as e:
        raise OSError(f"{url}: {e!r}") from e
    if hashlib.sha256(data).hexdigest() != sha256:
        raise OSError(f"{url} is not the file expected")
    path.parent.mkdir(parents=True, exist_ok=True)
    # Whoever is watching the old one never gets half a file.
    part = path.with_name(path.name + ".part")
    part.write_bytes(data)
    os.replace(part, path)


def update(settings: Settings, stop: threading.Event | None = None) -> tuple[int, int]:
    """Downloads and deletes what differs from the list; returns how many files of each.

    Raises OSError when a file cannot be had: those already downloaded stay, and the next call goes on from there."""
    manifest = settings.animations_manifest
    if manifest is None:
        return 0, 0
    wanted = json.loads(manifest.read_text(encoding="utf-8"))
    folder = settings.animations_files_dir
    files: dict[str, str] = wanted["files"]
    downloaded = 0
    # By file name, so that an exercise is soon there in all its styles.
    for name in sorted(files, key=lambda n: (n.rsplit("/", 1)[-1], n)):
        if stop is not None and stop.is_set():
            return downloaded, 0
        if _hash(folder / name) != files[name]:
            _download(wanted["source"] + name, folder / name, files[name])
            downloaded += 1
    # Only once everything new is there: until then an old file is better than none.
    old = [p for p in folder.rglob("*") if p.is_file() and p.relative_to(folder).as_posix() not in files]
    for path in old:
        path.unlink(missing_ok=True)
    return downloaded, len(old)


def keep_updated(settings: Settings, stop: threading.Event) -> None:
    """Runs in the background when the server starts, until everything is there."""
    attempt = 0
    while not stop.is_set():
        try:
            downloaded, deleted = update(settings, stop)
        except (OSError, ValueError) as e:
            wait = RETRY_S[min(attempt, len(RETRY_S) - 1)]
            log.warning("Exercise animations not complete, next try in %d minutes: %s", wait // 60, e)
            attempt += 1
            stop.wait(wait)
            continue
        if downloaded or deleted:
            log.info("Exercise animations: %d downloaded, %d old ones deleted", downloaded, deleted)
        return
