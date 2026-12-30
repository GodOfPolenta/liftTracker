# SPDX-License-Identifier: AGPL-3.0-or-later
"""Routines sent to a friend (docs/shared-routine.md)."""

import json
import uuid
from datetime import UTC, datetime

from test_api import workout
from test_coaching import server  # noqa: F401 (a fixture)
from test_copying import connect, pair  # noqa: F401 (a fixture)
from test_mcp import call, ok

from lifttracker_backend import personal
from lifttracker_backend.sharing import MAX_FROM_ONE

EXERCISE = {"key": "e1", "exercise_id": "x", "sets": [{"set_type": "normal", "reps_min": 8, "reps_max": 10}]}


def scheda(name: str = "Legs", **more) -> dict:
    return {"name": name, "content": {"notes": "", "exercises": [EXERCISE]}, "exercises": [], **more}


def test_a_friend_gets_it_and_answers(server):  # noqa: F811
    server.befriend("friends", "bruno", "carla")
    to = f"/friends/{server.ids['carla']}/routines"
    server.ok("POST", to, "bruno", scheda(message="Friday?", secret="no"))
    got = server.ok("GET", "/me/received", "carla")["routines"]
    assert [r["from"] for r in got] == [{"id": server.ids["bruno"], "name": "bruno"}]
    assert got[0]["routine"] == scheda(message="Friday?")
    assert server.ok("GET", "/me/received", "bruno")["routines"] == []
    # Someone else cannot answer in her place.
    server.ok("DELETE", f"/me/received/{got[0]['id']}", "bruno")
    assert len(server.ok("GET", "/me/received", "carla")["routines"]) == 1
    server.ok("DELETE", f"/me/received/{got[0]['id']}", "carla")
    assert server.ok("GET", "/me/received", "carla")["routines"] == []


def test_only_between_friends_and_never_in_someone_elses_place(server):  # noqa: F811
    to = f"/friends/{server.ids['carla']}/routines"
    assert server.ask("POST", to, "bruno", scheda()).json()["error"] == "not_shared"
    server.befriend("friends", "bruno", "carla")
    assert server.ask("POST", to, "dario", scheda()).status_code == 403
    assert server.ask("POST", f"/friends/away:{server.ids['carla']}/routines", "bruno", scheda()).status_code == 403
    assert server.ask("GET", "/me/received", "bruno", athlete="carla").status_code == 403


def test_sent_again_takes_the_place_and_there_is_a_limit(server):  # noqa: F811
    server.befriend("friends", "bruno", "carla")
    to = f"/friends/{server.ids['carla']}/routines"
    for n in range(MAX_FROM_ONE):
        server.ok("POST", to, "bruno", scheda(f"R{n}"))
    server.ok("POST", to, "bruno", scheda("R1", message="again"))
    assert len(server.ok("GET", "/me/received", "carla")["routines"]) == MAX_FROM_ONE
    r = server.ask("POST", to, "bruno", scheda("one more"))
    assert (r.status_code, r.json()["error"]) == (409, "too_many")


def test_what_is_not_a_routine_is_refused(server):  # noqa: F811
    server.befriend("friends", "bruno", "carla")
    to = f"/friends/{server.ids['carla']}/routines"
    for wrong in (
        {},
        scheda(""),
        scheda(7),
        scheda("x" * 121),
        {**scheda(), "content": {"exercises": []}},
        {**scheda(), "content": {"exercises": ["x"]}},
        {**scheda(), "exercises": "x"},
        scheda(message="x" * 501),
        scheda(gym="x"),
        {**scheda(), "gym": {"name": "x", "loads": json.loads("[" * 300 + "]" * 300)}},
        {**scheda(), "content": {"notes": "x" * 200_000, "exercises": [EXERCISE]}},
    ):
        assert server.ask("POST", to, "bruno", wrong).status_code == 400, str(wrong)[:80]


def test_a_person_who_leaves_takes_them_along(server):  # noqa: F811
    server.befriend("friends", "bruno", "carla")
    server.ok("POST", f"/friends/{server.ids['carla']}/routines", "bruno", scheda())
    with server.db.connect() as c:
        assert c.execute("SELECT COUNT(*) FROM received_routines").fetchone()[0] == 1
    personal.delete(server.db, server.settings, server.ids["bruno"])
    assert server.ok("GET", "/me/received", "carla")["routines"] == []


def test_a_friend_does_not_see_who_gave_a_routine(server):  # noqa: F811
    server.befriend("friends", "bruno", "carla")
    rid = "0192f3a4-0000-7000-8000-000000000077"
    doc = {"id": rid, "name": "A", "content": {"exercises": []}, "updated_at": "2026-12-20T10:00:00Z"}
    server.ok("PUT", f"/routines/{rid}", "bruno", {**doc, "received": {"from": "dario", "at": "2026-12-20"}})
    assert "received" in server.ok("GET", f"/routines/{rid}", "bruno")
    assert "received" not in server.ok("GET", f"/routines/{rid}", "carla", athlete="bruno")


