# SPDX-License-Identifier: AGPL-3.0-or-later
import hashlib
import io
import json
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from test_api import RID, WID, workout

from lifttracker_backend.admin import main as admin_main
from lifttracker_backend.app import create_app
from lifttracker_backend.config import Settings

PROTOCOL = {"MCP-Protocol-Version": "2025-06-18", "Accept": "application/json, text/event-stream"}


@pytest.fixture
def env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]):
    monkeypatch.setenv("LIFTTRACKER_DATA_DIR", str(tmp_path))
    tokens = {}
    for name in ("alice", "bob"):
        assert admin_main(["create-user", name]) == 0
        tokens[name] = capsys.readouterr().out.strip().splitlines()[-1]
    headers = {n: {"Authorization": f"Bearer {t}"} for n, t in tokens.items()}
    with TestClient(create_app(Settings(data_dir=tmp_path, max_recording_bytes=1 << 20))) as client:
        yield client, headers


def call(client: TestClient, headers: dict, tool: str, **arguments) -> dict:
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": tool, "arguments": arguments}}
    r = client.post("/mcp", json=body, headers=headers | PROTOCOL)
    assert r.status_code == 200, r.text
    return r.json()["result"]


def ok(client: TestClient, headers: dict, tool: str, **arguments) -> dict:
    result = call(client, headers, tool, **arguments)
    assert result["isError"] is False, result
    return result["structuredContent"]


def recording_zip() -> bytes:
    meta = {
        "format_version": 1,
        "recording_id": RID,
        "phone_clock": {"monotonic_start_ns": 1_000_000_000, "wall_clock_start": "2026-12-01T18:05:00.000Z"},
        "sensor_config": "wrist",
        "sensors": [{"hardware_id": "a1b2c3d4e5f6", "mounting": {"implement": "wrist", "position": "left"}}],
    }
    events = [
        {"t_ns": 3_000_000_000, "type": "set_started", "set": 1},
        {"t_ns": 4_500_000_000, "type": "rep", "set": 1, "index": 1, "mean_velocity_mps": 0.6},
        {"t_ns": 30_000_000_000, "type": "set_ended", "set": 1, "reps": 8},
    ]
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("meta.json", json.dumps(meta))
        z.writestr("events.jsonl", "\n".join(json.dumps(e) for e in events) + "\n")
        z.writestr("sensors/a1b2c3d4e5f6.bin", b"\0" * 10)
    return buf.getvalue()


def upload(client: TestClient, headers: dict) -> None:
    doc = workout()
    doc["exercises"][0]["sets"][0].update(load_kg=60.0, load_mode="total", set_type="normal")
    doc["recordings"][0]["started_at"] = "2026-12-01T18:05:00Z"
    assert client.put(f"/api/v1/workouts/{WID}", json=doc, headers=headers).is_success
    body = recording_zip()
    rec_headers = headers | {"X-Sha256": hashlib.sha256(body).hexdigest(), "X-Workout-Id": WID}
    assert client.put(f"/api/v1/recordings/{RID}", content=body, headers=rec_headers).is_success


def test_mcp_needs_a_valid_token(env):
    client, _ = env
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
    assert client.post("/mcp", json=body, headers=PROTOCOL).status_code == 401
    wrong = PROTOCOL | {"Authorization": "Bearer lt_wrong"}
    r = client.post("/mcp", json=body, headers=wrong)
    assert r.status_code == 401
    assert r.headers["www-authenticate"] == "Bearer"


