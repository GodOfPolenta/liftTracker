# SPDX-License-Identifier: AGPL-3.0-or-later
import json
import re
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from test_mcp import call, env, ok  # noqa: F401 (env is a fixture)

from lifttracker_backend import coach, lifts, loads
from lifttracker_backend.admin import main as admin_main
from lifttracker_backend.for_friends import by_exercise
from lifttracker_backend.mcp_server import INSTRUCTIONS, ROUTINE_GUIDE
from lifttracker_backend.store import StoreError
from lifttracker_backend.validation import validate_routine

EX = "11111111-0000-4000-8000-000000000001"
OTHER = "11111111-0000-4000-8000-000000000002"
RT = "22222222-0000-4000-8000-000000000001"
GYM = "33333333-0000-4000-8000-000000000001"
NOW = "2026-12-23T08:00:00Z"
EXERCISES = {EX: {"id": EX, "name_en": "Bench press", "equipment_kinds": ["barbell"], "primary_muscles": ["chest"]}}
GYM_DOC = {
    "id": GYM,
    "name": "Home",
    "stations": [],
    "equipment": [
        {"id": "a", "kind": "barbell", "name": "Bar", "quantity": 1, "attributes": {"bar_kg": 20}},
        {"id": "b", "kind": "plate", "name": "20", "quantity": 4, "attributes": {"mass_kg": 20}},
        {"id": "c", "kind": "plate", "name": "1.25", "quantity": 2, "attributes": {"mass_kg": 1.25}},
    ],
    "updated_at": NOW,
}


def planned(low: int = 6, high: int = 8, load: float = 60, kind: str = "normal") -> dict:
    return {"set_type": kind, "reps_min": low, "reps_max": high, "load_kg": load, "load_mode": "total"}


def content(sets: list[dict] | None = None, key: str = "e1", exercise: str = EX) -> dict:
    return {
        "notes": "",
        "exercises": [{"key": key, "exercise_id": exercise, "rest_s": 120, "sets": sets or [planned()] * 3}],
    }


def session(
    day: str, reps: list[int], load: float = 60, routine: str | None = RT, extra: list[dict] | None = None
) -> dict:
    sets = [
        {
            "id": str(uuid.uuid4()),
            "set_type": "normal",
            "load_kg": load,
            "load_mode": "total",
            "reps": r,
            "completed": True,
        }
        for r in reps
    ]
    sets = [*(extra or []), *sets]
    return {
        "schema": "lifttracker.workout/1",
        "id": str(uuid.uuid4()),
        "name": "Upper",
        "started_at": f"{day}T18:00:00Z",
        "ended_at": f"{day}T19:00:00Z",
        "time_zone": "Europe/Rome",
        "source": "app",
        "routine_id": routine,
        "exercises": [
            {
                "id": str(uuid.uuid4()),
                "position": 1,
                "exercise": {"id": EX, "name": "Bench press", "source": "custom"},
                "sets": [{**s, "position": i + 1} for i, s in enumerate(sets)],
            }
        ],
        "recordings": [],
        "updated_at": f"{day}T19:00:00Z",
    }


def status(sessions: list[dict], sets: list[dict] | None = None, gym: dict | None = GYM_DOC) -> dict:
    return coach.progression(content(sets), RT, sessions, EXERCISES, gym)[0]


def test_increase_only_when_every_planned_set_reached_the_top():
    row = status([session("2026-12-20", [8, 8, 8])])
    assert (row["status"], row["load_kg"], row["next_load_kg"]) == ("increase", 60, 62.5)
    assert status([session("2026-12-20", [8, 8, 7])])["status"] == "continue"
    assert status([session("2026-12-20", [8, 8])])["status"] == "continue"
    # An extra set and a warm-up do not count against it.
    warm = [{"id": "w", "set_type": "warmup", "load_kg": 20, "load_mode": "total", "reps": 5, "completed": True}]
    assert status([session("2026-12-20", [8, 9, 8, 3], extra=warm)])["status"] == "increase"


def test_too_heavy_needs_two_sessions_in_a_row():
    bad, worse = session("2026-12-18", [5, 5, 4]), session("2026-12-20", [6, 5, 4])
    assert status([bad, worse])["status"] == "too_heavy"
    assert status([worse])["status"] == "continue"
    assert status([session("2026-12-16", [5, 5, 4]), session("2026-12-20", [6, 6, 4])])["status"] == "continue"


