# SPDX-License-Identifier: AGPL-3.0-or-later
"""Routines for a chosen gym, and for one workout (docs/mcp.md, "Implemented in backend 0.51")."""

import uuid

from test_coach import GYM_DOC, NOW, RT, content, hub, ok, planned, session  # noqa: F401 (hub is a fixture)
from test_mcp import call, env  # noqa: F401 (env is a fixture)

AWAY = "33333333-0000-4000-8000-000000000002"
EMPTY = "33333333-0000-4000-8000-000000000003"


def add_gyms(client, me) -> None:
    bar = {"id": "x", "kind": "barbell", "name": "Bar", "quantity": 1, "attributes": {"bar_kg": 15}}
    plates = {"id": "y", "kind": "plate", "name": "10", "quantity": 4, "attributes": {"mass_kg": 10}}
    for gym in (
        {"id": AWAY, "name": "Away", "stations": [], "equipment": [bar, plates], "updated_at": NOW},
        {"id": EMPTY, "name": "New", "stations": [], "equipment": [], "updated_at": NOW},
    ):
        assert client.put(f"/api/v1/gyms/{gym['id']}", json=gym, headers=me).is_success
    profile = client.get("/api/v1/me", headers=me).json()["profile"]
    mine = {**profile, "default_gym_id": GYM_DOC["id"], "updated_at": "2030-01-01T00:00:00Z"}
    r = client.put("/api/v1/me/profile", json=mine, headers=me)
    assert r.is_success, r.text


def approve(client, me, proposal: dict) -> dict:
    url = f"/api/v1/proposals/{proposal['id']}/decision"
    r = client.post(url, json={"decision": "approve"}, headers=me)
    assert r.is_success, r.text
    return r.json()


def test_the_context_says_which_gym_is_in_use(hub):  # noqa: F811
    client, me, ai, _ = hub
    add_gyms(client, me)
    gyms = {g["name"]: g for g in ok(client, ai, "get_coach_context")["gyms"]}
    assert {n: (g["in_use"], g["equipment_known"]) for n, g in gyms.items()} == {
        "Home": (True, True),
        "Away": (False, True),
        "New": (False, False),
    }


def test_what_of_a_routine_does_not_fit_in_another_gym(hub):  # noqa: F811
    client, me, ai, _ = hub
    add_gyms(client, me)
    assert ok(client, ai, "validate_routine", routine_id=RT)["ok"]
    there = ok(client, ai, "validate_routine", routine_id=RT, gym_id=AWAY)
    assert {(e["code"], tuple(e["suggested_load_kg"])) for e in there["errors"]} == {("load_not_achievable", (35, 55))}
    equipment = ok(client, ai, "get_equipment", gym_id=AWAY)
    assert equipment["in_use"] is False
    assert [g["name"] for g in equipment["other_gyms"] if g["in_use"]] == ["Home"]
    assert call(client, ai, "validate_routine")["isError"] is True
    unknown = ok(client, ai, "validate_routine", routine_id=RT, gym_id=EMPTY)
    assert unknown["ok"] and [w["code"] for w in unknown["warnings"]] == ["equipment_unknown"]
    assert ok(client, ai, "search_exercises", gym_id=EMPTY)["filtered_by_gym"] is False


def test_an_adaptation_leaves_the_original_alone(hub):  # noqa: F811
    client, me, ai, _ = hub
    add_gyms(client, me)
    before = client.get(f"/api/v1/routines/{RT}", headers=me).json()
    change = {
        "routine_id": RT,
        "changes": [{"op": "set_load", "key": "e1", "load_kg": 55}],
        "rationale": "other plates",
        "gym_id": AWAY,
        "as_new": True,
    }
    assert call(client, ai, "propose_routine_patch", **change)["isError"] is True  # the same name twice
    new = ok(client, ai, "propose_routine_patch", **change, name="Upper, Away")
    assert (new["routine_id"], new["status"]) == (None, "pending")
    made = approve(client, me, new)
    assert made["routine_id"] != RT
    assert client.get(f"/api/v1/routines/{RT}", headers=me).json() == before


def test_a_routine_for_one_workout_goes_when_it_is_done(hub):  # noqa: F811
    client, me, ai, _ = hub
    new = ok(client, ai, "propose_routine", name="Today", content=content([planned()]), once=True)
    routine_id = approve(client, me, new)["routine_id"]
    url = f"/api/v1/routines/{routine_id}"
    done = session("2026-12-28", [8], routine=routine_id)
    done["id"] = str(uuid.uuid4())
    running = {**done, "ended_at": None}
    assert client.put(f"/api/v1/workouts/{done['id']}", json=running, headers=me).is_success
    assert not client.get(url, headers=me).json().get("deleted_at")
    done["updated_at"] = "2030-01-01T00:00:00Z"
    assert client.put(f"/api/v1/workouts/{done['id']}", json=done, headers=me).is_success
    assert client.get(url, headers=me).json().get("deleted_at")
    # What was planned can still be compared, and an ordinary routine stays.
    assert ok(client, ai, "compare_with_plan", workout_id=done["id"])["routine"] == "Today"
    other = session("2026-12-28", [8])
    assert client.put(f"/api/v1/workouts/{other['id']}", json=other, headers=me).is_success
    assert not client.get(f"/api/v1/routines/{RT}", headers=me).json().get("deleted_at")


def test_a_routine_in_use_never_becomes_one_for_a_single_workout(hub):  # noqa: F811
    client, _, ai, _ = hub
    args = {"name": "Upper", "content": content(), "routine_id": RT}
    assert call(client, ai, "propose_routine", **args, once=True)["isError"] is True
    changes = [{"op": "set_load", "key": "e1", "load_kg": 62.5}]
    assert call(client, ai, "propose_routine_patch", routine_id=RT, changes=changes, rationale="x", once=True)[
        "isError"
    ]
