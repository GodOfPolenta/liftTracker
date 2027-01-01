# SPDX-License-Identifier: AGPL-3.0-or-later
"""The workout in progress for an assistant the person connected (docs/api.md, "Workout in progress")."""

import pytest
from test_api import WID, workout
from test_assistant import OPEN, open_workout
from test_mcp import call, env, ok  # noqa: F401 (a fixture)

from lifttracker_backend.admin import main as admin_main

PATH = f"/api/v1/workout-in-progress/{OPEN}"
LIGHTER = {"workout_id": OPEN, "sets": [{"id": "s3", "load_kg": 55}], "note": "Set 3 at 55 kg: tired"}


@pytest.fixture
def ai(env, capsys):  # noqa: F811
    """Alice with an assistant: the client, her device, her assistant, Bob."""
    client, h = env
    assert client.get(PATH, headers=h["alice"]).json() == {"wanted": False, "change": None}
    client.put(PATH, json=open_workout(), headers=h["alice"])
    with client.app.state.db.connect() as c:
        assert c.execute("SELECT COUNT(*) FROM workouts_in_progress").fetchone()[0] == 0
    assert admin_main(["create-token", "alice", "--label", "claude", "--ai"]) == 0
    token = capsys.readouterr().out.strip().splitlines()[-1]
    return client, h["alice"], {"Authorization": f"Bearer {token}"}, h["bob"]


def test_a_connected_assistant_changes_what_is_left(ai):
    client, me, claude, bob = ai
    assert ok(client, claude, "get_workout_in_progress") == {"workout": None}
    assert call(client, claude, "propose_workout_change", **LIGHTER)["isError"] is True
    assert client.put(PATH, json=open_workout(), headers=me).json() == {"wanted": True, "change": None}
    read = ok(client, claude, "get_workout_in_progress")
    assert read["workout"]["name"] == "Push" and read["last_change"] is None
    assert "heart_rate" not in read["workout"] and "feedback" not in read["workout"]
    assert ok(client, bob, "get_workout_in_progress") == {"workout": None}
    assert (
        "write in note"
        in call(client, claude, "propose_workout_change", **LIGHTER | {"note": None})["content"][0]["text"]
    )
    first = ok(client, claude, "propose_workout_change", **LIGHTER)
    made = ok(client, claude, "propose_workout_change", **LIGHTER | {"remove_sets": ["s2"]})
    assert made["status"] == "pending"
    shown = client.get(PATH, headers=me).json()["change"]
    assert shown["id"] == made["id"] and shown["change"]["remove_sets"] == ["s2"]
    path = f"/api/v1/workout-changes/{made['id']}"
    # The assistant cannot approve what it wrote, nor can anybody else.
    assert client.put(path, json={"approve": True}, headers=claude).status_code == 403
    assert client.get(PATH, headers=claude).status_code == 403
    assert client.put(path, json={"approve": True}, headers=bob).status_code == 404
    assert client.put(path, json={"approve": "yes"}, headers=me).status_code == 400
    assert client.put(path, json={"approve": True}, headers=me).json() == {"status": "approved"}
    assert client.put(path, json={"approve": True}, headers=me).status_code == 200
    assert client.put(path, json={"approve": False}, headers=me).status_code == 409
    old = client.put(f"/api/v1/workout-changes/{first['id']}", json={"approve": True}, headers=me)
    assert old.status_code == 404
    assert client.get(PATH, headers=me).json()["change"] is None
    last = ok(client, claude, "get_workout_in_progress")["last_change"]
    assert last == {"id": made["id"], "status": "approved", "note": LIGHTER["note"]}


def test_the_copy_goes_away_with_the_workout(ai):
    client, me, claude, _ = ai
    db = client.app.state.db
    client.put(PATH, json=open_workout(), headers=me)
    made = ok(client, claude, "propose_workout_change", **LIGHTER)
    assert client.delete(PATH, headers=me).status_code == 204
    assert ok(client, claude, "get_workout_in_progress") == {"workout": None}
    path = f"/api/v1/workout-changes/{made['id']}"
    assert client.put(path, json={"approve": True}, headers=me).status_code == 404
    # Finished, without a word to the copy.
    client.put(f"/api/v1/workout-in-progress/{WID}", json=open_workout(id=WID), headers=me)
    assert ok(client, claude, "get_workout_in_progress")["workout"]["id"] == WID
    assert client.put(f"/api/v1/workouts/{WID}", json=workout(), headers=me).is_success
    assert ok(client, claude, "get_workout_in_progress") == {"workout": None}
    # Left there.
    client.put(PATH, json=open_workout(), headers=me)
    with db.connect() as c:
        c.execute("UPDATE workouts_in_progress SET at = '2026-01-01T00:00:00.000Z'")
    assert ok(client, claude, "get_workout_in_progress") == {"workout": None}
    # The assistant is disconnected during the workout.
    client.put(PATH, json=open_workout(), headers=me)
    assert admin_main(["revoke", "alice", "--label", "claude"]) == 0
    assert client.get(PATH, headers=me).json() == {"wanted": False, "change": None}
    with db.connect() as c:
        assert c.execute("SELECT COUNT(*) FROM workouts_in_progress").fetchone()[0] == 0