def test_misses_at_load_count_from_the_latest_back():
    history = [
        session("2026-12-10", [8, 8, 7], 60),
        session("2026-12-14", [8, 7, 7], 62.5),
        session("2026-12-18", [8, 8, 7], 62.5),
    ]
    assert status(history)["misses_at_load"] == 2
    assert status([*history, session("2026-12-20", [8, 8, 8], 62.5)])["misses_at_load"] == 0


def test_increases_in_a_row():
    days = zip(("08", "11", "14", "17", "20"), (60, 60, 62.5, 65, 67.5), strict=True)
    history = [session(f"2026-12-{day}", [8, 8, 8], load) for day, load in days]
    assert status(history)["increases_in_a_row"] == 3
    assert status(history[:2])["increases_in_a_row"] == 0


def test_next_routine_skips_the_ones_out_of_use():
    now = datetime(2026, 12, 23, tzinfo=UTC)
    dates = {"old": "2026-10-01T18:00:00Z", "a": "2026-12-20T18:00:00Z", "b": "2026-12-22T18:00:00Z", "new": None}
    plans = [{"id": k, "last_done_at": v, "weekdays": [], "once": False} for k, v in dates.items()]
    assert coach._next_routine(plans, {}, "UTC", now) == "a"
    assert coach._next_routine(plans[-1:], {}, "UTC", now) is None


def test_implausible_sessions_are_named():
    endless = session("2026-12-20", [8]) | {"ended_at": "2026-12-21T18:00:00Z"}
    walk = {"started_at": "2026-12-20T07:00:00Z", "name": "Walk", "kind": "treadmill"}
    rocket = walk | {"summary": {"max_speed_mps": 116}}
    assert coach._implausible([endless, session("2026-12-19", [8])], [rocket]) == [
        "2026-12-20 Upper: duration",
        "2026-12-20 Walk: speed",
    ]


def test_compare_with_plan_tells_skipped_partial_and_added():
    plan = content()
    plan["exercises"].append({"key": "e2", "exercise_id": OTHER, "sets": [planned()]})
    done = session("2026-12-20", [8, 5], 62.5)
    done["exercises"].append({**session("2026-12-20", [10])["exercises"][0], "position": 2, "planned_key": "gone"})
    result = coach.compare_with_plan(done, plan, EXERCISES)
    first, second = result["exercises"]
    assert (first["result"], first["sets_below_range"], first["sets_with_other_load"]) == ("partial", 1, 2)
    assert second["result"] == "skipped"
    assert [a["done"][0]["reps"] for a in result["added"]] == [10]


def test_session_notes_are_told_with_their_exercise():
    done = session("2026-12-20", [8])
    assert coach.session_notes(done) == []
    done["exercises"][0] |= {"notes": "Seat at 4", "session_notes": "Shoulder stiff"}
    assert [n["note"] for n in coach.session_notes(done)] == ["Shoulder stiff"]


def test_progression_without_history_or_target():
    assert status([])["status"] == "no_history"
    plank = {"set_type": "normal", "duration_s": 60}
    assert status([session("2026-12-20", [1])], sets=[plank])["status"] == "no_target"


def test_progression_prefers_sessions_of_the_same_routine():
    own, other = session("2026-12-18", [8, 8, 8]), session("2026-12-20", [4, 4, 4], routine=OTHER)
    assert status([own, other])["status"] == "increase"
    assert status([other])["sessions"][0]["workout_id"] == other["id"]


def test_kettlebells_are_not_dumbbells():
    def item(kg, **more):
        return {"kind": "fixed_weight", "quantity": 1, "attributes": {"mass_kg": kg, **more}}

    bells = {"equipment": [item(24, subkind="kettlebell"), item(16, subkind="kettlebell")]}
    swing = {"source_ref": "kettlebell-swing", "equipment_kinds": ["fixed_weight"]}
    curl = {"equipment_kinds": ["fixed_weight", "dumbbell_handle", "adjustable_dumbbell"]}
    assert (loads.kettlebell_loads(bells), loads.dumbbell_loads(bells)) == ([16, 24], [])
    assert loads.kinds_needed(swing) & loads.kinds_in(bells)
    assert not loads.kinds_needed(curl) & loads.kinds_in(bells)
    dumbbells = {"equipment": [item(10)]}
    assert not loads.kinds_needed(swing) & loads.kinds_in(dumbbells)
    assert loads.kinds_needed(curl) & loads.kinds_in(dumbbells)
    assert coach.next_load(bells, swing, 16, "total") == 24
    assert coach.next_load(bells, swing, 24, "total") is None
    assert coach.next_load(bells, {**swing, "source_ref": "Double_Kettlebell_Jerk"}, 16, "total") is None