def test_tools_are_listed_and_only_the_routine_writers_are_not_read_only(env):
    client, h = env
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
    tools = client.post("/mcp", json=body, headers=h["alice"] | PROTOCOL).json()["result"]["tools"]
    assert {t["name"] for t in tools} == {
        "list_workouts",
        "get_workout",
        "get_workout_in_progress",
        "get_exercise_history",
        "get_stats",
        "list_cardio_sessions",
        "get_cardio_session",
        "get_health_overview",
        "get_health_summary",
        "list_health_records",
        "list_recordings",
        "get_recording",
        "search_exercises",
        "get_equipment",
        "list_routines",
        "get_routine",
        "get_routine_guide",
        "list_friends",
        "get_friend_training",
        "propose_routine_for_friend",
        "validate_routine",
        "propose_routine",
        "list_proposals",
        "withdraw_proposal",
        "save_workout_correction",
        "propose_workout_change",
        "save_gym",
        "correct_loads_to_per_hand",
        "import_workouts",
        "list_changes",
        "list_feedback",
        "close_feedback",
        "get_coach_context",
        "get_progression",
        "compare_with_plan",
        "save_coach_note",
        "delete_coach_note",
        "add_coach_comment",
        "list_coach_comments",
        "propose_routine_patch",
    }
    writers = {t["name"] for t in tools if not t["annotations"]["readOnlyHint"]}
    assert writers == {
        "propose_routine",
        "propose_routine_for_friend",
        "withdraw_proposal",
        "save_workout_correction",
        "propose_workout_change",
        "save_gym",
        "correct_loads_to_per_hand",
        "import_workouts",
        "close_feedback",
        "save_coach_note",
        "delete_coach_note",
        "add_coach_comment",
        "propose_routine_patch",
    }


def test_workouts_and_privacy(env):
    client, h = env
    upload(client, h["alice"])
    listed = ok(client, h["alice"], "list_workouts")
    assert [w["id"] for w in listed["workouts"]] == [WID]
    assert listed["workouts"][0]["exercises"] == [{"name": "Bench press", "completed_sets": 2}]
    assert listed["next_cursor"] is None
    assert ok(client, h["alice"], "list_workouts", from_date="2026-12-02")["workouts"] == []
    assert len(ok(client, h["alice"], "list_workouts", from_date="2026-12-01", to_date="2026-12-02")["workouts"]) == 1
    full = ok(client, h["alice"], "get_workout", workout_id=WID)
    assert full["workout"]["id"] == WID
    assert [r["id"] for r in full["recordings_stored"]] == [RID]

    assert ok(client, h["bob"], "list_workouts")["workouts"] == []
    denied = call(client, h["bob"], "get_workout", workout_id=WID)
    assert denied["isError"] is True
    assert "not_found: " in denied["content"][0]["text"]
    assert ok(client, h["bob"], "list_recordings")["recordings"] == []
    assert call(client, h["bob"], "get_recording", recording_id=RID)["isError"] is True


def test_pagination(env):
    client, h = env
    ids = [f"0192f3a4-0000-7000-8000-0000000001{i:02d}" for i in range(3)]
    for wid in ids:
        doc = workout(wid=wid) | {"recordings": []}
        assert client.put(f"/api/v1/workouts/{wid}", json=doc, headers=h["alice"]).is_success
    first = ok(client, h["alice"], "list_workouts", limit=2)
    assert len(first["workouts"]) == 2
    second = ok(client, h["alice"], "list_workouts", limit=2, cursor=first["next_cursor"])
    assert len(second["workouts"]) == 1
    assert second["next_cursor"] is None
    assert call(client, h["alice"], "list_workouts", from_date="yesterday")["isError"] is True


def test_exercise_history_with_e1rm(env):
    client, h = env
    upload(client, h["alice"])
    history = ok(client, h["alice"], "get_exercise_history", exercise="bench")["sessions"]
    assert len(history) == 1
    assert history[0]["e1rm_kg"] == 76.0  # 60 kg x 8 reps, Epley
    assert [s.get("reps") for s in history[0]["sets"]] == [8, None]
    assert ok(client, h["alice"], "get_exercise_history", exercise="squat")["sessions"] == []


def test_recording_summary(env):
    client, h = env
    upload(client, h["alice"])
    recordings = ok(client, h["alice"], "list_recordings", workout_id=WID)["recordings"]
    assert [(r["id"], r["started_at"]) for r in recordings] == [(RID, "2026-12-01T18:05:00Z")]
    summary = ok(client, h["alice"], "get_recording", recording_id=RID)
    assert summary["meta"]["sensor_config"] == "wrist"
    assert [e["at"] for e in summary["events"]] == [
        "2026-12-01T18:05:02Z",
        "2026-12-01T18:05:03.500000Z",
        "2026-12-01T18:05:29Z",
    ]
    assert summary["events_truncated"] is False
    assert {"name": "sensors/a1b2c3d4e5f6.bin", "size_bytes": 10} in summary["entries"]
    short = ok(client, h["alice"], "get_recording", recording_id=RID, max_events=1)
    assert len(short["events"]) == 1
    assert short["events_truncated"] is True


