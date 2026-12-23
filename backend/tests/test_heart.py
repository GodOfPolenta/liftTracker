# SPDX-License-Identifier: AGPL-3.0-or-later
from datetime import datetime, timedelta

from test_cardio import session
from test_hub import env  # noqa: F401
from test_mcp import ok
from test_stats import a_set, a_workout

from lifttracker_backend import heart

START = datetime.fromisoformat("2026-12-02T18:00:00+01:00")


def at(seconds: int) -> str:
    return (START + timedelta(seconds=seconds)).isoformat()


def bpm_at(t: int) -> float:
    """Sets end at 300, 500 and 700 s: 150 at the end of each, 110 a minute later."""
    since = min((t - end for end in (300, 500, 700) if t >= end), default=None)
    if since is not None and since < 40:
        return 150
    return 110 if since is not None and since < 100 else 100


def lifted(**changes) -> dict:
    sets = [a_set(i + 1, 80, 5, at(end)) for i, end in enumerate((300, 500, 700))]
    times = list(range(0, 900, 5))
    series = {"source": "watch", "started_at": at(0), "t_s": times, "bpm": [bpm_at(t) for t in times]}
    return a_workout(2, "2026-12-02", sets) | {"heart_rate": series} | changes


def test_each_set_has_its_peak_low_and_recovery():
    w = lifted()
    result = heart.workout_heart(w, heart.own_series(w))
    assert result["source"] == "watch" and result["max_bpm"] == 150 and result["min_bpm"] == 100
    assert [s["peak_bpm"] for s in result["sets"]] == [150, 150, 150]
    assert [s["recovery_bpm"] for s in result["sets"]] == [40, 40, 40] and result["recovery_bpm"] == 40
    assert [s["low_bpm"] for s in result["sets"]] == [100, 100, None]
    assert result["per_exercise"][0]["sets"] == 3 and result["per_exercise"][0]["peak_bpm"] == 150
    assert result["series"]["t_s"][:2] == [0, 5] and len(result["series"]["bpm"]) == 180