def test_a_load_in_one_hand_can_be_a_kettlebell():
    gym = {
        "equipment": [
            {"kind": "fixed_weight", "name": "Kettlebell 16", "attributes": {"mass_kg": 16}},
            {"kind": "adjustable_dumbbell", "attributes": {"min_kg": 2, "max_kg": 10, "increment_kg": 2}},
        ]
    }
    jerk = {"source_ref": "Double_Kettlebell_Jerk", "equipment_kinds": ["fixed_weight"]}
    walk = {"equipment_kinds": ["fixed_weight", "dumbbell_handle", "adjustable_dumbbell", "kettlebell"]}
    curl = {"equipment_kinds": ["fixed_weight", "dumbbell_handle", "adjustable_dumbbell"]}
    assert loads.loads_in_hand(gym, jerk) == [16]
    assert loads.loads_in_hand(gym, walk) == [2, 4, 6, 8, 10, 16]
    assert loads.loads_in_hand(gym, curl) == [2, 4, 6, 8, 10]
    assert loads.kinds_needed(walk) & {"kettlebell"}


def test_next_load_is_never_invented():
    cable = {"equipment_kinds": ["cable_stack"]}
    stack = {"kind": "cable_stack", "attributes": {"increment_kg": 5, "max_kg": 60}}
    assert coach.next_load({"equipment": [stack]}, cable, 40, "total") == 45
    assert coach.next_load({"equipment": [stack]}, cable, 60, "total") is None
    mixed = {"equipment": [stack, {"kind": "cable_stack", "attributes": {"increment_kg": 2.5}}]}
    assert coach.next_load(mixed, cable, 40, "total") is None
    assert coach.next_load(None, cable, 40, "total") is None
    assert status([session("2026-12-20", [8, 8, 8], load=102.5)])["next_load_kg"] is None  # no more plates


def test_next_load_keeps_to_the_smallest_increase_of_the_exercise():
    bench = EXERCISES[EX]
    assert coach.next_load(GYM_DOC, bench, 60, "total", 4) == 100  # few plates there
    cable = {"equipment_kinds": ["cable_stack"]}
    stack = {"kind": "cable_stack", "attributes": {"increment_kg": 5, "max_kg": 60}}
    assert coach.next_load({"equipment": [stack]}, cable, 40, "total", 6) == 50
    assert coach.next_load({"equipment": [stack]}, cable, 55, "total", 6) is None
    assert coach.next_load({"equipment": []}, cable, 40, "total", 6) == 46  # the only number there is
    assert coach.next_load({"equipment": [stack]}, {**cable, "name_en": "Assisted pull-up"}, 40, "total") is None
    sessions = [session("2026-12-20", [8, 8, 8])]
    never = content()
    never["exercises"][0]["increase_kg"] = 0
    row = coach.progression(never, RT, sessions, EXERCISES, GYM_DOC)[0]
    assert (row["status"], row["next_load_kg"], row["increase_kg"]) == ("increase", None, 0)
    changed = coach.apply_changes(content(), [{"op": "update", "key": "e1", "fields": {"increase_kg": 2}}])
    assert coach.progression(changed, RT, sessions, EXERCISES, GYM_DOC)[0]["next_load_kg"] == 62.5


def test_smallest_increase_must_be_a_number():
    def codes(value):
        wanted = content()
        wanted["exercises"][0]["increase_kg"] = value
        found = validate_routine(wanted, EXERCISES, GYM_DOC)
        return [e["code"] for e in found["errors"] + found["warnings"] if "increase_kg" in e["message"]]

    assert [codes(v) for v in (None, 0, 2.5)] == [[], [], []]
    assert [codes(v) for v in (-1, "5", True, 500)] == [["invalid_content"]] * 4