def test_what_is_not_a_workout_is_refused(ai):
    client, me, _, _ = ai
    for wrong in ([], {"id": OPEN}, open_workout(id=WID), open_workout(name="x" * 450_000)):
        assert client.put(PATH, json=wrong, headers=me).status_code == 400
    assert client.put(PATH, content=b"{", headers=me).status_code == 400


def test_rests_and_notes_of_the_exercises(ai):
    client, me, claude, _ = ai
    doc = open_workout()
    for s in doc["exercises"][0]["sets"]:
        s |= {"rest_planned_s": 75 if s["completed"] else 90, "reps_prefilled": 8}
    client.put(PATH, json=doc, headers=me)
    read = ok(client, claude, "get_workout_in_progress")["workout"]["exercises"][0]
    assert read["rest_s"] == 90 and read["sets"][0]["reps_prefilled"] == 8

    def refused(**change) -> str:
        answer = call(client, claude, "propose_workout_change", workout_id=OPEN, **change)
        assert answer["isError"] is True
        return answer["content"][0]["text"]

    rest = {"id": "e1", "rest_s": 120}
    assert "write in note" in refused(exercises=[rest])
    assert "rest_s must be" in refused(exercises=[{"id": "e1", "rest_s": -5}], note="x")
    assert "nothing changes" in refused(exercises=[{"id": "e1"}])
    assert "not in this workout" in refused(exercises=[{"id": "e9", "rest_s": 60}])
    assert "goes away" in refused(exercises=[rest], remove_exercises=["e1"], note="x")
    # A note alone changes nothing of what is left.
    ok(
        client,
        claude,
        "propose_workout_change",
        workout_id=OPEN,
        exercises=[{"id": "e1", "session_notes": " Slow\n down "}],
    )
    assert client.get(PATH, headers=me).json()["change"]["change"]["exercises"] == [
        {"id": "e1", "session_notes": "Slow down", "was": ""}
    ]
    other = {"exercise_id": doc["exercises"][0]["exercise"]["id"], "in_place_of": "e1", "rest_s": 60}
    other |= {"sets": [{"done": False, "reps": 8}], "session_notes": "Lighter"}
    ok(client, claude, "propose_workout_change", workout_id=OPEN, add_exercises=[other], note="Tired")
    new = client.get(PATH, headers=me).json()["change"]["change"]["add_exercises"][0]
    assert new["rest_s"] == 60 and new["session_notes"] == "Lighter"


def test_order_supersets_and_what_to_do_now(ai):
    client, me, claude, _ = ai
    first = open_workout()["exercises"][0]
    others = [
        first | {"id": f"e{n}", "sets": [s | {"id": f"{n}-{s['id']}", "completed": False} for s in first["sets"]]}
        for n in (2, 3)
    ]
    client.put(PATH, json=open_workout(exercises=[first, *others]), headers=me)

    def propose(**change) -> dict:
        return call(client, claude, "propose_workout_change", workout_id=OPEN, note="Rack taken", **change)

    def refused(**change) -> str:
        answer = propose(**change)
        assert answer["isError"] is True
        return answer["content"][0]["text"]

    def kept() -> dict:
        return client.get(PATH, headers=me).json()["change"]["change"]

    assert propose(order=[["e2", "e3"], ["e1"]], next="e2")["isError"] is False
    assert kept()["order"] == [["e2", "e3"], ["e1"]] and kept()["next"] == "e2"
    assert "look at e3" in refused(order=[["e1"], ["e2"]])
    assert "look at e2" in refused(order=[["e1"], ["e2"], ["e2", "e3"]])
    assert "look at e3" in refused(order=[["e1"], ["e2"], ["e3"]], remove_exercises=["e3"])
    assert "next must be" in refused(next="e9")
    new = {"exercise_id": first["exercise"]["id"], "sets": [{"done": False, "reps": 8}]}
    adds = [new | {"ref": "extra"}, new | {"ref": "instead", "in_place_of": "e3"}]
    assert propose(add_exercises=adds, order=[["e1", "extra"], ["instead"], ["e2"]], next="instead")["isError"] is False
    change = kept()
    extra, instead = (a["id"] for a in change["add_exercises"])
    assert change["order"] == [["e1", extra], ["e3"], ["e2"]] and change["next"] == instead
    assert "name of its own" in refused(add_exercises=[new | {"ref": "e1"}])
