# SPDX-License-Identifier: AGPL-3.0-or-later
"""The same cases as web/src/lib/workout.test.ts, "only the last warm-up is rested like a working set"."""

from test_coach import RT, content, hub, ok, planned, session  # noqa: F401 (hub is a fixture)
from test_mcp import env  # noqa: F401 (a fixture)

from lifttracker_backend.mcp_server import what_was_done
from lifttracker_backend.order import sets_in_order


def item(key: str, warm: list[int | None], work: int = 1, group: int | None = None, rest: int | None = 180) -> dict:
    sets = [{"set_type": "warmup", "rest_s": r} for r in warm] + [{"set_type": "normal"}] * work
    return {"key": key, "exercise_id": key, "rest_s": rest, "superset_group": group, "sets": sets}


def rests(*items: dict, default: int | None = None) -> list[tuple[str, int, int]]:
    rows = sets_in_order({"exercises": list(items)}, {}, default)
    return [(r["key"], r["set"], r["rest_after_s"]) for r in rows]


def test_only_the_last_warm_up_is_rested_like_a_working_set():
    assert [r for *_, r in rests(item("a", [None, None, None]))] == [60, 60, 180, 180]
    assert [r for *_, r in rests(item("a", [None, 90]))] == [60, 90, 180]


def test_in_a_superset_the_warm_ups_come_first_and_the_last_gets_the_longest_rest():
    both = rests(item("a", [None, None], group=1, rest=75), item("b", [None], group=1))
    assert both == [("a", 1, 60), ("a", 2, 60), ("b", 1, 180), ("a", 3, 75), ("b", 2, 180)]
    assert rests(item("a", [None], group=1, rest=0), item("b", [], group=1))[0] == ("a", 1, 180)


def test_a_round_that_ends_early_has_the_rest_of_the_round():
    rows = rests(item("a", [], work=2, group=1, rest=0), item("b", [], work=1, group=1))
    assert rows == [("a", 1, 0), ("b", 1, 180), ("a", 2, 180)]


def test_a_rest_not_written_is_the_one_of_the_person_or_none_inside_a_round():
    assert rests(item("a", [], group=1, rest=None), item("b", [], group=1, rest=None), default=90) == [
        ("a", 1, 0),
        ("b", 1, 90),
    ]
    assert rests(item("a", [], rest=None)) == [("a", 1, 120)]
    # Groups that touch but differ are apart.
    assert [r for *_, r in rests(item("a", [], group=1), item("b", [], group=2, rest=60))] == [180, 60]


def test_get_routine_shows_the_order(hub):  # noqa: F811
    client, _, ai, _ = hub
    assert ok(client, ai, "get_routine", routine_id=RT)["order"][0] == {
        "key": "e1",
        "exercise": "Bench press",
        "set": 1,
        "set_type": "normal",
        "rest_after_s": 120,
    }


def test_a_workout_in_few_words():
    doc = session("2026-12-20", [8, 7])
    doc["exercises"][0]["sets"].append(planned() | {"completed": False, "reps": None})
    short = what_was_done(doc)["exercises"][0]
    assert short["sets"] == [{"set_type": "normal", "load_kg": 60, "load_mode": "total", "reps": r} for r in (8, 7)]
    assert short["sets_not_done"] == 1
