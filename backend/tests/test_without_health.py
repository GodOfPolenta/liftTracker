# SPDX-License-Identifier: AGPL-3.0-or-later
"""An assistant the person did not allow to read health data (docs/mcp.md, "Health data")."""

import json
import re

import pytest
from test_cardio import SID, URL, session
from test_heart import lifted
from test_hub import env  # noqa: F401
from test_mcp import call, ok

from lifttracker_backend.db import Database
from lifttracker_backend.mcp_server import without_health

MEASURE = re.compile(r"bpm|hrv|vo2|heart_rate|body_mass|\bhr_")


@pytest.fixture
def two(env, tmp_path):  # noqa: F811
    """A client with a workout, a walk and health records, an assistant that may read them and one that may not."""
    client, h, _ = env
    doc = lifted()
    assert client.put(f"/api/v1/workouts/{doc['id']}", json=doc, headers=h["alice"]).is_success
    assert client.put(URL, json=session(), headers=h["alice"]).is_success
    db = Database(tmp_path / "lifttracker.sqlite3")
    token = db.create_token(db.find_user("alice"), "chat", "read_write", "ai", health=False)
    return client, h["coach"], {"Authorization": f"Bearer {token}"}, doc["id"]


CALLS = [
    ("get_workout", {"workout_id": None}),
    ("get_stats", {"kind": "workout", "workout_id": None}),
    ("list_cardio_sessions", {}),
    ("get_cardio_session", {"session_id": SID, "with_samples": True}),
]


@pytest.mark.parametrize(("tool", "arguments"), CALLS)
def test_heart_rate_is_left_out_of_everything_else(two, tool: str, arguments: dict):
    client, sees, blind, wid = two
    arguments = {k: v or wid for k, v in arguments.items()}
    full, short = ok(client, sees, tool, **arguments), call(client, blind, tool, **arguments)
    assert MEASURE.search(json.dumps(full))
    assert not MEASURE.search(json.dumps(short))
    assert json.loads(short["content"][0]["text"]) == short["structuredContent"] != {}


def test_what_is_only_health_is_refused(two):
    client, sees, blind, _ = two
    for tool, arguments in (
        ("get_health_overview", {}),
        ("get_health_summary", {}),
        ("list_health_records", {}),
        ("get_stats", {"kind": "heart"}),
    ):
        ok(client, sees, tool, **arguments)
        refused = call(client, blind, tool, **arguments)
        assert refused["isError"] and "did not allow" in refused["content"][0]["text"]


def test_the_context_says_so_and_a_correction_keeps_the_heart_rate(two):
    client, sees, blind, wid = two
    context = ok(client, blind, "get_coach_context")
    assert context["permissions"]["health"] is False and "health" not in context
    assert context["recent_workouts"]
    doc = ok(client, blind, "get_workout", workout_id=wid)["workout"]
    ok(client, blind, "save_workout_correction", workout=doc | {"notes": "x"}, note="a note")
    assert ok(client, sees, "get_workout", workout_id=wid)["heart"]["max_bpm"] == 150
    assert "heart_rate" in ok(client, sees, "list_changes", with_before=True)["changes"][0]["before"]
    before = ok(client, blind, "list_changes", with_before=True)["changes"][0]["before"]
    assert before["id"] == wid and "heart_rate" not in before


def test_only_health_keys_go():
    kept = {"rest_s": 60, "health": True, "threshold": 1, "notes": "heart_rate high"}
    assert without_health({**kept, "x": [{"peak_bpm": 1, "hr_source": "strap", "reps": 5}]}) == {
        **kept,
        "x": [{"reps": 5}],
    }
