# SPDX-License-Identifier: AGPL-3.0-or-later
"""The animations of the server follow the list of its version: only the differences are downloaded."""

import hashlib
import json
import threading
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from lifttracker_backend import animations
from lifttracker_backend.app import create_app
from lifttracker_backend.config import Settings


class Library:
    """A folder in place of the repository of the animations."""

    def __init__(self, root: Path):
        self.origin, self.shipped = root / "origin", root / "shipped"
        self.shipped.mkdir()
        (self.shipped / "index.json").write_text("{}", encoding="utf-8")
        self.settings = Settings(data_dir=root / "data", max_recording_bytes=1, animations_dir=self.shipped)

    def ship(self, files: dict[str, bytes]) -> None:
        for name, data in files.items():
            (self.origin / name).parent.mkdir(parents=True, exist_ok=True)
            (self.origin / name).write_bytes(data)
        hashes = {name: hashlib.sha256(data).hexdigest() for name, data in files.items()}
        manifest = {"source": self.origin.as_uri() + "/", "files": hashes}
        (self.shipped / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")

    def here(self) -> dict[str, bytes]:
        folder = self.settings.data_dir / "animations"
        return {p.relative_to(folder).as_posix(): p.read_bytes() for p in folder.rglob("*") if p.is_file()}


@pytest.fixture
def library(tmp_path: Path) -> Library:
    return Library(tmp_path)


def test_only_the_differences_are_downloaded(library, monkeypatch):
    first = {"a-front.webp": b"a", "3d/a-front.webp": b"a3", "3d/b-front.webp": b"b3"}
    library.ship(first)
    assert animations.update(library.settings) == (3, 0)
    assert library.here() == first

    asked = []
    download = animations._download
    monkeypatch.setattr(animations, "_download", lambda url, *rest: (asked.append(url), download(url, *rest)))
    assert animations.update(library.settings) == (0, 0)
    second = {"a-front.webp": b"a", "3d/a-front.webp": b"changed", "3d/c-front.webp": b"new"}
    library.ship(second)
    assert animations.update(library.settings) == (2, 1)
    assert [url.rsplit("/", 2)[1:] for url in asked] == [["3d", "a-front.webp"], ["3d", "c-front.webp"]]
    assert library.here() == second


def test_a_failed_download_keeps_what_is_there_and_goes_on_later(library):
    library.ship({"a-front.webp": b"old", "z-front.webp": b"z"})
    animations.update(library.settings)
    library.ship({"a-front.webp": b"new", "b-front.webp": b"b"})
    (library.origin / "b-front.webp").write_bytes(b"not what the list says")
    with pytest.raises(OSError):
        animations.update(library.settings)
    assert library.here() == {"a-front.webp": b"new", "z-front.webp": b"z"}
    (library.origin / "b-front.webp").write_bytes(b"b")
    assert animations.update(library.settings) == (1, 1)
    assert library.here() == {"a-front.webp": b"new", "b-front.webp": b"b"}


def test_a_folder_of_ones_own_is_used_as_it_is(library):
    (library.shipped / "mine-front.webp").write_bytes(b"mine")
    assert library.settings.animations_files_dir == library.shipped
    assert animations.update(library.settings) == (0, 0)
    assert (library.shipped / "mine-front.webp").exists()


def test_the_server_downloads_them_by_itself(library):
    library.ship({"a-front.webp": b"a"})
    with TestClient(create_app(library.settings)):
        until = time.monotonic() + 10
        while library.here() != {"a-front.webp": b"a"} and time.monotonic() < until:
            time.sleep(0.02)
    assert library.here() == {"a-front.webp": b"a"}


def test_without_a_way_out_the_server_tries_again(library, monkeypatch):
    library.ship({"a-front.webp": b"a"})
    (library.origin / "a-front.webp").unlink()
    monkeypatch.setattr(animations, "RETRY_S", (0.02,))
    stop = threading.Event()
    thread = threading.Thread(target=animations.keep_updated, args=(library.settings, stop))
    thread.start()
    time.sleep(0.1)
    (library.origin / "a-front.webp").write_bytes(b"a")
    thread.join(10)
    assert not thread.is_alive() and library.here() == {"a-front.webp": b"a"}