def test_weeks_include_the_empty_ones_and_cardio():
    run = {"started_at": "2026-12-22T07:00:00Z", "time_zone": "Europe/Rome", "summary": {"duration_s": 1800}}
    now = datetime(2026, 12, 23, 8, tzinfo=UTC)
    rows = coach.weekly([session("2026-12-08", [8])], [run], EXERCISES, 3, now)
    assert [r["start"] for r in rows] == ["2026-12-07", "2026-12-14", "2026-12-21"]
    assert [r["workouts"] for r in rows] == [1, 0, 0]
    assert rows[2]["cardio_duration_s"] == 1800 and rows[2]["partial"] and not rows[1]["partial"]


def test_trend_counts_the_recent_sessions_and_carries_the_held_load():
    history = [session("2026-12-10", [8] * 3, 60), session("2026-12-14", [8] * 3, 70), session("2026-12-18", [8], 65)]
    now = datetime(2026, 12, 20, tzinfo=UTC)
    held = {r["exercise_id"]: r for r in lifts.lifts(history, EXERCISES, "UTC", now)["exercises"]}
    row = coach.exercise_trends(history, datetime(2026, 12, 12, tzinfo=UTC), held)[0]
    assert row["sessions"] == 2 and row["held"]["lines"][0]["best"]["load_kg"] == 70
    assert "history" not in row["held"]["lines"][0]


def test_a_load_lowered_during_the_session_is_not_ready_for_more():
    top = [{"set_type": "normal", "load_kg": 62.5, "load_mode": "total", "reps": 8, "completed": True}]
    assert status([session("2026-12-20", [8, 8], 60, extra=top)])["status"] == "continue"
    # The same drop, when it is planned, is what the routine asks for; so is a whole session a bit lighter.
    stepped = [planned(load=62.5), planned(), planned()]
    assert status([session("2026-12-20", [8, 8], 60, extra=top)], stepped)["status"] == "increase"
    assert status([session("2026-12-20", [8, 8, 8], 57.5)])["status"] == "increase"


def test_patch_changes_only_what_it_says():
    base = content([planned(kind="warmup", load=30), planned(), planned()])
    base["exercises"].append({"key": "e2", "exercise_id": OTHER, "sets": [planned()]})
    new = coach.apply_changes(
        base,
        [
            {"op": "set_load", "key": "e1", "load_kg": 62.5},
            {"op": "update", "key": "e2", "fields": {"rest_s": 90}},
            {"op": "add", "exercise": {"key": "e3", "exercise_id": EX, "sets": []}},
            {"op": "move", "key": "e3", "after_key": None},
            {"op": "move", "key": "e1", "after_key": "e2"},
        ],
    )
    assert [e["key"] for e in new["exercises"]] == ["e3", "e2", "e1"]
    assert [s["load_kg"] for s in new["exercises"][2]["sets"]] == [30, 62.5, 62.5]
    assert new["exercises"][1]["rest_s"] == 90
    assert [s["load_kg"] for s in base["exercises"][0]["sets"]] == [30, 60, 60]  # the original is untouched


@pytest.mark.parametrize(
    "change",
    [
        {"op": "set_load", "key": "nope", "load_kg": 60},
        {"op": "set_load", "key": "e1", "load_kg": "60"},
        {"op": "set_load", "key": "e1", "load_kg": 60, "from_load_kg": 99},
        {"op": "update", "key": "e1", "fields": {"key": "x"}},
        {"op": "move", "key": "e1"},
        {"op": "move", "key": "e1", "after_key": "nope"},
        {"op": "explode"},
        "e1",
    ],
)
def test_patch_refuses_what_it_does_not_understand(change):
    with pytest.raises(StoreError):
        coach.apply_changes(content(), [change])


def test_patch_asks_which_load_in_a_pyramid():
    pyramid = content([planned(load=60), planned(load=70)])
    with pytest.raises(StoreError, match="from_load_kg"):
        coach.apply_changes(pyramid, [{"op": "set_load", "key": "e1", "load_kg": 72.5}])
    new = coach.apply_changes(pyramid, [{"op": "set_load", "key": "e1", "load_kg": 72.5, "from_load_kg": 70}])
    assert [s["load_kg"] for s in new["exercises"][0]["sets"]] == [60, 72.5]


