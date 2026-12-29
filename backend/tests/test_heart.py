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
    return a_workout(2, "2026-12-02", sets) | {"ended_at": at(900), "heart_rate": series} | changes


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


def walk(bpm: float, day: int = 1, incline: float = 4.0, minutes: int = 30, readings=None) -> dict:
    times = list(range(0, minutes * 60, 5))
    n = len(times)
    columns = {"speed_mps": [1.6] * n, "incline_percent": [incline] * n, "hr_bpm": readings or [bpm] * n}
    return {
        "id": f"walk-{day}",
        "started_at": f"2026-12-{day:02}T18:00:00+01:00",
        "summary": {"avg_hr_bpm": bpm, "duration_s": minutes * 60},
        "samples": {"t_s": times, **columns},
    }


def test_a_steady_walk_counts_from_minute_ten_and_only_with_readings_to_trust():
    warming = [90.0] * 120 + [140.0] * 240
    assert heart.steady_walk(walk(0, readings=warming)) == {"speed_mps": 1.6, "incline_percent": 4, "avg_bpm": 140}
    assert heart.steady_walk(walk(140, minutes=15)) is None
    assert heart.steady_walk(walk(0, readings=[140.0] * 200 + [None] * 160)) is None
    # The pulse falls by 40 while belt and incline stay the same: the watch lost it.
    assert heart.steady_walk(walk(0, readings=[140.0] * 240 + [100.0] * 120)) is None
    hills = walk(140)
    hills["samples"]["incline_percent"] = [0.0, 6.0] * 180
    assert heart.steady_walk(hills) is None
    assert heart.steady_walk(session()) is None


def test_a_stop_in_the_middle_does_not_spoil_the_walk():
    one = walk(140)
    for i in range(240, 252):
        one["samples"]["speed_mps"][i] = 0.0
        one["samples"]["hr_bpm"][i] = 115.0
    assert heart.steady_walk(one)["avg_bpm"] == 140


def test_only_walks_alike_are_compared_and_only_with_enough_of_them():
    def rows(beats: list[float], incline: float = 4.0, after: bool = False) -> list[dict]:
        return [
            {"started_at": f"{i}", "steady": heart.steady_walk(walk(b, incline=incline)), "after_weights": after}
            for i, b in enumerate(beats)
        ]

    few = heart.same_walks(rows([145] * 7))
    assert few[0]["change_bpm"] is None and few[0]["changed"] is None and few[0]["sessions_needed"] == 8
    fitter = heart.same_walks([*rows([150] * 3, after=True), *rows([120] * 2, 0.0), *rows([145] * 4 + [139] * 4)])
    assert [(g["incline_percent"], len(g["sessions"]), g["change_bpm"]) for g in fitter] == [(4, 8, -6), (0, 2, None)]
    assert fitter[0]["changed"] is True
    assert heart.same_walks(rows([143] * 4 + [140] * 4))[0]["changed"] is False


def test_a_watch_that_lost_the_pulse_gives_no_recovery():
    def read(keep, source="watch"):
        w = lifted()
        kept = [(t, b) for t, b in zip(w["heart_rate"]["t_s"], w["heart_rate"]["bpm"], strict=True) if keep(t)]
        w["heart_rate"] |= {"source": source, "t_s": [t for t, _ in kept], "bpm": [b for _, b in kept]}
        return heart.workout_heart(w, heart.own_series(w))

    whole = read(lambda t: True)
    assert whole["coverage"] == 1 and whole["enough"] and whole["recovery_bpm"] == 40
    # Pauses of 30 s are how the sensor works, longer ones are lost.
    assert read(lambda t: t % 30 == 0)["coverage"] > 0.99
    # Lost: from 20 to 200 s and from 600 s to the end, 480 s of 900.
    lost = read(lambda t: t < 25 or 200 <= t <= 600)
    assert lost["coverage"] == 0.47 and not lost["enough"] and lost["recovery_bpm"] is None
    assert lost["avg_bpm"] and lost["max_bpm"] == 150
    sparse = read(lambda t: t % 60 == 0, "health")
    assert sparse["coverage"] is None and sparse["enough"]


def test_readings_taken_in_a_pause_do_not_count():
    w = lifted(pauses=[{"started_at": at(720), "ended_at": at(880)}])
    beats = w["heart_rate"]["bpm"]
    w["heart_rate"]["bpm"] = [190 if 720 < t < 880 else b for t, b in zip(range(0, 900, 5), beats, strict=True)]
    result = heart.workout_heart(w, heart.own_series(w))
    assert result["max_bpm"] == 150 and result["coverage"] == 1
    # The watch taken off during the pause has lost nothing.
    w["heart_rate"] |= {"t_s": [t for t in range(0, 900, 5) if not 720 < t < 880]}
    w["heart_rate"]["bpm"] = w["heart_rate"]["bpm"][: len(w["heart_rate"]["t_s"])]
    assert heart.workout_heart(w, heart.own_series(w))["coverage"] == 1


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