def test_corrections_to_a_workout_and_a_gym_are_saved_and_logged(env):
    client, h = env
    upload(client, h["alice"])
    doc = ok(client, h["alice"], "get_workout", workout_id=WID)["workout"]
    doc["exercises"][0]["sets"][0]["reps"] = 9
    saved = ok(client, h["alice"], "save_workout_correction", workout=doc, note="9 reps, not 8")
    assert saved["id"] == WID
    after = ok(client, h["alice"], "get_workout", workout_id=WID)["workout"]
    assert after["exercises"][0]["sets"][0]["reps"] == 9
    assert after["updated_at"] > "2026-12-02"

    changes = ok(client, h["alice"], "list_changes", with_before=True)["changes"]
    assert [(c["id"], c["tool"], c["doc_id"], c["note"]) for c in changes] == [
        (saved["change_id"], "save_workout_correction", WID, "9 reps, not 8")
    ]
    assert changes[0]["before"]["exercises"][0]["sets"][0]["reps"] != 9
    assert ok(client, h["bob"], "list_changes")["changes"] == []

    for who, broken in (("bob", doc), ("alice", doc | {"id": WID.replace("1", "2")}), ("alice", doc | {"name": None})):
        refused = call(client, h[who], "save_workout_correction", workout=broken, note="x")
        assert refused["isError"] is True

    gym_id = "0193a1b2-0000-7000-8000-00000000aaaa"
    gym = {
        "id": gym_id,
        "name": "Home",
        "shared": True,
        "stations": [],
        "equipment": [],
        "updated_at": "2026-12-01T10:00:00Z",
        "deleted_at": None,
    }
    assert client.put(f"/api/v1/gyms/{gym_id}", json=gym, headers=h["alice"]).is_success
    rack = {"id": "0193a1b2-0000-7000-8000-00000000bbbb", "kind": "barbell", "name": "Bar", "quantity": 1}
    ok(client, h["alice"], "save_gym", gym=gym | {"equipment": [rack], "shared": False}, note="new bar")
    stored = ok(client, h["alice"], "get_equipment", gym_id=gym_id)["gym"]
    assert [e["kind"] for e in stored["equipment"]] == ["barbell"]
    assert stored["shared"] is True
    for broken in (
        gym | {"equipment": [{"id": "x"}]},
        gym | {"name": " "},
        gym | {"deleted_at": "2026-12-02T00:00:00Z"},
    ):
        assert call(client, h["alice"], "save_gym", gym=broken, note="x")["isError"] is True
    assert call(client, h["alice"], "save_gym", gym=gym | {"id": WID}, note="x")["isError"] is True

    # Someone else's: refused, unless it is saved as a copy, which becomes the gym of who asked.
    changed = stored | {"name": "Mine", "equipment": [*stored["equipment"], rack | {"id": WID, "name": "Bar 2"}]}
    refused = call(client, h["bob"], "save_gym", gym=changed, note="x")
    assert refused["isError"] and "copy=true" in refused["content"][0]["text"]
    copied = ok(client, h["bob"], "save_gym", gym=changed, note="my bar", copy=True)
    his = ok(client, h["bob"], "get_equipment")["gym"]
    assert (his["id"], his["name"], len(his["equipment"]), his["shared"]) == (copied["id"], "Mine", 2, False)
    assert his["id"] != gym_id and his["owner_user_id"] != stored["owner_user_id"]
    assert ok(client, h["alice"], "get_equipment", gym_id=gym_id)["gym"] == stored
    assert call(client, h["bob"], "save_gym", gym=his, note="x", copy=True)["isError"] is True