@pytest.fixture
def hub(env, capsys):  # noqa: F811
    client, headers = env
    assert admin_main(["create-token", "alice", "--label", "coach", "--ai"]) == 0
    ai = {"Authorization": f"Bearer {capsys.readouterr().out.strip().splitlines()[-1]}"}
    me = headers["alice"]
    exercise = {**EXERCISES[EX], "updated_at": NOW}
    routine = {"id": RT, "name": "Upper", "folder_id": None, "position": 1, "content": content(), "updated_at": NOW}
    for path, doc in ((f"exercises/{EX}", exercise), (f"gyms/{GYM}", GYM_DOC), (f"routines/{RT}", routine)):
        r = client.put(f"/api/v1/{path}", json=doc, headers=me)
        assert r.is_success, r.text
    return client, me, ai, headers["bob"]


def put_session(client, headers, doc) -> str:
    r = client.put(f"/api/v1/workouts/{doc['id']}", json=doc, headers=headers)
    assert r.is_success, r.text
    return doc["id"]


def recent(days: int) -> str:
    return (datetime.now(UTC) - timedelta(days=days)).date().isoformat()


def test_context_for_a_new_user_names_the_gaps(env):  # noqa: F811
    client, headers = env
    context = ok(client, headers["bob"], "get_coach_context")
    assert context["notes"] == [] and context["routines"] == [] and len(context["weeks"]) == 6
    assert {g["code"] for g in context["gaps"]} == {"no_goal", "no_limitations", "no_gym"}


def test_context_brings_everything_together(hub):
    client, me, ai, _ = hub
    done = session(recent(2), [8, 8, 8])
    done["notes"] = "felt easy"
    put_session(client, me, session(recent(5), [8, 7, 6]))
    put_session(client, me, done)
    put_session(client, me, session(recent(1), [5], routine=None) | {"deleted_at": NOW})
    ok(client, ai, "save_coach_note", basis="person", category="goal", title="Strength", body="Bench 100 kg by summer")
    ok(client, ai, "add_coach_comment", workout_id=done["id"], body="Well done")
    context = ok(client, ai, "get_coach_context", weeks=4)
    brief = ok(client, ai, "get_coach_context", weeks=4, brief=True)
    assert "exercises" not in brief and all("exercises" not in r and r["name"] for r in brief["routines"])
    assert brief["weeks"] == context["weeks"] and brief["recent_workouts"] == context["recent_workouts"]
    assert context["permissions"] == {"can_write": True, "ai_can_apply": False, "health": True}
    assert (context["notes"][0]["updated_by"], context["notes"][0]["basis"]) == ("ai", "person")
    assert context["recent_workouts"][0]["notes"] == "felt easy" and context["recent_workouts"][0]["comments"] == 1
    assert len(context["recent_workouts"]) == 2  # the deleted one is out
    routine = context["routines"][0]
    assert routine["times_done"] == 2 and routine["exercises"][0]["status"] == "increase"
    assert routine["exercises"][0]["next_load_kg"] == 62.5
    assert context["next_routine_id"] == RT
    assert "sleep" not in context["health"]["missing"] and context["health"]["activities"] == []
    assert context["health"]["body_mass"] is None
    assert context["exercises"][0]["held"]["lines"][0]["best"]["load_kg"] == 60
    assert context["weeks"][-1]["aerobic_min"] == 0
    assert {g["code"] for g in context["gaps"]} == {"no_limitations", "no_effort"}


def test_next_routine_follows_the_fixed_days():
    now = datetime(2026, 12, 23, 23, 30, tzinfo=UTC)  # already Thursday in Rome
    old = "2026-12-01T12:00:00Z"

    def plan(name: str, days: list[int], done: str | None) -> dict:
        return {"id": name, "weekdays": days, "last_done_at": done, "once": False}

    def following(*plans: dict, updated: str = old) -> str | None:
        return coach._next_routine(
            list(plans),
            {p["id"]: {"updated_at": updated, "position": -i} for i, p in enumerate(plans)},
            "Europe/Rome",
            now,
        )

    monday, thursday = plan("mon", [1], None), plan("thu", [4], None)
    saturday = plan("sat", [6], "2026-12-19T10:00:00Z")
    free = plan("free", [], "2026-12-20T18:00:00Z")
    assert following(free, monday, thursday, saturday) == "thu"
    assert following(free, monday, saturday) == "mon"
    assert following(free, monday, saturday, updated="2026-12-22T12:00:00Z") == "free"
    assert following(saturday, plan("mon", [1], "2026-12-22T18:00:00Z")) == "sat"
    assert following(plan("a", [4], None), plan("b", [4], None)) == "b"  # by position, as in the app
    assert following(plan("never", [], None)) is None


