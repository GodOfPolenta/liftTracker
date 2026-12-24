# SPDX-License-Identifier: AGPL-3.0-or-later
from datetime import UTC, date, datetime, timedelta

from test_hub import BENCH, CURL, env  # noqa: F401
from test_mcp import ok
from test_stats import a_set, a_workout

from lifttracker_backend import lifts

NOW = datetime(2026, 12, 24, 12, tzinfo=UTC)


def on(days_ago: int, *sets: tuple[float | None, int], **more) -> dict:
    day = (date(2026, 12, 24) - timedelta(days=days_ago)).isoformat()
    return a_workout(days_ago, day, [a_set(i + 1, load, reps, **more) for i, (load, reps) in enumerate(sets)])


def bench(*workouts: dict) -> dict:
    return lifts.lifts(list(workouts), {}, "Europe/Rome", NOW)["exercises"][0]


def test_held_is_the_third_heaviest_load_with_enough_reps():
    failed = [(90, 5), (90, 5), (90, 2), (82.5, 5), (82.5, 5)]
    assert lifts.held(failed, 5) == (82.5, 5) and lifts.held(failed, 8) is None
    assert lifts.held([(100, 5), (100, 6), (100, 7)], 3) == (100, 5)
    # Three heavy sets and a lighter one with more reps: a session of threes.
    assert lifts.line_of([(57.5, 3)] * 3 + [(45, 8)]) == (3, (57.5, 3))
    assert lifts.line_of([(80, 5)] * 2) is None


def test_heavy_and_light_days_are_two_lines():
    row = bench(on(100, *[(80, 5)] * 4), on(9, *[(87.5, 5)] * 4), on(5, *[(75, 8)] * 4), on(1, *[(85, 5)] * 4))
    fives, eights = row["lines"]
    assert (fives["reps_from"], eights["reps_from"]) == (5, 8)
    assert fives["best"] == {"date": "2026-12-15", "load_kg": 87.5, "reps": 5}
    assert fives["before"]["load_kg"] == 80 and fives["latest"]["load_kg"] == 85
    assert (fives["sessions"], fives["sessions_since_best"], fives["days_since_best"]) == (3, 1, 9)
    assert eights["before"] is None and [p["load_kg"] for p in eights["history"]] == [75]


def test_more_reps_with_the_same_load_is_better():
    line = bench(on(9, *[(20, 8)] * 3), on(5, *[(20, 10)] * 3))["lines"][0]
    assert line["best"]["reps"] == 10 and line["sessions_since_best"] == 0


def test_unchanged_needs_many_sessions_and_weeks_and_a_lift_still_in_use():
    same = [on(d, *[(90, 8)] * 3) for d in (57, 45, 33, 21, 9, 3)]
    assert bench(*same)["lines"][0]["unchanged"] is True
    assert bench(*same[:5])["lines"][0]["unchanged"] is False
    assert bench(*[on(d, *[(90, 8)] * 3) for d in (90, 80, 70, 60, 50, 40)])["lines"][0]["unchanged"] is False


def test_without_a_load_the_reps_count_and_warm_ups_and_drops_never_do():
    row = bench(on(5, (None, 8), (None, 10), (None, 10), (None, 9)))
    assert row["lines"] == [] and row["bodyweight"]["best"] == {"date": "2026-12-19", "load_kg": None, "reps": 9}
    assert lifts.lifts([on(5, *[(40, 8)] * 3, set_type="warmup")], {}, "UTC", NOW)["exercises"] == []
    assert lifts.lifts([on(5, *[(40, 8)] * 3, set_type="drop")], {}, "UTC", NOW)["exercises"] == []


def test_loads_per_hand_and_in_total_are_not_mixed():
    line = bench(on(9, *[(40, 10)] * 3), on(5, *[(22, 10)] * 3, load_mode="per_hand"))["lines"][0]
    assert line["best"]["load_kg"] == 22 and line["sessions"] == 1


def test_lifts_over_rest_and_mcp(env):  # noqa: F811
    client, h, _ = env
    w = on(2, *[(80, 5)] * 3)
    assert client.put(f"/api/v1/workouts/{w['id']}", json=w, headers=h["alice"]).status_code == 200
    row = client.get("/api/v1/stats/lifts?time_zone=Europe/Rome", headers=h["alice"]).json()["exercises"][0]
    assert row["exercise_id"] == BENCH and len(row["lines"][0]["history"]) == 1
    assert client.get("/api/v1/stats/lifts", headers=h["bob"]).json()["exercises"] == []
    brief = ok(client, h["alice"], "get_stats", kind="lifts")["exercises"][0]
    assert "history" not in brief["lines"][0]
    assert "history" in ok(client, h["alice"], "get_stats", kind="lifts", exercise_id=BENCH)["exercises"][0]["lines"][0]
    assert ok(client, h["alice"], "get_stats", kind="lifts", exercise_id=CURL)["exercises"] == []
