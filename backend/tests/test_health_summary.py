# SPDX-License-Identifier: AGPL-3.0-or-later
"""Synthetic records only (docs/health-summary.md)."""

from datetime import UTC, date, datetime, timedelta

from test_api import workout
from test_cardio import session as treadmill
from test_hub import env  # noqa: F401
from test_mcp import ok

from lifttracker_backend.coach import leg_workouts
from lifttracker_backend.health_summary import USED_TYPES, body_mass_trend, heart_rate_in, summarize, trend

NOW = datetime(2026, 6, 30, 18, 0, tzinfo=UTC)
TODAY = NOW.date()


def record(kind: str, start: str, data: dict, end: str | None = None, source: str = "watch.app") -> dict:
    return {
        "id": f"{kind}:{source}:{start}",
        "type": kind,
        "start_at": f"{start}+02:00",
        "end_at": f"{end}+02:00" if end else None,
        "source": source,
        "data": data,
    }


def steps(start: str, end: str, count: int, source: str) -> dict:
    return record("steps", start, {"count": count}, end, source)


def pulse(start: str, bpms: list[int], every_s: int = 60, source: str = "watch.app") -> dict:
    t0 = datetime.fromisoformat(start)
    at = [(t0 + timedelta(seconds=i * every_s)).isoformat() for i in range(len(bpms))]
    samples = [{"at": f"{a}+02:00", "bpm": b} for a, b in zip(at, bpms, strict=True)]
    return record("heart_rate", start, {"samples": samples}, at[-1], source)


def session(start: str, end: str, kind: str = "workout") -> dict:
    return {"id": start, "kind": kind, "name": "S", "started_at": f"{start}+02:00", "ended_at": f"{end}+02:00"}


def summary(records: list, sessions: list | None = None, days: int = 3, status: dict | None = None) -> dict:
    return summarize(records, sessions or [], status or {}, NOW, days)


def test_steps_of_two_apps_are_not_added_and_missing_days_are_null():
    got = summary(
        [
            steps("2026-06-29T00:00:00", "2026-06-29T23:59:59", 9000, "watch.app"),
            steps("2026-06-29T10:00:00", "2026-06-29T10:10:00", 1000, "phone"),
            steps("2026-06-29T15:00:00", "2026-06-29T15:10:00", 1500, "phone"),
        ]
    )
    assert [(d["date"], d["steps"], d["partial"]) for d in got["days"]] == [
        ("2026-06-30", None, True),
        ("2026-06-29", 9000, False),
        ("2026-06-28", None, False),
    ]


def test_sleep_belongs_to_the_day_of_waking_and_overlaps_count_once():
    def stage(name: str, start: str, end: str) -> dict:
        return {"stage": name, "start_at": f"{start}+02:00", "end_at": f"{end}+02:00"}

    night = [
        stage("light", "2026-06-28T23:00:00", "2026-06-29T03:00:00"),
        stage("awake", "2026-06-29T03:00:00", "2026-06-29T03:30:00"),
        stage("deep", "2026-06-29T03:30:00", "2026-06-29T06:00:00"),
    ]
    got = summary(
        [
            record("sleep", "2026-06-28T23:00:00", {"stages": night}, "2026-06-29T06:00:00"),
            record("sleep", "2026-06-29T05:00:00", {"stages": []}, "2026-06-29T07:00:00"),
            record("sleep", "2026-06-29T00:00:00", {}, "2026-06-29T05:00:00", "other.app"),
        ]
    )
    sleep = got["days"][1]["sleep"]
    assert sleep["asleep_min"] == 450 and sleep["awake_min"] == 30 and sleep["deep_min"] == 150
    assert sleep["rem_min"] is None and sleep["started_at"].startswith("2026-06-28T23")
    assert got["days"][2]["sleep"] is None


def test_heart_rate_is_cut_to_the_workout_and_thin_data_gives_no_average():
    walk = session("2026-06-29T18:00:00", "2026-06-29T18:10:00", "cardio")
    lift = session("2026-06-30T10:00:00", "2026-06-30T11:00:00")
    records = [
        pulse("2026-06-29T17:58:00", [60, 60, *[120] * 10, 180, 180]),
        pulse("2026-06-29T18:00:00", [90], source="other.app"),
        pulse("2026-06-30T10:00:00", [100, 110]),
    ]
    got = summary(records, [walk, lift])
    assert got["workouts"][1]["heart_rate"] == {"coverage": 1.0, "avg_bpm": 120, "max_bpm": 120, "source": "watch.app"}
    assert got["workouts"][0]["heart_rate"] == {
        "coverage": 0.03,
        "avg_bpm": None,
        "max_bpm": None,
        "source": "watch.app",
    }
    assert summary([], [lift])["workouts"][0]["heart_rate"] is None


