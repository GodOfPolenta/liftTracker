# SPDX-License-Identifier: AGPL-3.0-or-later
from test_hub import BENCH, CURL, env  # noqa: F401
from test_mcp import ok

from lifttracker_backend import stats

ROUTINE = "0192f3a4-0000-7000-8000-0000000000b1"


def a_set(position: int, load: float | None, reps: int, ended: str | None = None, **more) -> dict:
    base = {"id": f"s{position}", "position": position, "completed": True, "set_type": "normal", "load_mode": "total"}
    return base | {"load_kg": load, "reps": reps, "ended_at": ended} | more


def a_workout(number: int, day: str, bench: list[dict], curl: list[dict] | None = None) -> dict:
    exercises = [{"id": f"e{number}b", "position": 1, "exercise": {"id": BENCH, "name": "Bench"}, "sets": bench}]
    if curl:
        exercises.append({"id": f"e{number}c", "position": 2, "exercise": {"id": CURL, "name": "Curl"}, "sets": curl})
    return {
        "schema": "lifttracker.workout/1",
        "id": f"0192f3a4-0000-7000-8000-00000000010{number}",
        "name": f"W{number}",
        "started_at": f"{day}T18:00:00+01:00",
        "ended_at": f"{day}T19:00:00+01:00",
        "time_zone": "Europe/Rome",
        "routine_id": ROUTINE,
        "updated_at": f"{day}T19:00:01+01:00",
        "exercises": exercises,
        "recordings": [],
    }


def history() -> list[dict]:
    first = a_workout(1, "2026-11-30", [a_set(1, 40, 8, set_type="warmup"), a_set(2, 80, 5), a_set(3, 80, 5)])
    second = a_workout(
        2,
        "2026-12-02",
        [
            a_set(1, 100, 5, set_type="warmup"),
            a_set(2, 82.5, 5, "2026-12-02T18:05:00+01:00", rest_planned_s=120),
            a_set(3, 80, 7, "2026-12-02T18:09:00+01:00", rest_planned_s=120),
            a_set(4, 60, 20, "2026-12-02T18:11:00+01:00"),
        ],
        [a_set(1, 12, 10, "2026-12-02T18:20:00+01:00", load_mode="per_hand"), a_set(2, 12, 9, completed=False)],
    )
    return [second, first]


def test_records_ignore_warmups_and_remember_when_they_fell():
    best, events = stats.records(history())
    bench = best[BENCH]["records"]
    assert bench["max_load"]["value"] == 82.5 and bench["max_load"]["reps"] == 5
    assert bench["e1rm"]["value"] == 98.67 and bench["e1rm"]["reps"] == 7
    assert bench["set_volume"]["value"] == 1200 and bench["session_volume"]["value"] == 82.5 * 5 + 560 + 1200
    assert bench["reps_at_load"] == {
        "60": {"value": 20, "workout_id": history()[0]["id"], "at": "2026-12-02T18:00:00+01:00"},
        "80": {"value": 7, "workout_id": history()[0]["id"], "at": "2026-12-02T18:00:00+01:00"},
        "82.5": {"value": 5, "workout_id": history()[0]["id"], "at": "2026-12-02T18:00:00+01:00"},
    }
    assert best[CURL]["records"]["set_volume"]["value"] == 240
    beaten = [(e["kind"], e["previous"], e["value"]) for e in events if e["exercise_id"] == BENCH and e["previous"]]
    assert ("max_load", 80.0, 82.5) in beaten and ("reps_at_load", 5, 7) in beaten
    assert all(e["value"] != 100 for e in events)


def test_the_same_set_again_is_not_a_record():
    # 25 kg x 10 is an e1RM of 33.333...
    same = [a_workout(i, day, [a_set(1, 25, 10)]) for i, day in ((1, "2026-11-30"), (2, "2026-12-02"))]
    assert [e for e in stats.records(same)[1] if e["previous"] is not None] == []


def test_exercise_sessions_and_periods():
    sessions = stats.exercise_sessions(history(), BENCH)
    assert [(s["sets"], s["max_load_kg"], s["e1rm_kg"]) for s in sessions] == [(2, 80.0, 93.3), (3, 82.5, 98.7)]
    catalog = {
        BENCH: {"primary_muscles": ["chest"], "secondary_muscles": ["triceps"]},
        CURL: {"primary_muscles": ["biceps"]},
    }
    weeks = stats.periods(history(), catalog, "week")
    assert [(w["start"], w["workouts"], w["sets"]) for w in weeks] == [("2026-11-30", 2, 6)]
    assert weeks[0]["sets_per_muscle"] == {"biceps": 1, "chest": 5, "triceps": 2.5}
    months = stats.periods(history(), catalog, "month")
    assert [(m["start"], m["workouts"]) for m in months] == [("2026-11-01", 1), ("2026-12-01", 1)]


