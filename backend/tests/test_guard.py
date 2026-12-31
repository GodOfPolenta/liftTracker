# SPDX-License-Identifier: AGPL-3.0-or-later
"""Hardening: every API route needs a token, bodies are bounded, answers are private, writes are traceable."""

import io
import json
import zipfile
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from mcp.server.mcpserver.exceptions import ToolError
from test_api import WID, workout
from test_hub import GYM, T1, T2, T3, gym
from test_mcp import PROTOCOL, ok

from lifttracker_backend import db as db_module
from lifttracker_backend import guard, loads, mcp_server
from lifttracker_backend.admin import main as admin_main
from lifttracker_backend.app import create_app
from lifttracker_backend.config import Settings


@pytest.fixture
def env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[TestClient, dict[str, dict[str, str]]]]:
    monkeypatch.setenv("LIFTTRACKER_DATA_DIR", str(tmp_path))
    with TestClient(create_app(Settings(data_dir=tmp_path, max_recording_bytes=1 << 20))) as client:
        db = client.app.state.db
        alice, bob = db.create_user("alice"), db.create_user("bob")
        tokens = {
            "alice": db.create_token(alice, "phone"),
            "coach": db.create_token(alice, "assistant", actor="ai"),
            "bob": db.create_token(bob, "phone"),
        }
        yield client, {n: {"Authorization": f"Bearer {t}"} for n, t in tokens.items()}


#: What a device needs before it has a token (docs/api.md, "Access").
OPEN = {("GET", "/api/v1/setup"), ("POST", "/api/v1/setup"), ("POST", "/api/v1/pairings/claim")}
#: Who is invited has no token yet: the secret of the invitation is asked for in its place (docs/api.md, "Invitations").
BY_SECRET = {("POST", f"/api/v1/invitations/{what}") for what in ("read", "gym", "accept")}


def test_every_api_route_needs_a_token(env):
    client, _ = env
    checked = 0
    for route in client.app.routes:
        path = getattr(route, "path", "")
        if not path.startswith("/api/") and path != "/mcp":
            continue
        for method in (getattr(route, "methods", None) or {"POST"}) - {"HEAD"}:
            if (method, path) in OPEN | BY_SECRET:
                continue
            url = path.replace("{", "").replace("}", "")
            for headers in ({}, {"Authorization": "Bearer lt_wrong"}, {"Authorization": "Basic lt_wrong"}):
                assert client.request(method, url, headers=headers).status_code == 401, f"{method} {path}"
            checked += 1
    assert checked > 30


def test_an_invitation_without_its_secret_gives_nothing(env):
    client, headers = env
    for method, path in sorted(BY_SECRET):
        for secret in ({}, {"secret": None}, {"secret": ""}, {"secret": "A" * 22}):
            for who in ({}, headers["alice"]):
                r = client.request(method, path, json={"name": "Eve", "key": "k" * 22, **secret}, headers=who)
                assert (r.status_code, r.json()["error"]) == (404, "not_valid"), f"{path} {secret}"
    assert client.get("/api/v1/people", headers=headers["alice"]).json()["people"][-1]["name"] != "Eve"


def test_answers_are_not_cached_or_sniffed(env):
    client, headers = env
    for path, status in (("/api/v1/me", 200), ("/api/v1/health/records", 200), ("/api/v1/workouts/" + WID, 404)):
        r = client.get(path, headers=headers["alice"])
        assert r.status_code == status
        assert r.headers["cache-control"] == "no-store"
        assert r.headers["x-content-type-options"] == "nosniff"


def test_large_bodies_are_refused(env, monkeypatch: pytest.MonkeyPatch):
    client, headers = env
    monkeypatch.setattr(guard, "MAX_BODY", 1000)
    big = json.dumps({"pad": "x" * 2000})

    def chunks() -> Iterator[bytes]:
        yield from (b"x" * 400 for _ in range(5))

    for path in ("/api/v1/workouts/" + WID, "/api/v1/gyms/" + GYM):
        for content in (big, chunks()):
            r = client.put(path, content=content, headers=headers["alice"])
            assert (r.status_code, r.json()["error"]) == (413, "too_large")
    assert client.post("/mcp", content=big, headers=headers["alice"] | PROTOCOL).status_code == 413
    assert client.get("/api/v1/me", headers=headers["alice"]).status_code == 200