def test_one_wrong_reading_is_not_the_maximum():
    start = datetime(2026, 6, 30, 8, tzinfo=UTC)
    beats = [110] * 120
    beats[30] = 200
    got = heart_rate_in((start, start + timedelta(minutes=2)), [pulse("2026-06-30T10:00:00", beats, 1)])
    assert got["max_bpm"] == 112 and got["avg_bpm"] == 111


def test_a_device_activity_inside_a_workout_is_the_same_session():
    def walk(start: str, end: str, meters: float | None, source: str = "watch.app") -> dict:
        return record("exercise", start, {"exercise_type": "walking", "distance_m": meters}, end, source)

    got = summary(
        [
            walk("2026-06-29T18:02:00", "2026-06-29T18:30:00", 2200.0),
            record("exercise", "2026-06-29T18:00:00", {"exercise_type": "x"}, "2026-06-29T18:30:00", "logger"),
            walk("2026-06-29T12:00:00", "2026-06-29T12:20:00", None, "phone"),
            walk("2026-06-29T12:01:00", "2026-06-29T12:21:00", 1500.0),
            walk("2026-06-20T12:00:00", "2026-06-20T12:20:00", 900.0),
        ],
        [session("2026-06-29T18:00:00", "2026-06-29T18:30:00")],
    )
    assert got["workouts"][0]["distance_m"] == 2200.0
    assert [(a["started_at"][:16], a["distance_m"]) for a in got["activities"]] == [("2026-06-29T12:01", 1500.0)]
    assert got["days"][1]["workouts"] == 1 and got["days"][1]["workout_min"] == 30


def test_a_snow_day_has_its_own_numbers_and_is_not_hidden_by_a_workout_left_open():
    ride = {"exercise_type": "snowboarding", "distance_m": 21000.0, "max_speed_mps": 14.2}
    records = [
        record("exercise", "2026-06-29T10:00:00", ride, "2026-06-29T14:00:00"),
        pulse("2026-06-29T10:00:00", [115] * 240),
    ]
    got = summary(records, [session("2026-06-29T08:00:00", "2026-06-29T23:00:00")])
    (day,) = got["activities"]
    assert day["type"] == "snowboarding" and day["loads_legs"] and day["duration_min"] == 240
    assert day["max_speed_mps"] == 14.2 and day["heart_rate"]["avg_bpm"] == 115 and day["elevation_gain_m"] is None
    assert got["workouts"][0]["distance_m"] is None


def test_leg_workouts_around_a_snow_day():
    def lift(start: str, exercise: str, done: int = 3) -> dict:
        sets = [{"set_type": "working", "completed": True, "reps": 5, "position": i} for i in range(done)]
        started = {"id": start, "name": exercise, "started_at": f"{start}+02:00"}
        return started | {"exercises": [{"exercise": {"id": exercise}, "sets": sets}]}

    known = {"squat": {"primary_muscles": ["quadriceps"]}, "bench": {"primary_muscles": ["chest"]}}
    day = {"started_at": "2026-06-20T09:00:00+02:00", "ended_at": "2026-06-20T15:00:00+02:00"}
    lifts = [
        lift("2026-06-15T09:00:00", "squat"),
        lift("2026-06-19T09:00:00", "squat"),
        lift("2026-06-21T09:00:00", "bench"),
        lift("2026-06-21T15:00:00", "squat", 2),
    ]
    assert [(w["hours"], w["leg_sets"]) for w in leg_workouts(day, lifts, known)] == [(-24, 3), (24, 2)]


def test_trends_need_enough_days_and_compare_with_the_users_own_normal():
    def daily(recent: float, before: list[float]) -> dict[date, float]:
        week = {TODAY - timedelta(days=i): recent for i in range(7)}
        return week | {TODAY - timedelta(days=7 + i): v for i, v in enumerate(before)}

    normal = [400.0, 440.0] * 10
    assert trend(daily(420, normal), TODAY)["state"] == "usual"
    assert trend(daily(400, normal), TODAY) == {
        "last_7": 400.0,
        "last_7_days": 7,
        "baseline": 420.0,
        "baseline_days": 20,
        "state": "below",
    }
    assert trend(daily(450, normal), TODAY)["state"] == "above"
    assert trend(daily(450, normal[:10]), TODAY)["state"] == "unknown"
    assert trend({TODAY: 1.0}, TODAY)["last_7"] is None


def test_body_mass_slope_needs_two_weeks():
    def falling(days: list[int]) -> dict[date, float]:
        return {TODAY - timedelta(days=d): 80 + d * 0.1 for d in days}

    got = body_mass_trend(falling([0, 7, 14, 21]), TODAY)
    assert got["change_kg_per_week"] == -0.7 and got["latest_kg"] == 80 and got["days_with_reading"] == 4
    assert body_mass_trend(falling([0, 1, 2, 3]), TODAY)["change_kg_per_week"] is None
    assert body_mass_trend({}, TODAY) is None