def test_workout_stats_say_where_the_time_went():
    result = stats.workout_stats(history(), history()[0]["id"], {})
    assert (result["sets"], result["exercises"], result["duration_s"]) == (4, 2, 3600)
    assert result["previous_same_routine"]["name"] == "W1" and result["first_time"] == ["Curl"]
    assert {r["kind"] for r in result["records"]} == {
        "max_load",
        "e1rm",
        "set_volume",
        "session_volume",
        "reps_at_load",
    }
    timing = result["timing"]
    assert (timing["before_first_set_s"], timing["rest_total_s"], timing["rest_median_s"]) == (300, 360, 180)
    assert (timing["rest_over_planned_s"], timing["changeover_total_s"], timing["after_last_set_s"]) == (120, 540, 2400)
    assert timing["longest"][0]["kind"] == "changeover" and timing["longest"][0]["exercise"] == "Curl"
    assert stats.workout_stats(history(), "missing", {}) is None
    assert stats.timing(history()[1]) is None


def test_the_time_in_pause_is_not_training():
    # One within the rest before the third set, one after the last set that was never ended.
    held = [
        {"started_at": "2026-12-02T18:06:00+01:00", "ended_at": "2026-12-02T18:08:00+01:00"},
        {"started_at": "2026-12-02T18:50:00+01:00", "ended_at": None},
    ]
    w = history()[0] | {"pauses": held}
    result = stats.workout_stats([w], w["id"], {})
    assert (result["duration_s"], result["paused_s"]) == (3600 - 720, 720)
    assert (result["timing"]["rest_total_s"], result["timing"]["after_last_set_s"]) == (240, 1800)
    assert result["timing"]["rest_over_planned_s"] == 0
    assert stats.summary(history()[0], {})["paused_s"] == 0


def test_pauses_are_checked(env):  # noqa: F811
    client, h, _ = env
    w = history()[0]
    one = {"started_at": "2026-12-02T18:06:00+01:00", "ended_at": "2026-12-02T18:08:00+01:00"}
    running = {"started_at": "2026-12-02T18:30:00+01:00", "ended_at": None}
    turned = {"started_at": one["ended_at"], "ended_at": one["started_at"]}
    for bad in ("x", [1], [{}], [running, one], [one, one], [turned]):
        r = client.put(f"/api/v1/workouts/{w['id']}", json=w | {"pauses": bad}, headers=h["alice"])
        assert r.status_code == 400 and r.json()["error"] == "invalid_document", bad
    for good in ([], [one], [one, running]):
        assert client.put(f"/api/v1/workouts/{w['id']}", json=w | {"pauses": good}, headers=h["alice"]).is_success


def test_stats_over_rest_and_mcp_are_per_user(env):  # noqa: F811
    client, h, _ = env
    for w in history():
        assert client.put(f"/api/v1/workouts/{w['id']}", json=w, headers=h["alice"]).is_success
    wid = history()[0]["id"]
    assert client.get(f"/api/v1/stats/workouts/{wid}").status_code == 401
    assert client.get(f"/api/v1/stats/workouts/{wid}", headers=h["bob"]).status_code == 404
    assert client.get(f"/api/v1/stats/workouts/{wid}", headers=h["alice"]).json()["timing"]["sets_timed"] == 4
    exercise = client.get(f"/api/v1/stats/exercises/{BENCH}", headers=h["alice"]).json()
    assert len(exercise["sessions"]) == 2 and exercise["records"]["max_load"]["value"] == 82.5
    assert all(e["kind"] != "reps_at_load" for e in exercise["record_history"])
    assert client.get(f"/api/v1/stats/exercises/{BENCH}", headers=h["bob"]).json()["sessions"] == []
    weeks = client.get("/api/v1/stats/periods?time_zone=Europe/Rome", headers=h["alice"]).json()["periods"]
    assert weeks[0]["sets_per_muscle"]["chest"] == 5
    assert client.get("/api/v1/stats/periods?group=year", headers=h["alice"]).status_code == 422

    assert ok(client, h["coach"], "get_stats", kind="workout", workout_id=wid)["timing"]["changeover_total_s"] == 540
    assert len(ok(client, h["coach"], "get_stats", kind="exercise", exercise_id=BENCH)["sessions"]) == 2
    recent = ok(client, h["coach"], "get_stats", kind="records", from_date="2026-12-01")["records"]
    assert recent and all(r["at"].startswith("2026-12-02") for r in recent)
    assert ok(client, h["coach"], "get_stats", kind="periods", group="month")["periods"][1]["workouts"] == 1


