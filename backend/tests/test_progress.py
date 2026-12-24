# SPDX-License-Identifier: AGPL-3.0-or-later
from datetime import UTC, date, datetime, timedelta

from test_hub import BENCH, CURL, env  # noqa: F401
from test_mcp import ok
from test_stats import a_set, a_workout

from lifttracker_backend import progress, stats

TODAY = date(2026, 12, 24)
EXERCISES = {
    BENCH: {"primary_muscles": ["chest"], "tracking_type": "weight_reps"},
    CURL: {"primary_muscles": ["biceps"], "tracking_type": "reps_only"},
}


def on(days_ago: int, bench: list[dict], curl: list[dict] | None = None) -> dict:
    return a_workout(days_ago, (TODAY - timedelta(days=days_ago)).isoformat(), bench, curl)


def strength(workouts: list[dict], weeks: int) -> dict:
    return progress.strength(workouts, EXERCISES, TODAY, weeks, "Europe/Rome")


def test_periods_per_day():
    rows = stats.periods(
        [on(1, [a_set(1, 80, 5)]), on(1, [a_set(1, 50, 10)]), on(3, [a_set(1, 80, 5)])], EXERCISES, "day"
    )
    assert [(r["start"], r["workouts"], r["sets"], r["volume_kg"]) for r in rows] == [
        ("2026-12-21", 1, 1, 400),
        ("2026-12-23", 2, 2, 900),
    ]


def test_consistency_compares_four_weeks_and_counts_the_weeks_in_a_row():
    # Two days a week for three weeks, one week off, two weeks before it; this week has one day only.
    days = [1, 8, 10, 15, 17, 22, 24, 36, 38, 43, 45, 70]
    workouts = [on(d, [a_set(1, 100 - d, 5)]) for d in days]
    found = progress.consistency(workouts, [], EXERCISES, TODAY, "Europe/Rome")
    assert found["first_day"] == "2026-10-15"
    assert found["recent"]["training_days"] == 7 and found["recent"]["duration_s"] == 7 * 3600
    assert found["previous"]["training_days"] == 4
    # Every workout but the very first beats the load of the one before: one record each, not one per kind.
    assert found["recent"]["records"] == 7
    assert (found["streak_weeks"], found["longest_streak_weeks"]) == (3, 3)


def test_consistency_of_a_newcomer_has_nothing_to_compare():
    found = progress.consistency([on(20, [a_set(1, 60, 5)])], [], EXERCISES, TODAY, "Europe/Rome")
    assert found["previous"] is None and found["streak_weeks"] == 0
    empty = progress.consistency([], [], EXERCISES, TODAY, "Europe/Rome")
    assert empty["first_day"] is None and empty["recent"]["training_days"] == 0


def test_strength_compares_the_best_sets_of_two_windows():
    workouts = [
        on(120, [a_set(1, 200, 5)]),  # before the first window: not looked at
        on(100, [a_set(1, 80, 1)], [a_set(1, None, 6)]),
        on(90, [a_set(1, 75, 1), a_set(2, 120, 1, set_type="warmup")]),
        on(50, [a_set(1, 84, 1)]),
        on(5, [a_set(1, 88, 1)], [a_set(1, None, 9), a_set(2, 10, 5)]),
    ]
    found = strength(workouts, 12)
    bench, curl = found["exercises"]
    assert bench["measure"] == "e1rm" and bench["change_percent"] == 10
    assert bench["before"] == {"value": 80, "load_kg": 80, "reps": 1}
    # Done with the body: reps, listed last and left out of the average.
    assert curl["measure"] == "reps" and (curl["before"]["value"], curl["now"]["value"]) == (6, 9)
    assert found["change_percent"] == 10 and found["muscles"] == {"chest": 10}
    assert found["trend"][0] == {"date": "2026-10-01", "change_percent": 0}
    assert found["trend"][-1] == {"date": "2026-12-24", "change_percent": 10}
    assert {"date": "2026-11-05", "change_percent": 5} in found["trend"]
    assert len(found["trend"]) == 13


def test_strength_since_the_start_uses_the_first_weeks_of_each_exercise():
    workouts = [on(200, [a_set(1, 50, 1)]), on(190, [a_set(1, 60, 1)]), on(3, [a_set(1, 90, 1)])]
    found = strength(workouts, 0)
    assert found["exercises"][0]["before"]["value"] == 60 and found["change_percent"] == 50
    assert found["trend"][0]["change_percent"] == 0 and found["trend"][-1]["change_percent"] == 50


def test_sets_of_many_reps_are_compared_by_load():
    found = strength([on(90, [a_set(1, 30, 15)]), on(2, [a_set(1, 45, 14), a_set(2, 45, 16)])], 12)
    assert found["exercises"][0]["measure"] == "max_load" and found["change_percent"] == 50
    assert found["exercises"][0]["now"] == {"value": 45, "load_kg": 45, "reps": 16}


def test_the_same_load_for_more_reps_has_no_percentage():
    found = strength([on(90, [a_set(1, 10, 14)]), on(2, [a_set(1, 10, 15)])], 12)
    assert found["exercises"][0]["change_percent"] is None and found["change_percent"] is None
    assert strength([on(90, [a_set(1, 10, 15)]), on(2, [a_set(1, 10, 15)])], 12)["change_percent"] == 0


def test_nothing_to_compare():
    found = strength([on(2, [a_set(1, 45, 15)])], 12)
    assert found["change_percent"] is None and found["exercises"] == [] and found["trend"] == []


def test_progress_over_rest_and_mcp(env):  # noqa: F811
    client, h, _ = env
    today = datetime.now(UTC)
    for i, (days, load) in enumerate(((90, 80), (1, 100))):
        w = a_workout(i, (today - timedelta(days=days)).date().isoformat(), [a_set(1, load, 5)])
        assert client.put(f"/api/v1/workouts/{w['id']}", json=w, headers=h["alice"]).is_success
    found = client.get("/api/v1/stats/progress?weeks=12", headers=h["alice"]).json()
    assert found["strength"]["change_percent"] == 25 and found["consistency"]["recent"]["workouts"] == 1
    assert client.get("/api/v1/stats/progress", headers=h["bob"]).json()["strength"]["exercises"] == []
    assert client.get("/api/v1/stats/progress").status_code == 401
    assert client.get("/api/v1/stats/periods?group=day", headers=h["alice"]).json()["group"] == "day"
    assert ok(client, h["coach"], "get_stats", kind="progress")["strength"]["change_percent"] == 25