def test_missing_and_stale_types_are_named():
    status = {"steps": {"last_at": "2026-06-30T10:00:00+00:00"}, "sleep": {"last_at": "2026-06-20T06:00:00+00:00"}}
    got = summary([], status=status)
    assert got["missing"] == ["body_mass", "heart_rate"]  # sleep, resting heart rate and HRV are optional
    assert got["stale"] == []
    status["steps"]["last_at"] = "2026-06-20T06:00:00+00:00"
    assert summary([], status=status)["stale"] == [{"type": "steps", "last_at": "2026-06-20T06:00:00+00:00"}]
    assert not any("energy" in t for t in USED_TYPES)


def test_the_summary_is_served_over_rest_and_mcp_and_is_private(env):  # noqa: F811
    client, h, _ = env
    now = datetime.now(UTC).replace(microsecond=0)
    start = now - timedelta(hours=1)
    doc = workout() | {"started_at": start.isoformat(), "ended_at": now.isoformat()}
    assert client.put(f"/api/v1/workouts/{doc['id']}", json=doc, headers=h["alice"]).status_code == 200
    beats = [{"at": (start + timedelta(minutes=i)).isoformat(), "bpm": 100} for i in range(60)]
    mass = {"id": "m", "type": "body_mass", "start_at": start.isoformat(), "data": {"kg": 80}}
    heart = {"id": "h", "type": "heart_rate", "start_at": start.isoformat(), "data": {"samples": beats}}
    posted = client.post("/api/v1/health/records", json={"records": [mass, heart]}, headers=h["alice"])
    assert posted.status_code == 200
    url = "/api/v1/health/summary"
    got = client.get(url + "?days=7", headers=h["alice"]).json()
    assert len(got["days"]) == 7 and got["body_mass"]["latest_kg"] == 80
    assert got["workouts"][0]["heart_rate"]["avg_bpm"] == 100
    assert ok(client, h["coach"], "get_health_summary", days=7) == got
    other = client.get(url, headers=h["bob"]).json()
    assert other["workouts"] == [] and other["body_mass"] is None and len(other["days"]) == 14
    mid = "0192f3a4-0000-7000-8000-0000000000e1"
    fat = {"id": mid, "kind": "body_fat_ratio", "value": 0.2, "measured_at": start.isoformat()}
    fat["updated_at"] = now.isoformat()
    assert client.put(f"/api/v1/measurements/{mid}", json=fat, headers=h["bob"]).status_code == 200
    typed = client.get(url, headers=h["bob"]).json()["days"]
    assert [d["body_fat_percent"] for d in typed if d["body_fat_percent"]] == [20]
    assert client.get(url).status_code == 401
    assert client.get(url + "?days=0", headers=h["alice"]).status_code == 422


def test_a_workout_on_hold_lasts_and_beats_without_its_pause():
    lift = session("2026-06-30T10:00:00", "2026-06-30T10:30:00")
    lift["pauses"] = [{"started_at": "2026-06-30T10:10:00+02:00", "ended_at": "2026-06-30T10:20:00+02:00"}]
    got = summary([pulse("2026-06-30T10:00:00", [*[120] * 10, *[180] * 10, *[120] * 10])], [lift])["workouts"][0]
    assert got["duration_min"] == 20
    assert (got["heart_rate"]["avg_bpm"], got["heart_rate"]["max_bpm"], got["heart_rate"]["coverage"]) == (
        120,
        120,
        1.0,
    )


def test_a_recording_held_by_a_workout_is_counted_once_and_still_hides_the_watch_copy(env):  # noqa: F811
    client, h, _ = env
    now = datetime.now(UTC).replace(microsecond=0)
    start = now - timedelta(hours=1)
    times = {"started_at": start.isoformat(), "ended_at": (start + timedelta(minutes=30)).isoformat()}
    recorded = treadmill() | times
    assert client.put(f"/api/v1/cardio/{recorded['id']}", json=recorded, headers=h["alice"]).is_success
    # The workout was opened when the walk was nearly over: only the recording matches the watch.
    held = workout() | {"started_at": (start + timedelta(minutes=25)).isoformat(), "ended_at": now.isoformat()}
    held["exercises"][0]["sets"][0]["cardio_session_id"] = recorded["id"]
    assert client.put(f"/api/v1/workouts/{held['id']}", json=held, headers=h["alice"]).is_success
    copy = {"id": "w", "type": "exercise", "start_at": times["started_at"], "end_at": times["ended_at"]}
    copy |= {"source": "watch.app", "data": {"exercise_type": "walking", "distance_m": 2500}}
    assert client.post("/api/v1/health/records", json={"records": [copy]}, headers=h["alice"]).is_success
    got = client.get("/api/v1/health/summary?days=2", headers=h["alice"]).json()
    assert [w["id"] for w in got["workouts"]] == [held["id"]]
    assert sum(d["workouts"] for d in got["days"]) == 1 and sum(d["workout_min"] for d in got["days"]) == 35
    assert got["activities"] == []
