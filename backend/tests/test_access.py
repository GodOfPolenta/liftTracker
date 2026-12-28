# SPDX-License-Identifier: AGPL-3.0-or-later
import csv
import hashlib
import io
import json
import sqlite3
import uuid
import zipfile
from datetime import timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from test_api import workout

from lifttracker_backend import access, codes
from lifttracker_backend.app import create_app
from lifttracker_backend.config import Settings
from lifttracker_backend.db import Database

NOW = "2026-12-20T10:00:00Z"


def server(folder: Path, **extra) -> TestClient:
    return TestClient(create_app(Settings(data_dir=folder, max_recording_bytes=1024, **extra)))


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def home(tmp_path: Path):
    """A server just set up by Anna: client and her headers."""
    client = server(tmp_path)
    made = client.post("/api/v1/setup", json={"name": " Anna ", "label": "PC"})
    assert made.status_code == 200, made.text
    assert made.json()["user"]["name"] == "Anna"
    return client, auth(made.json()["token"])


def claim(client: TestClient, code: str, label: str = "Phone"):
    return client.post("/api/v1/pairings/claim", json={"code": code, "label": label})


def test_first_run_happens_once(tmp_path: Path):
    client = server(tmp_path)
    assert client.get("/api/v1/setup").json() == {"needed": True, "code_required": False}
    token = client.post("/api/v1/setup", json={"name": "Anna", "label": "PC"}).json()["token"]
    assert client.get("/api/v1/me", headers=auth(token)).json()["role"] == "admin"
    assert client.get("/api/v1/setup").json()["needed"] is False
    again = client.post("/api/v1/setup", json={"name": "Eve", "label": "PC"})
    assert (again.status_code, again.json()["error"]) == (409, "already_set_up")
    assert Database(tmp_path / "lifttracker.sqlite3").create_first_user("Eve") is None


def test_setup_code(tmp_path: Path):
    client = server(tmp_path, setup_code="granite")
    assert client.get("/api/v1/setup").json() == {"needed": True, "code_required": True}
    doc = {"name": "Anna", "label": "PC"}
    assert client.post("/api/v1/setup", json=doc).json()["error"] == "wrong_setup_code"
    assert client.post("/api/v1/setup", json={**doc, "setup_code": "granité"}).status_code == 403
    assert client.post("/api/v1/setup", json={**doc, "setup_code": " granite "}).status_code == 200


def test_another_site_cannot_set_the_server_up(tmp_path: Path):
    client = server(tmp_path)
    sent = client.post("/api/v1/setup", content='{"name":"Eve","label":"x"}', headers={"Content-Type": "text/plain"})
    assert sent.status_code == 415
    assert client.get("/api/v1/setup").json()["needed"] is True


@pytest.mark.parametrize("name", ["", "   ", "x" * 61, 5, None, "a\u0000b"])
def test_names_are_checked(tmp_path: Path, name):
    assert server(tmp_path).post("/api/v1/setup", json={"name": name, "label": "PC"}).status_code == 400


def test_a_code_connects_one_device_once(home):
    client, anna = home
    made = client.post("/api/v1/pairings", headers=anna).json()
    assert len(made["code"]) == 9
    got = claim(client, f" {made['code'].lower().replace('-', ' ')} ")
    assert got.status_code == 200, got.text
    assert got.json()["user"]["name"] == "Anna"
    assert client.get("/api/v1/me", headers=auth(got.json()["token"])).json()["token"] == {
        "scope": "read_write",
        "actor": "user",
    }
    assert claim(client, made["code"]).json()["error"] == "wrong_code"


def test_look_alikes_are_read_as_digits():
    assert access.clean_code("oil0-abcd") == "0110ABCD"
    assert access.clean_code(None) == ""


def test_a_new_code_cancels_the_one_before_and_codes_expire(home, monkeypatch):
    client, anna = home
    first = client.post("/api/v1/pairings", headers=anna).json()["code"]
    second = client.post("/api/v1/pairings", headers=anna).json()["code"]
    assert claim(client, first).status_code == 404
    assert claim(client, second).status_code == 200
    monkeypatch.setattr(access, "DEVICE_CODE_LIFE", timedelta(seconds=-1))
    late = client.post("/api/v1/pairings", headers=anna).json()["code"]
    assert claim(client, late).status_code == 404


