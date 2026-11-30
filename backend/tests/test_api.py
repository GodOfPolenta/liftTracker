# SPDX-License-Identifier: AGPL-3.0-or-later
import hashlib
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from lifttracker_backend.admin import main as admin_main
from lifttracker_backend.app import create_app
from lifttracker_backend.config import Settings

WID = "0192f3a4-0000-7000-8000-000000000001"
RID = "0192f3a4-0000-7000-8000-000000000002"


def workout(updated_at: str = "2026-12-01T19:10:41Z", wid: str = WID) -> dict:
    return {
        "schema": "lifttracker.workout/1",
        "id": wid,
        "name": "Workout 2026-12-01",
        "started_at": "2026-12-01T18:02:11Z",
        "ended_at": "2026-12-01T19:10:40Z",
        "time_zone": "Europe/Rome",
        "source": "app",
        "exercises": [
            {
                "id": "0192f3a4-0000-7000-8000-000000000003",
                "position": 1,
                "exercise": {"id": "0192f3a4-0000-7000-8000-000000000004", "name": "Bench press", "source": "custom"},
                "sets": [
                    {"id": "0192f3a4-0000-7000-8000-000000000005", "position": 1, "completed": True, "reps": 8},
                    {"id": "0192f3a4-0000-7000-8000-000000000006", "position": 2, "completed": True},
                ],
            }
        ],
        "recordings": [{"id": RID, "sha256": "0" * 64}],
        "updated_at": updated_at,
    }


@pytest.fixture
def env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]):
    monkeypatch.setenv("LIFTTRACKER_DATA_DIR", str(tmp_path))
    tokens = {}
    for name in ("alice", "bob"):
        assert admin_main(["create-user", name]) == 0
        tokens[name] = capsys.readouterr().out.strip().splitlines()[-1]
    client = TestClient(create_app(Settings(data_dir=tmp_path, max_recording_bytes=1024)))
    return client, {n: {"Authorization": f"Bearer {t}"} for n, t in tokens.items()}


def test_health_needs_no_token(env):
    client, _ = env
    assert client.get("/healthz").json() == {"status": "ok"}


def test_every_api_endpoint_needs_a_token(env):
    client, _ = env
    assert client.get("/api/v1/workouts").status_code == 401
    assert client.get("/api/v1/workouts", headers={"Authorization": "Bearer lt_wrong"}).status_code == 401
    assert client.put(f"/api/v1/workouts/{WID}", json=workout()).status_code == 401
    assert client.get(f"/api/v1/recordings/{RID}").status_code == 401


def test_workout_round_trip(env):
    client, h = env
    r = client.put(f"/api/v1/workouts/{WID}", json=workout(), headers=h["alice"])
    assert r.status_code == 200, r.text
    listed = client.get("/api/v1/workouts", headers=h["alice"]).json()["workouts"]
    assert [(w["id"], w["exercise_count"], w["set_count"], w["recording_count"]) for w in listed] == [(WID, 1, 2, 1)]
    assert client.get(f"/api/v1/workouts/{WID}", headers=h["alice"]).json() == workout()


def test_workout_is_private_to_its_user(env):
    client, h = env
    client.put(f"/api/v1/workouts/{WID}", json=workout(), headers=h["alice"])
    assert client.get(f"/api/v1/workouts/{WID}", headers=h["bob"]).status_code == 404
    assert client.put(f"/api/v1/workouts/{WID}", json=workout(), headers=h["bob"]).status_code == 404
    assert client.get("/api/v1/workouts", headers=h["bob"]).json() == {"workouts": []}


def test_older_document_is_rejected(env):
    client, h = env
    client.put(f"/api/v1/workouts/{WID}", json=workout("2026-12-01T19:10:41Z"), headers=h["alice"])
    r = client.put(f"/api/v1/workouts/{WID}", json=workout("2026-12-01T19:00:00Z"), headers=h["alice"])
    assert r.status_code == 409
    assert client.put(f"/api/v1/workouts/{WID}", json=workout("2026-12-01T20:00:00Z"), headers=h["alice"]).is_success


def test_invalid_documents(env):
    client, h = env
    bad_schema = workout() | {"schema": "other/1"}
    assert client.put(f"/api/v1/workouts/{WID}", json=bad_schema, headers=h["alice"]).status_code == 400
    other_id = "0192f3a4-0000-7000-8000-0000000000ff"
    assert client.put(f"/api/v1/workouts/{other_id}", json=workout(), headers=h["alice"]).status_code == 400
    naive = workout("2026-12-01T19:10:41")
    assert client.put(f"/api/v1/workouts/{WID}", json=naive, headers=h["alice"]).status_code == 400
    assert client.put("/api/v1/workouts/not-a-uuid", json=workout(), headers=h["alice"]).status_code == 400


def test_recording_upload_and_download(env):
    client, h = env
    body = b"PK fake zip content"
    sha = hashlib.sha256(body).hexdigest()
    headers = h["alice"] | {"X-Sha256": sha, "X-Workout-Id": WID, "Content-Type": "application/zip"}
    r = client.put(f"/api/v1/recordings/{RID}", content=body, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["stored"] is True
    again = client.put(f"/api/v1/recordings/{RID}", content=body, headers=headers)
    assert again.json()["stored"] is False
    listed = client.get(f"/api/v1/recordings?workout_id={WID}", headers=h["alice"]).json()["recordings"]
    assert [(x["id"], x["size_bytes"]) for x in listed] == [(RID, len(body))]
    assert client.get(f"/api/v1/recordings/{RID}", headers=h["alice"]).content == body
    assert client.get(f"/api/v1/recordings/{RID}", headers=h["bob"]).status_code == 404


def test_recording_checks(env):
    client, h = env
    body = b"data"
    wrong = h["alice"] | {"X-Sha256": "0" * 64}
    assert client.put(f"/api/v1/recordings/{RID}", content=body, headers=wrong).status_code == 400
    big = b"x" * 2048
    too_big = h["alice"] | {"X-Sha256": hashlib.sha256(big).hexdigest()}
    assert client.put(f"/api/v1/recordings/{RID}", content=big, headers=too_big).status_code == 413
    ok = h["alice"] | {"X-Sha256": hashlib.sha256(body).hexdigest()}
    assert client.put(f"/api/v1/recordings/{RID}", content=body, headers=ok).is_success
    other = h["alice"] | {"X-Sha256": hashlib.sha256(b"other").hexdigest()}
    assert client.put(f"/api/v1/recordings/{RID}", content=b"other", headers=other).status_code == 409


def test_revoked_token_is_refused(env, capsys):
    client, h = env
    assert admin_main(["revoke", "alice"]) == 0
    capsys.readouterr()
    assert client.get("/api/v1/workouts", headers=h["alice"]).status_code == 401
