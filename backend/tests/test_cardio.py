# SPDX-License-Identifier: AGPL-3.0-or-later
from test_hub import env  # noqa: F401
from test_mcp import call, ok
from test_stats import a_set, a_workout

SID = "0192f3a4-0000-7000-8000-0000000000c1"
URL = f"/api/v1/cardio/{SID}"


def session(updated_at: str = "2026-12-22T08:00:00Z", **changes) -> dict:
    times = list(range(0, 300, 5))
    return {
        "id": SID,
        "schema": "lifttracker.cardio/1",
        "kind": "treadmill",
        "name": "Treadmill",
        "started_at": "2026-12-22T07:00:00+01:00",
        "ended_at": "2026-12-22T07:05:00+01:00",
        "time_zone": "Europe/Rome",
        "hr_source": "machine",
        "summary": {"duration_s": 300, "distance_m": 750.0, "avg_hr_bpm": 130},
        "samples": {
            "t_s": times,
            "speed_mps": [2.5] * len(times),
            "incline_percent": [1.0] * 30 + [3.0] * 30,
            "distance_m": [t * 2.5 for t in times],
            "hr_bpm": [None] * 2 + [120 + t // 30 for t in times[2:]],
        },
        "updated_at": updated_at,
    } | changes


def test_cardio_sessions_are_stored_listed_without_samples_and_private(env):  # noqa: F811
    client, h, _ = env
    assert client.put(URL, json=session()).status_code == 401
    assert client.put(URL, json=session(), headers=h["viewer"]).status_code == 403
    assert client.put(URL, json=session(), headers=h["alice"]).is_success
    assert client.put(URL, json=session("2026-12-22T07:59:00Z"), headers=h["alice"]).status_code == 409
    listed = client.get("/api/v1/cardio", headers=h["alice"]).json()["sessions"]
    assert len(listed) == 1 and "samples" not in listed[0] and listed[0]["summary"]["distance_m"] == 750.0
    assert len(client.get(URL, headers=h["alice"]).json()["samples"]["t_s"]) == 60
    assert client.get(URL, headers=h["bob"]).status_code == 404
    assert client.get("/api/v1/cardio", headers=h["bob"]).json()["sessions"] == []
    assert client.get("/api/v1/cardio?to=2026-12-01T00:00:00Z", headers=h["alice"]).json()["sessions"] == []
    assert any(c["kind"] == "cardio" for c in client.get("/api/v1/changes", headers=h["alice"]).json()["changes"])

    assert ok(client, h["coach"], "list_cardio_sessions")["sessions"][0]["id"] == SID
    assert "samples" not in ok(client, h["coach"], "get_cardio_session", session_id=SID)
    minutes = ok(client, h["coach"], "get_cardio_session", session_id=SID, with_samples=True)["samples"]
    assert minutes["t_s"] == [0, 60, 120, 180, 240] and minutes["incline_percent"] == [1.0, 1.0, 2.0, 3.0, 3.0]
    assert minutes["distance_m"][0] == 137.5 and minutes["hr_bpm"][0] == 120.6
    missing = call(client, h["coach"], "get_cardio_session", session_id="0192f3a4-0000-7000-8000-0000000000c9")
    assert missing["isError"] and "not_found" in missing["content"][0]["text"]


def test_a_bike_keeps_cadence_power_and_resistance_and_is_compared_by_its_power(env):  # noqa: F811
    client, h, _ = env
    times = list(range(0, 1800, 5))
    steady = {"t_s": times, "speed_mps": [8.0] * 360, "hr_bpm": [130] * 360}
    effort = {"cadence_per_min": [80.0] * 360, "power_w": [150.0] * 360, "resistance": [8.0] * 360}
    summary = {"duration_s": 1800, "avg_speed_mps": 8.0, "avg_hr_bpm": 130, "avg_power_w": 150.0}
    bike = session(kind="bike", name="Bike", summary=summary, samples=steady | effort)
    assert client.put(URL, json=bike, headers=h["alice"]).is_success
    minutes = ok(client, h["coach"], "get_cardio_session", session_id=SID, with_samples=True)["samples"]
    assert minutes["power_w"][0] == 150.0 and minutes["cadence_per_min"][0] == 80.0 and minutes["resistance"][0] == 8.0
    heart = client.get("/api/v1/stats/heart", headers=h["alice"]).json()
    group = heart["cardio_fitness"]["groups"][0]
    assert heart["cardio"][0]["kind"] == "bike" and (group["activity"], group["power_w"]) == ("bike", 150)
    assert ok(client, h["coach"], "get_stats", kind="heart")["cardio_fitness"]["left_out"] == []


def test_a_malformed_cardio_session_is_refused(env):  # noqa: F811
    client, h, _ = env
    good = session()
    bad = [
        good | {"kind": "bike_on_mars"},
        good | {"schema": "other/1"},
        good | {"started_at": "yesterday"},
        good | {"samples": good["samples"] | {"speed_mps": [1.0]}},
        good | {"samples": good["samples"] | {"t_s": list(reversed(good["samples"]["t_s"]))}},
        good | {"samples": good["samples"] | {"watts": [1] * 60}},
        good | {"samples": good["samples"] | {"hr_bpm": ["high"] * 60}},
    ]
    for doc in bad:
        r = client.put(URL, json=doc, headers=h["alice"])
        assert r.status_code == 400 and r.json()["error"] == "invalid_document", doc.get("kind")
    gone = {"id": SID, "updated_at": "2026-12-22T09:00:00Z", "deleted_at": "2026-12-22T09:00:00Z"}
    assert client.put(URL, json=good, headers=h["alice"]).is_success
    assert client.put(URL, json=gone, headers=h["alice"]).is_success
    assert client.get("/api/v1/cardio", headers=h["alice"]).json()["sessions"] == []


def test_a_deleted_workout_takes_its_cardio_session_along(env):  # noqa: F811
    client, h, _ = env
    held = a_workout(1, "2026-12-22", [a_set(1, None, 0, cardio_session_id=SID.upper())])
    other = "0192f3a4-0000-7000-8000-0000000000c2"
    assert client.put(URL, json=session(), headers=h["alice"]).is_success
    assert client.put(f"/api/v1/cardio/{other}", json=session(id=other), headers=h["alice"]).is_success

    def put(workout: dict, second: int, deleted: bool) -> None:
        at = f"2026-12-23T10:00:0{second}Z"
        doc = workout | {"updated_at": at, "deleted_at": at if deleted else None}
        assert client.put(f"/api/v1/workouts/{doc['id']}", json=doc, headers=h["alice"]).is_success

    def listed() -> list[str]:
        ids = sorted(s["id"] for s in client.get("/api/v1/cardio", headers=h["alice"]).json()["sessions"])
        assert ids == sorted(s["id"] for s in ok(client, h["coach"], "list_cardio_sessions")["sessions"])
        return ids

    put(held, 1, deleted=False)
    assert listed() == [SID, other]
    put(held, 2, deleted=True)
    assert listed() == [other]
    [week] = ok(client, h["coach"], "get_stats", kind="periods")["periods"]
    assert week["cardio_sessions"] == 1
    copy = held | {"id": "0192f3a4-0000-7000-8000-000000000102"}
    put(copy, 3, deleted=False)
    assert listed() == [SID, other]