def test_a_routine_can_be_for_a_gym_that_someone_shares(env):
    client, h = env
    assert ok(client, h["bob"], "get_equipment")["note"]

    def add(n: str, who: str, kind: str) -> str:
        gym_id = f"0193a1b2-0000-7000-8000-00000000000{n}"
        item = {"id": f"0193a1b2-0000-7000-8000-0000000000b{n}", "kind": kind, "name": kind, "quantity": 1}
        gym = {"id": gym_id, "name": f"Gym {n}", "shared": who == "alice", "stations": [], "equipment": [item]}
        gym |= {"updated_at": "2026-12-01T10:00:00Z", "deleted_at": None}
        assert client.put(f"/api/v1/gyms/{gym_id}", json=gym, headers=h[who]).is_success
        return gym_id

    shared = add("1", "alice", "barbell")
    # Somebody else's gym is offered, never used unasked.
    only = ok(client, h["bob"], "get_equipment")
    assert only["gym"] is None and [(g["id"], g["in_use"]) for g in only["other_gyms"]] == [(shared, False)]
    own = add("2", "bob", "dumbbell")
    both = ok(client, h["bob"], "get_equipment")
    assert (both["gym"]["id"], both["in_use"]) == (own, True)
    assert [(g["id"], g["name"], g["mine"], g["can_edit"]) for g in both["other_gyms"]] == [
        (shared, "Gym 1", False, False)
    ]
    there = ok(client, h["bob"], "get_equipment", gym_id=shared)
    assert ([g["id"] for g in there["other_gyms"]], there["can_edit"]) == ([own], False)

    def kinds(gym_id: str) -> set[str]:
        found = ok(client, h["bob"], "search_exercises", gym_id=gym_id, query="bench press")["exercises"]
        return {k for e in found for k in e["equipment_kinds"]}

    assert "barbell" in kinds(shared) and "barbell" not in kinds(own)
    assert [g["id"] for g in ok(client, h["alice"], "get_equipment")["other_gyms"]] == []


def test_a_read_token_cannot_correct(env, capsys):
    client, h = env
    upload(client, h["alice"])
    assert admin_main(["create-token", "alice", "--label", "reader", "--read-only"]) == 0
    reader = {"Authorization": f"Bearer {capsys.readouterr().out.strip().splitlines()[-1]}"}
    doc = ok(client, reader, "get_workout", workout_id=WID)["workout"]
    refused = call(client, reader, "save_workout_correction", workout=doc, note="x")
    assert refused["isError"] is True
    assert "forbidden: " in refused["content"][0]["text"]


def test_pair_totals_become_per_hand_loads_and_can_be_undone(env):
    client, h = env
    doc = workout()
    sets = doc["exercises"][0]["sets"]
    sets[0].update(load_kg=24, load_mode="total")
    sets[1].update(load_kg=42, load_mode="total")
    doc["recordings"] = []
    assert client.put(f"/api/v1/workouts/{WID}", json=doc, headers=h["alice"]).is_success
    ex = doc["exercises"][0]["exercise"]["id"]

    args = {"exercise_id": ex, "total_loads": [24, 28], "note": "pair totals"}
    plan = ok(client, h["alice"], "correct_loads_to_per_hand", **args)
    assert (plan["dry_run"], plan["workouts"], plan["sets"]) == (True, 1, 1)
    assert ok(client, h["alice"], "list_changes")["changes"] == []
    assert ok(client, h["bob"], "correct_loads_to_per_hand", **args)["workouts"] == 0

    done = ok(client, h["alice"], "correct_loads_to_per_hand", **args, dry_run=False)
    assert done["sets"] == 1
    after = ok(client, h["alice"], "get_workout", workout_id=WID)["workout"]["exercises"][0]["sets"]
    assert [(s["load_kg"], s["load_mode"]) for s in after] == [(12, "per_hand"), (42, "total")]
    assert ok(client, h["alice"], "correct_loads_to_per_hand", **args, dry_run=False)["sets"] == 0

    before = ok(client, h["alice"], "list_changes", with_before=True)["changes"][0]["before"]
    ok(client, h["alice"], "save_workout_correction", workout=before, note="undo")
    back = ok(client, h["alice"], "get_workout", workout_id=WID)["workout"]["exercises"][0]["sets"]
    assert [(s["load_kg"], s["load_mode"]) for s in back] == [(24, "total"), (42, "total")]