def test_a_long_set_counts_from_its_start_and_not_only_its_last_minute():
    # 600 s at a rising pulse: 100 to 159, one more every 10 s.
    times = list(range(0, 700, 5))
    series = {"source": "watch", "started_at": at(0), "t_s": times, "bpm": [100 + min(t, 599) // 10 for t in times]}
    walk = a_set(1, None, None, at(600)) | {"duration_s": 600}

    def mean(one: dict) -> float:
        w = a_workout(2, "2026-12-02", [one]) | {"heart_rate": series}
        return heart.workout_heart(w, heart.own_series(w))["per_exercise"][0]["avg_bpm"]

    assert 129 < mean(walk) < 132
    assert mean(walk | {"started_at": at(300)}) > 140
    assert mean(walk | {"duration_s": None}) > 155


def test_no_recovery_when_the_next_set_comes_soon_and_a_long_series_is_shortened():
    w = lifted()
    w["exercises"][0]["sets"][1]["ended_at"] = at(390)
    result = heart.workout_heart(w, heart.own_series(w))
    assert result["sets"][0]["recovery_bpm"] is None and result["recovery_bpm"] is None
    times = list(range(0, 7200, 5))
    w["heart_rate"] |= {"t_s": times, "bpm": [120] * len(times)}
    assert 200 < len(heart.workout_heart(w, heart.own_series(w))["series"]["t_s"]) <= 240


def test_efficiency_grows_when_the_same_work_costs_fewer_beats():
    times = list(range(0, 900, 5))

    def walk(bpm: float, incline: float = 6.0) -> dict:
        n = len(times)
        return {
            "samples": {"t_s": times, "speed_mps": [1.5] * n, "incline_percent": [incline] * n, "hr_bpm": [bpm] * n}
        }

    # v = 90 m/min, g = 0.06: 9 + 9.72 + 3.5 = 22.22 ml/kg/min.
    assert heart.efficiency(walk(130)) == round(1000 * 22.22 / 130, 1)
    assert heart.efficiency(walk(120)) > heart.efficiency(walk(130)) > heart.efficiency(walk(130, 0))
    assert heart.efficiency(session()) is None


def test_heart_rate_is_kept_checked_and_served(env):  # noqa: F811
    client, h, _ = env
    w = lifted()
    url = f"/api/v1/workouts/{w['id']}"
    for bad in ({"t_s": [0, 0], "bpm": [1, 1]}, {"t_s": [0], "bpm": []}, {"started_at": "x"}, {"bpm": ["a"] * 180}):
        r = client.put(url, json=w | {"heart_rate": w["heart_rate"] | bad}, headers=h["alice"])
        assert r.status_code == 400 and r.json()["error"] == "invalid_document"
    assert client.put(url, json=w, headers=h["alice"]).is_success
    older = {k: v for k, v in w.items() if k != "heart_rate"} | {"updated_at": "2026-12-02T20:00:00+01:00"}
    assert client.put(url, json=older, headers=h["alice"]).is_success
    assert client.get(url, headers=h["alice"]).json()["heart_rate"] == w["heart_rate"]

    stats = client.get(f"/api/v1/stats/workouts/{w['id']}", headers=h["alice"]).json()
    assert stats["heart"]["recovery_bpm"] == 40 and len(stats["heart"]["series"]["t_s"]) == 180
    assert client.put(f"/api/v1/cardio/{session()['id']}", json=session(), headers=h["alice"]).is_success
    trend = client.get("/api/v1/stats/heart", headers=h["alice"]).json()
    assert trend["workouts"][0]["recovery_bpm"] == 40 and trend["cardio"][0]["avg_bpm"] == 130
    assert client.get("/api/v1/stats/heart", headers=h["bob"]).json()["workouts"] == []

    read = ok(client, h["coach"], "get_workout", workout_id=w["id"])
    assert "heart_rate" not in read["workout"] and read["heart"]["max_bpm"] == 150 and "series" not in read["heart"]
    assert "series" not in ok(client, h["coach"], "get_stats", kind="workout", workout_id=w["id"])["heart"]
    assert len(ok(client, h["coach"], "get_stats", kind="heart")["workouts"]) == 1
    assert ok(client, h["coach"], "get_stats", kind="heart", from_date="2026-12-10")["workouts"] == []

    gone = older | {"heart_rate": None, "updated_at": "2026-12-02T21:00:00+01:00"}
    assert client.put(url, json=gone, headers=h["alice"]).is_success
    assert client.get(f"/api/v1/stats/workouts/{w['id']}", headers=h["alice"]).json()["heart"] is None


def test_the_health_store_fills_in_when_it_is_dense_enough(env):  # noqa: F811
    client, h, _ = env
    w = {k: v for k, v in lifted().items() if k != "heart_rate"}
    assert client.put(f"/api/v1/workouts/{w['id']}", json=w, headers=h["alice"]).is_success

    def upload(every: int) -> None:
        samples = [{"at": at(t), "bpm": 120} for t in range(-600, 3600, every)]
        record = {"id": "hr", "type": "heart_rate", "start_at": at(-600), "data": {"samples": samples}}
        resting = {
            "id": "r",
            "type": "resting_heart_rate",
            "start_at": "2026-12-02T07:00:00+01:00",
            "data": {"bpm": 55},
        }
        body = {"records": [record, resting]}
        assert client.post("/api/v1/health/records", json=body, headers=h["alice"]).is_success

    url = f"/api/v1/stats/workouts/{w['id']}"
    upload(600)
    assert client.get(url, headers=h["alice"]).json()["heart"] is None
    upload(60)
    found = client.get(url, headers=h["alice"]).json()["heart"]
    assert found["source"] == "health" and found["avg_bpm"] == 120 and found["series"]["t_s"][0] == 0
    trend = client.get("/api/v1/stats/heart", headers=h["alice"]).json()
    assert len(trend["workouts"]) == 1 and trend["resting"] == [{"date": "2026-12-02", "bpm": 55}]