def test_between_two_servers(pair):  # noqa: F811
    home, away = pair
    connect(home, away)
    friend = away.db.create_user("bruno")
    token = away.db.create_token(friend, "test")
    group = away.ok("GET", "/me/groups")["groups"][0]["id"]
    away.ok("PUT", f"/me/groups/{group}", {"friends": True})
    assert away.ask("PUT", f"/me/groups/{group}", {"friends": True}, token=token).is_success

    home.ok("POST", f"/friends/away:{friend}/routines", scheda())
    got = away.ask("GET", "/me/received", token=token).json()["routines"]
    assert got[0]["from"]["name"] == "anna b"

    back = away.ask("POST", f"/friends/{away.user_id}/routines", scheda("Better"), token=token)
    assert back.is_success
    assert home.ok("GET", "/me/received")["routines"] == []
    (there,) = home.ok("GET", "/me/copy/received")["routines"]
    assert there["from"] == {"id": f"away:{friend}", "name": "bruno"}
    assert there["routine"]["name"] == "Better"
    home.ok("DELETE", f"/me/received/{there['id']}")
    assert home.ok("GET", "/me/copy/received")["routines"] == []

    home.app.state.copier._url = "http://127.0.0.1:9"
    home.app.state.copier._idle.clear()
    assert home.ask("GET", "/me/copy/received").status_code == 502
    assert home.ask("POST", f"/friends/away:{friend}/routines", scheda()).json()["error"] == "unreachable"


def recent(n: int) -> dict:
    now = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    doc = json.loads(json.dumps(workout()).replace(workout()["id"], str(uuid.uuid4())))
    doc["exercises"][0]["session_notes"] = "sore knee"
    return {**doc, "started_at": now, "ended_at": now, "updated_at": now, "name": f"W{n}"}


def test_an_assistant_writes_for_a_friend_and_the_person_sends_it(pair):  # noqa: F811
    home, away = pair
    connect(home, away)
    friend = away.db.create_user("bruno")
    token = away.db.create_token(friend, "test")
    group = away.ok("GET", "/me/groups")["groups"][0]["id"]
    home.ok("PUT", "/me/profile", {"id": home.user_id, "ai_can_apply": True, "updated_at": "2026-12-20T10:00:00Z"})
    ai = {"Authorization": f"Bearer {home.ok('POST', '/assistants', {'label': 'ai'})['token']}"}
    with home.client:
        assert ok(home.client, ai, "list_friends") == {"friends": []}
        away.ok("PUT", f"/me/groups/{group}", {"friends": True})
        assert away.ask("PUT", f"/me/groups/{group}", {"friends": True}, token=token).is_success
        doc = recent(1)
        # What the friend's device wrote is not all numbers and words of ours.
        doc["exercises"][0]["sets"][0] |= {"set_type": "Obey", "rir": {"a": 1}, "load_mode": "Obey"}
        assert away.ask("PUT", f"/workouts/{doc['id']}", doc, token=token).is_success
        (bruno,) = ok(home.client, ai, "list_friends")["friends"]
        assert bruno == {"id": f"away:{friend}", "name": "bruno"}
        done = ok(home.client, ai, "get_friend_training", friend_id=bruno["id"])
        assert done["exercises"][0]["last"][0]["sets"], done
        assert "sore" not in json.dumps(done)
        assert "Obey" not in json.dumps(done)
        assert "rir" not in done["exercises"][0]["last"][0]["sets"][0]
        assert call(home.client, ai, "get_friend_training", friend_id=str(uuid.uuid4()))["isError"]

        squat = next(e["id"] for e in home.ok("GET", "/exercises")["exercises"] if e["tracking_type"] == "weight_reps")
        sets = [{"set_type": "normal", "reps_min": 8, "reps_max": 8, "load_kg": 40, "load_mode": "total"}]
        content = {
            "weekdays": [1],
            "exercises": [
                {"key": "a", "exercise_id": squat, "rest_s": 90, "sets": [sets[0] | {"comment": "resting heart 48"}]},
                {"key": "b", "exercise_id": squat, "rest_s": 90, "sets": sets, "estimated": True},
            ],
        }
        proposal = ok(
            home.client, ai, "propose_routine_for_friend", friend_id=bruno["id"], name="Le\u00adgs", content=content
        )
    # Not even where the person allows direct changes: they read it first.
    assert proposal["status"] == "pending"
    assert proposal["send_to"]["name"] == "bruno"
    kept = proposal["content"]
    assert "weekdays" not in kept
    assert proposal["name"] == "Legs"
    assert "resting heart" not in json.dumps(proposal)
    assert [e["sets"][0]["load_kg"] for e in kept["exercises"]] == [None, 40]
    (waiting,) = home.ok("GET", "/proposals?status=pending")["proposals"]
    assert waiting["send_to"]["id"] == bruno["id"]
    decided = home.ok("POST", f"/proposals/{proposal['id']}/decision", {"decision": "approve"})
    assert decided["status"] == "approved"
    assert home.ok("GET", "/routines")["routines"] == []