def test_an_assistant_sets_the_days_and_does_not_lose_them(hub):
    client, _, ai, _ = hub
    days = [{"op": "set_weekdays", "weekdays": [1, 4]}]
    patch = ok(client, ai, "propose_routine_patch", routine_id=RT, rationale="Twice a week", changes=days)
    assert patch["content"]["weekdays"] == [1, 4] and patch["content"]["exercises"]
    ok(client, ai, "withdraw_proposal", proposal_id=patch["id"])
    assert (
        coach.apply_changes(content() | {"weekdays": [1]}, [{"op": "set_weekdays", "weekdays": []}])["weekdays"] == []
    )
    bad = ok(client, ai, "validate_routine", content=content() | {"weekdays": [0]})
    assert not bad["ok"] and "weekdays" in bad["errors"][0]["message"]
    assert not ok(client, ai, "validate_routine", content=content() | {"weekdays": [1], "once": True})["ok"]


def test_a_new_version_keeps_the_days_and_a_variant_does_not_take_them(hub):
    client, me, ai, _ = hub
    doc = {"name": "Upper", "content": content() | {"weekdays": [1, 4]}, "updated_at": "2026-12-29T08:00:00Z"}
    assert client.put(f"/api/v1/routines/{RT}", json=doc | {"id": RT}, headers=me).status_code == 200
    assert ok(client, ai, "list_routines")["routines"][0]["weekdays"] == [1, 4]
    assert ok(client, ai, "get_coach_context")["routines"][0]["weekdays"] == [1, 4]
    whole = ok(client, ai, "propose_routine", name="Upper", routine_id=RT, content=content())
    assert whole["content"]["weekdays"] == [1, 4]
    # Days chosen while a proposal that does not speak of them waits are kept by approving it.
    client.put(f"/api/v1/routines/{RT}", json=doc | {"id": RT, "content": content()}, headers=me)
    whole = ok(client, ai, "propose_routine", name="Upper", routine_id=RT, content=content())
    client.put(f"/api/v1/routines/{RT}", json=doc | {"id": RT, "updated_at": "2026-12-29T09:00:00Z"}, headers=me)
    approve = client.post(f"/api/v1/proposals/{whole['id']}/decision", json={"decision": "approve"}, headers=me)
    assert approve.status_code == 200
    assert client.get(f"/api/v1/routines/{RT}", headers=me).json()["content"]["weekdays"] == [1, 4]
    change = [{"op": "set_load", "key": "e1", "load_kg": 62.5}]
    other = ok(
        client, ai, "propose_routine_patch", routine_id=RT, rationale="x", changes=change, as_new=True, name="Travel"
    )
    assert "weekdays" not in other["content"]


def test_compare_uses_the_revision_that_was_trained(hub):
    client, me, ai, bob = hub
    wid = put_session(client, me, session(recent(1), [8, 8, 8]) | {"routine_revision": 1})
    newer = {"id": RT, "name": "Upper", "content": content([planned(3, 5, 80)]), "updated_at": "2030-01-01T00:00:00Z"}
    assert client.put(f"/api/v1/routines/{RT}", json=newer, headers=me).is_success
    result = ok(client, ai, "compare_with_plan", workout_id=wid)
    assert result["revision"] == 1 and result["exercises"][0]["result"] == "done"
    assert result["exercises"][0]["sets_with_other_load"] == 0
    assert call(client, bob, "compare_with_plan", workout_id=wid)["isError"]
    free = put_session(client, me, session(recent(1), [8], routine=None))
    assert "routine" in call(client, ai, "compare_with_plan", workout_id=free)["content"][0]["text"]