def test_volume_of_a_set_logged_per_side():
    from lifttracker_backend.stats import set_volume

    one = {"completed": True, "set_type": "normal", "load_kg": 12, "reps": 8, "reps_left": 8, "reps_right": 8}
    assert set_volume({**one, "load_mode": "per_hand"}) == 12 * 16
    assert set_volume({**one, "load_mode": "total"}) == 12 * 16
    assert set_volume({**one, "load_mode": "per_hand", "reps_left": None, "reps_right": None}) == 12 * 2 * 8


def test_a_deleted_workout_leaves_the_statistics_and_the_assistant(env):  # noqa: F811
    client, h, _ = env
    first, second = history()
    for w in (first, second):
        assert client.put(f"/api/v1/workouts/{w['id']}", json=w, headers=h["alice"]).status_code == 200
    gone = first | {"updated_at": "2026-12-03T10:00:00Z", "deleted_at": "2026-12-03T10:00:00Z"}
    assert client.put(f"/api/v1/workouts/{gone['id']}", json=gone, headers=h["alice"]).status_code == 200
    seen = client.get(f"/api/v1/stats/exercises/{BENCH}", headers=h["alice"]).json()
    assert [s["workout_id"] for s in seen["sessions"]] == [second["id"]]
    listed = ok(client, h["coach"], "list_workouts")["workouts"]
    assert [w["id"] for w in listed] == [second["id"]]


WALK, PLAIN = "0192f3a4-0000-7000-8000-0000000000c1", "0192f3a4-0000-7000-8000-0000000000c2"
KNOWN = {
    BENCH: {"primary_muscles": ["chest"], "category": "strength", "tracking_type": "weight_reps"},
    WALK: {"primary_muscles": ["quadriceps"], "category": "cardio", "tracking_type": "distance"},
    PLAIN: {"primary_muscles": [], "category": "strength", "tracking_type": "distance"},  # as older imports made it
}


def a_walk(exercise: str, minutes: int | None, metres: int, **more) -> dict:
    done = a_set(1, None, None, duration_s=minutes and minutes * 60, distance_m=metres, **more)
    return {"id": f"walk-{exercise}", "position": 9, "exercise": {"id": exercise, "name": "Walk"}, "sets": [done]}


def test_cardio_is_counted_apart_from_the_weights():
    lifting = a_workout(1, "2026-11-30", [a_set(1, 80, 5)])
    mixed = a_workout(2, "2026-12-01", [a_set(1, 80, 5)])
    mixed["exercises"].append(a_walk(WALK, 20, 1500))
    walk = a_workout(3, "2026-12-02", [])
    walk["exercises"] = [a_walk(PLAIN, None, 2800)]
    assert stats.cardio_part(lifting, KNOWN) is None
    assert stats.cardio_part(mixed, KNOWN) == {"only": False, "duration_s": 1200, "distance_m": 1500}
    assert stats.cardio_part(walk, KNOWN) == {"only": True, "duration_s": 3600, "distance_m": 2800}
    [week] = stats.periods([lifting, mixed, walk], KNOWN)
    assert (week["workouts"], week["sets"], week["duration_s"]) == (2, 2, 3600 + 2400)
    assert (week["cardio_sessions"], week["cardio_duration_s"], week["cardio_distance_m"]) == (2, 4800, 4300)
    assert week["sets_per_muscle"] == {"chest": 2}
    assert stats.summary(mixed, KNOWN)["sets"] == 1


def test_a_recorded_session_held_by_a_workout_is_not_counted_twice():
    def session(number: int, start: str, end: str) -> dict:
        return {"id": f"c{number}", "started_at": start, "ended_at": end, "summary": {"duration_s": 1800}}

    mixed = a_workout(1, "2026-12-01", [a_set(1, 80, 5)])
    mixed["exercises"].append(a_walk(WALK, 30, 2000, cardio_session_id="c1"))
    walk = a_workout(2, "2026-12-02", [])
    walk["exercises"] = [a_walk(WALK, 30, 2000)]
    recorded = [
        session(1, "2026-12-01T18:20:00+01:00", "2026-12-01T18:50:00+01:00"),
        session(2, "2026-12-02T18:05:00+01:00", "2026-12-02T18:35:00+01:00"),
        session(3, "2026-12-03T18:05:00+01:00", "2026-12-03T18:35:00+01:00"),
    ]
    assert [c["id"] for c in stats.separate_sessions([mixed, walk], recorded, KNOWN)] == ["c3"]
    assert stats.periods([mixed, walk], KNOWN, cardio=recorded)[0]["cardio_sessions"] == 3