def test_codes_are_not_stored_in_clear(home, tmp_path: Path):
    client, anna = home
    code = access.clean_code(client.post("/api/v1/pairings", headers=anna).json()["code"])
    with sqlite3.connect(tmp_path / "lifttracker.sqlite3") as c:
        assert code not in str(c.execute("SELECT * FROM pairings").fetchall())


def test_wrong_codes_are_limited(home):
    client, anna = home
    good = client.post("/api/v1/pairings", headers=anna).json()["code"]
    for _ in range(codes.MAX_FAILURES):
        assert claim(client, "0000-0000").status_code == 404
    assert claim(client, good).json()["error"] == "too_many_attempts"


def test_attempts_are_forgotten_after_a_minute():
    now = [0.0]
    attempts = access.Attempts(lambda: now[0])
    for _ in range(codes.MAX_FAILURES):
        attempts.failed()
    assert attempts.blocked()
    now[0] = codes.FAILURE_WINDOW_S
    assert not attempts.blocked()


def test_devices_are_listed_and_disconnected(home):
    client, anna = home
    phone = auth(claim(client, client.post("/api/v1/pairings", headers=anna).json()["code"], "Pixel").json()["token"])
    listed = client.get("/api/v1/devices", headers=anna).json()["devices"]
    assert [(d["label"], d["current"]) for d in listed] == [("PC", True), ("Pixel", False)]
    assert client.delete(f"/api/v1/devices/{listed[1]['id']}", headers=anna).status_code == 200
    assert client.get("/api/v1/me", headers=phone).status_code == 401
    assert client.delete(f"/api/v1/devices/{listed[1]['id']}", headers=anna).status_code == 404


def test_people(home):
    client, anna = home
    made = client.post("/api/v1/people", json={"name": "Bruno"}, headers=anna).json()
    assert client.post("/api/v1/people", json={"name": "Bruno"}, headers=anna).json()["error"] == "name_taken"
    bruno = auth(claim(client, made["code"]).json()["token"])
    assert client.get("/api/v1/me", headers=bruno).json()["role"] == "member"
    people = client.get("/api/v1/people", headers=anna).json()["people"]
    assert [(p["name"], p["role"], p["devices"]) for p in people] == [("Anna", "admin", 1), ("Bruno", "member", 1)]
    # A member manages only their own devices.
    assert client.get("/api/v1/people", headers=bruno).status_code == 403
    assert client.post("/api/v1/people", json={"name": "Carla"}, headers=bruno).status_code == 403
    assert client.post(f"/api/v1/people/{people[0]['id']}/pairings", headers=bruno).status_code == 403
    hers = client.get("/api/v1/devices", headers=anna).json()["devices"][0]["id"]
    assert client.delete(f"/api/v1/devices/{hers}", headers=bruno).status_code == 404
    again = client.post(f"/api/v1/people/{made['id']}/pairings", headers=anna).json()["code"]
    assert claim(client, again).json()["user"]["name"] == "Bruno"
    assert client.post("/api/v1/people/nobody/pairings", headers=anna).status_code == 404


@pytest.mark.parametrize(("scope", "actor"), [("read_write", "ai"), ("read", "user")])
def test_assistants_and_readers_cannot_connect_devices(home, tmp_path: Path, scope, actor):
    client, _ = home
    db = Database(tmp_path / "lifttracker.sqlite3")
    other = auth(db.create_token(db.find_user("Anna"), "x", scope, actor))
    for method, path in (
        ("POST", "/pairings"),
        ("GET", "/devices"),
        ("GET", "/people"),
        ("POST", "/people"),
        ("GET", "/me/export"),
        ("DELETE", "/me"),
    ):
        assert client.request(method, f"/api/v1{path}", headers=other, json={"name": "Eve"}).status_code == 403


def test_an_older_server_gets_its_first_user_as_administrator(tmp_path: Path):
    path = tmp_path / "lifttracker.sqlite3"
    with sqlite3.connect(path) as c:
        c.execute("CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL)")
        c.execute(
            "INSERT INTO users VALUES ('b', 'Bruno', '2026-12-02T00:00:00Z'), ('a', 'Anna', '2026-12-01T00:00:00Z')"
        )
    c.close()
    db = Database(path)
    assert (db.role("a"), db.role("b")) == ("admin", "member")
    assert db.has_users()