def test_notes_are_private_logged_and_editable_by_the_person(hub):
    client, me, ai, bob = hub
    note = ok(client, ai, "save_coach_note", basis="person", category="limitation", title="Shoulder", body="No dips")
    ok(
        client,
        ai,
        "save_coach_note",
        basis="person",
        category="limitation",
        title="Shoulder",
        body="Dips are fine",
        note_id=note["id"],
    )
    assert client.get("/api/v1/coach/notes", headers=bob).json() == {"notes": []}
    assert call(client, bob, "delete_coach_note", note_id=note["id"])["isError"]
    assert call(client, ai, "save_coach_note", basis="person", category="mood", title="x", body="y")["isError"]
    change = ok(client, ai, "list_changes", with_before=True)["changes"][0]
    assert change["kind"] == "coach_note" and change["before"]["body"] == "No dips"

    path = f"/api/v1/coach/notes/{note['id']}"
    edit = {
        "id": note["id"],
        "category": "limitation",
        "title": "Shoulder",
        "body": "Mine",
        "updated_at": "2030-01-01T00:00:00Z",
    }
    assert client.put(path, json=edit, headers=ai).status_code == 403
    assert client.put(path, json=edit, headers=bob).status_code == 404
    assert client.put(path, json=edit | {"body": " "}, headers=me).status_code == 400
    assert client.put(path, json=edit, headers=me).json()["updated_by"] == "user"
    gone = {"id": note["id"], "updated_at": "2030-01-02T00:00:00Z", "deleted_at": "2030-01-02T00:00:00Z"}
    assert client.put(path, json=gone, headers=me).is_success
    assert client.get("/api/v1/coach/notes", headers=me).json() == {"notes": []}


def test_comments_only_on_own_workouts(hub):
    client, me, ai, bob = hub
    wid = put_session(client, me, session(recent(1), [8]))
    comment = ok(client, ai, "add_coach_comment", workout_id=wid, body="Rest longer")
    assert comment["author"] == "ai"
    assert call(client, bob, "add_coach_comment", workout_id=wid, body="hi")["isError"]
    assert (
        client.get(f"/api/v1/coach/comments?target_id={wid}", headers=me).json()["comments"][0]["body"] == "Rest longer"
    )
    assert client.get("/api/v1/coach/comments", headers=bob).json() == {"comments": []}
    gone = {"id": comment["id"], "updated_at": "2030-01-02T00:00:00Z", "deleted_at": "2030-01-02T00:00:00Z"}
    assert client.put(f"/api/v1/coach/comments/{comment['id']}", json=gone, headers=me).is_success
    assert ok(client, ai, "list_coach_comments") == {"comments": []}


def test_patch_becomes_the_only_pending_proposal(hub):
    client, me, ai, _ = hub
    change = [{"op": "set_load", "key": "e1", "load_kg": 62.5}]
    first = ok(client, ai, "propose_routine_patch", routine_id=RT, changes=change, rationale="top of the range")
    assert first["status"] == "pending" and first["name"] == "Upper"
    refused = ok(
        client, ai, "propose_routine_patch", routine_id=RT, rationale="x", changes=[change[0] | {"load_kg": 61}]
    )
    assert refused["validation"]["ok"] is False
    assert [p["id"] for p in ok(client, ai, "list_proposals", status="pending")["proposals"]] == [first["id"]]
    again = [change[0] | {"load_kg": 65 - 2.5 - 2.5}]
    second = ok(client, ai, "propose_routine_patch", routine_id=RT, changes=again, rationale="on second thought")
    pending = client.get("/api/v1/proposals?status=pending", headers=me).json()["proposals"]
    assert [p["id"] for p in pending] == [second["id"]]
    # The person edits the routine meanwhile: the proposal is flagged as outdated.
    mine = {"id": RT, "name": "Upper", "content": content([planned(8, 10)]), "updated_at": "2030-01-01T00:00:00Z"}
    assert client.put(f"/api/v1/routines/{RT}", json=mine, headers=me).is_success
    assert ok(client, ai, "get_coach_context")["proposals"]["pending"][0]["outdated"] is True


def test_an_added_exercise_gets_a_key_that_was_never_used():
    start = {"exercises": [{"key": "e1"}, {"key": "e2"}]}
    changes = [{"op": "remove", "key": "e2"}, {"op": "add", "exercise": {"exercise_id": EX, "sets": []}}]
    changes.append({"op": "add", "exercise": {"key": "e3", "exercise_id": EX, "sets": []}})
    assert [e["key"] for e in coach.apply_changes(start, changes)["exercises"]] == ["e1", "e4", "e3"]