def test_uploads_to_disk_keep_their_own_limit():
    assert guard.body_limit("/api/v1/recordings/x") is None
    assert guard.body_limit("/api/v1/exercises/x/media") is None
    assert guard.body_limit("/api/v1/exercises/x") == guard.MAX_BODY
    assert guard.body_limit("/api/v1/import/workouts-csv") == guard.MAX_IMPORT


def test_not_a_number_is_refused(env):
    client, headers = env
    doc = json.dumps(gym()).replace('"bar_kg": 20', '"bar_kg": NaN')
    assert client.put(f"/api/v1/gyms/{GYM}", content=doc, headers=headers["alice"]).status_code == 400
    doc = json.dumps(workout() | {"extra": float("inf")})
    assert client.put(f"/api/v1/workouts/{WID}", content=doc, headers=headers["alice"]).status_code == 400


def test_a_malformed_shared_gym_is_refused(env):
    client, headers = env
    for equipment in (["bar"], [{"id": "b", "kind": "barbell", "attributes": "heavy"}], "bar"):
        r = client.put(f"/api/v1/gyms/{GYM}", json=gym() | {"equipment": equipment}, headers=headers["alice"])
        assert r.status_code == 400
    assert client.get("/api/v1/gyms", headers=headers["bob"]).json() == {"gyms": []}


def test_absurd_inventories_stay_cheap():
    fine = {"kind": "adjustable_dumbbell", "attributes": {"min_kg": 0, "max_kg": 50, "increment_kg": 1e-9}}
    assert loads.dumbbell_loads({"equipment": [fine]}) == []
    many = {"kind": "plate", "quantity": 10**12, "attributes": {"mass_kg": 1}}
    assert len(loads.plate_side_loads({"equipment": [many]})) == loads.MAX_PAIRS + 1


def test_what_an_assistant_writes_over_rest_can_be_undone(env):
    client, headers = env
    client.put(f"/api/v1/gyms/{GYM}", json=gym(updated_at=T1), headers=headers["alice"])
    client.put(f"/api/v1/workouts/{WID}", json=workout(), headers=headers["alice"])
    assert ok(client, headers["coach"], "list_changes")["changes"] == []

    gone = gym(updated_at=T2) | {"deleted_at": T2}
    assert client.put(f"/api/v1/gyms/{GYM}", json=gone, headers=headers["coach"]).status_code == 200
    changed = workout() | {"name": "Renamed", "updated_at": T3}
    assert client.put(f"/api/v1/workouts/{WID}", json=changed, headers=headers["coach"]).status_code == 200

    changes = ok(client, headers["alice"], "list_changes", with_before=True)["changes"]
    assert [(c["tool"], c["kind"], c["actor"]) for c in changes] == [("rest", "workout", "ai"), ("rest", "gym", "ai")]
    assert changes[0]["before"]["name"] == workout()["name"]
    assert "deleted_at" not in changes[1]["before"]


def test_tokens_show_when_they_were_used(env, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch):
    client, headers = env
    client.get("/api/v1/me", headers=headers["coach"])
    assert admin_main(["list-tokens", "alice"]) == 0
    lines = capsys.readouterr().out.strip().splitlines()
    assert [line.split("\t")[0] for line in lines] == ["phone", "assistant"]
    assert "never" in lines[0] and "never" not in lines[1]
    assert not any("lt_" in line for line in lines)

    db = client.app.state.db
    user = db.find_user("alice")
    first = db.list_tokens(user)[1]["last_used_at"]
    client.get("/api/v1/me", headers=headers["coach"])
    assert db.list_tokens(user)[1]["last_used_at"] == first
    old = db_module._iso(datetime.now(UTC) - timedelta(hours=2))
    with db.connect() as c:
        c.execute("UPDATE tokens SET last_used_at = ?", (old,))
    client.get("/api/v1/me", headers=headers["coach"])
    assert db.list_tokens(user)[1]["last_used_at"] > old


def test_an_oversized_recording_is_not_unpacked(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(mcp_server, "MAX_ENTRY_BYTES", 1000)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("events.jsonl", "\n" * 5000)
    with pytest.raises(ToolError, match="too large"):
        mcp_server.recording_summary(buf, 10)


def test_events_that_are_not_objects_are_skipped():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("events.jsonl", '[1]\n"x"\n{"type": "rep"}\n')
    assert mcp_server.recording_summary(buf, 10)["events"] == [{"type": "rep"}]