def test_export_and_deletion_of_a_person(home, tmp_path: Path):
    client, anna = home
    made = client.post("/api/v1/people", json={"name": "Bruno"}, headers=anna).json()
    bruno = auth(claim(client, made["code"]).json()["token"])
    gyms = {"open": str(uuid.uuid4()), "own": str(uuid.uuid4())}
    for name, gym in gyms.items():
        doc = {"id": gym, "name": name, "shared": name == "open", "stations": [], "equipment": [], "updated_at": NOW}
        assert client.put(f"/api/v1/gyms/{gym}", json=doc, headers=bruno).status_code == 200
    done = workout()
    done["exercises"][0]["exercise"]["name"] = "=Bench"
    for who, wid in ((bruno, done["id"]), (anna, str(uuid.uuid4()))):
        assert client.put(f"/api/v1/workouts/{wid}", json={**done, "id": wid}, headers=who).status_code == 200
    record = {
        "id": "m1",
        "type": "body_mass",
        "start_at": NOW,
        "end_at": None,
        "source": "x",
        "data": {"kg": 80.4},
    }
    assert client.post("/api/v1/health/records", json={"records": [record]}, headers=bruno).json()["stored"] == 1
    rid, content = str(uuid.uuid4()), b"recording"
    sha = {"X-Sha256": hashlib.sha256(content).hexdigest()}
    assert client.put(f"/api/v1/recordings/{rid}", content=content, headers=bruno | sha).status_code == 200

    answer = client.get("/api/v1/me/export", headers=bruno)
    assert answer.headers["content-type"] == "application/zip" and answer.headers["cache-control"] == "no-store"
    with zipfile.ZipFile(io.BytesIO(answer.content)) as z:
        assert z.testzip() is None
        assert z.read(f"recordings/{rid}.lt-rec.zip") == content
        data = json.loads(z.read("data.json"))
        table = list(csv.DictReader(io.StringIO(z.read("sets.csv").decode("utf-8-sig"))))
    assert data["user"]["name"] == "Bruno" and [w["id"] for w in data["workouts"]] == [done["id"]]
    assert {g["name"] for g in data["documents"]["gym"]} == {"open", "own"}
    assert data["health_records"][0]["data"] == {"kg": 80.4} and "token_hash" not in json.dumps(data)
    assert (table[0]["exercise"], table[0]["reps"]) == ("'=Bench", "8")
    assert not [p for p in tmp_path.iterdir() if p.name.startswith("tmp")]

    # Only with the exact name; a member cannot delete others, nobody the administrator.
    url = f"/api/v1/people/{made['id']}"
    assert client.request("DELETE", url, json={"name": "bruno"}, headers=anna).json()["error"] == "wrong_name"
    assert client.request("DELETE", url, json={"name": "Bruno"}, headers=bruno).status_code == 403
    refused = client.request("DELETE", "/api/v1/me", json={"name": "Anna"}, headers=anna)
    assert (refused.status_code, refused.json()["error"]) == (409, "administrator")
    assert client.request("DELETE", url, json={"name": "Bruno"}, headers=anna).status_code == 200
    assert client.request("DELETE", url, json={"name": "Bruno"}, headers=anna).status_code == 404

    assert client.get("/api/v1/me", headers=bruno).status_code == 401
    assert len(client.get("/api/v1/workouts", headers=anna).json()["workouts"]) == 1
    left = client.get("/api/v1/gyms", headers=anna).json()["gyms"]
    hers = client.get("/api/v1/me", headers=anna).json()["id"]
    assert [(g["name"], g["owner_user_id"]) for g in left] == [("open", hers)]
    # Nothing of the person is left, in the database file or beside it.
    assert not list(tmp_path.rglob(f"*{made['id']}*")) and not list(tmp_path.rglob(f"*{rid}*"))
    stored = (tmp_path / "lifttracker.sqlite3").read_bytes()
    assert made["id"].encode() not in stored and b"80.4" not in stored and b"Bruno" not in stored


def test_a_member_can_leave(home):
    client, anna = home
    code = client.post("/api/v1/people", json={"name": "Bruno"}, headers=anna).json()["code"]
    bruno = auth(claim(client, code).json()["token"])
    assert client.request("DELETE", "/api/v1/me", json={"name": "Bruno"}, headers=bruno).status_code == 200
    assert [p["name"] for p in client.get("/api/v1/people", headers=anna).json()["people"]] == ["Anna"]
    assert client.post("/api/v1/people", json={"name": "Bruno"}, headers=anna).status_code == 200