def test_a_new_name_alone_is_a_change_of_the_same_routine(hub):
    client, _, ai, _ = hub
    renamed = ok(client, ai, "propose_routine_patch", routine_id=RT, rationale="x", changes=[], name="Light legs")
    assert (renamed["routine_id"], renamed["name"]) == (RT, "Light legs")
    assert renamed["content"] == ok(client, ai, "get_routine", routine_id=RT)["content"]
    assert call(client, ai, "propose_routine_patch", routine_id=RT, rationale="x", changes=[])["isError"]
    # It would take the place of the change that waits, and lose it.
    assert call(client, ai, "propose_routine_patch", routine_id=RT, rationale="x", changes=[], name="Legs")["isError"]


def test_the_oldest_day_of_a_friend_shows_how_it_is_going():
    def day(n: int) -> dict:
        done = {"set_type": "normal", "reps": 5, "load_kg": 50 + n, "load_mode": "total", "completed": True}
        entry = {"exercise": {"id": "a"}, "sets": [done]}
        return {"started_at": f"2026-12-{n:02d}T10:00:00Z", "exercises": [entry, entry]}

    (four,) = by_exercise([day(n) for n in (9, 7, 5, 3, 1)])
    assert [d["on"][-2:] for d in four["last"]] == ["09", "07", "05"]
    assert (four["days"], four["first"]["sets"][0]["load_kg"]) == (5, 51)
    assert "first" not in by_exercise([day(1)])[0]


def test_a_patch_changes_one_set_and_leaves_the_others(hub):
    client, _, ai, _ = hub
    ok_patch = [{"op": "update_set", "key": "e1", "set": 2, "fields": {"load_kg": 40, "rir": 3}}]
    done = ok(client, ai, "propose_routine_patch", routine_id=RT, changes=ok_patch, rationale="back-off")
    sets = done["content"]["exercises"][0]["sets"]
    assert [s["load_kg"] for s in sets] == [60, 40, 60]
    assert sets[1] == planned(load=40) | {"rir": 3}


@pytest.mark.parametrize("change", [{"set": 0}, {"set": 4}, {"set": True}, {"fields": {}}, {"fields": {"kg": 1}}])
def test_a_patch_of_one_set_must_say_which_and_what(change):
    with pytest.raises(StoreError):
        coach.apply_changes(content(), [{"op": "update_set", "key": "e1", "set": 1, "fields": {"load_kg": 1}} | change])


def test_prompts_are_offered(env):  # noqa: F811
    client, headers = env
    from test_mcp import PROTOCOL

    body = {"jsonrpc": "2.0", "id": 1, "method": "prompts/list"}
    r = client.post("/mcp", json=body, headers=headers["alice"] | PROTOCOL)
    assert {p["name"] for p in r.json()["result"]["prompts"]} == {"weekly_review", "next_block"}


def test_the_guide_for_routines_is_offered_and_its_example_is_valid(env):  # noqa: F811
    client, headers = env
    me = headers["alice"]
    guide = ok(client, me, "get_routine_guide")["guide"]
    example = json.loads(guide.split("```json")[1].split("```")[0])
    bench, pull_up = example["exercises"]
    for item, query in ((bench, "bench press"), (pull_up, "pull up")):
        found = ok(client, me, "search_exercises", query=query, only_available=False)["exercises"]
        item["exercise_id"] = found[0]["id"]
    checked = ok(client, me, "validate_routine", content=example)
    assert (checked["ok"], checked["errors"], checked["warnings"]) == (True, [], [])
    # What the guide says below its example.
    assert [(o["key"], o["set"], o["rest_after_s"]) for o in checked["order"]] == [
        ("e1", 1, 120),
        *[row for n in (1, 2, 3) for row in (("e1", n + 1, 75), ("e2", n, 120))],
    ]


def test_the_guide_names_only_what_exists(env):  # noqa: F811
    client, headers = env
    from test_mcp import PROTOCOL

    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
    tools = client.post("/mcp", json=body, headers=headers["alice"] | PROTOCOL).json()["result"]["tools"]
    names = {t["name"] for t in tools}
    verbs = r"\b(?:get|list|search|propose|save|validate|compare|import)_[a-z_]+"
    for text in (ROUTINE_GUIDE, INSTRUCTIONS):
        assert set(re.findall(verbs, text)) <= names
    assert "get_routine_guide" in INSTRUCTIONS
    assert len(INSTRUCTIONS.encode()) < 2048
