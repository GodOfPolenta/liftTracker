# SPDX-License-Identifier: AGPL-3.0-or-later
from datetime import UTC, datetime, timedelta

from test_hub import env  # noqa: F401
from test_mcp import ok

from lifttracker_backend.activity import activity

NOW = datetime(2026, 12, 24, 12, tzinfo=UTC)


def phone(kind: str, start: str, minutes: float, metres: float | None = None) -> dict:
    begun = datetime.fromisoformat(start)
    ended = begun + timedelta(minutes=minutes)
    data = {"exercise_type": kind, "title": None, "distance_m": metres}
    return {
        "id": start.replace("+", "_"),
        "type": "exercise",
        "start_at": start,
        "end_at": ended.isoformat(),
        "source": "x",
        "data": data,
    }


def treadmill(start: str, minutes: int) -> dict:
    begun = datetime.fromisoformat(start)
    ended = (begun + timedelta(minutes=minutes)).isoformat()
    return {"id": start, "started_at": start, "ended_at": ended, "summary": {"duration_s": minutes * 60}}


def result(cardio: list[dict], records: list[dict]) -> dict:
    return activity([], cardio, records, {}, "Europe/Rome", NOW)


def test_minutes_add_recorded_sessions_and_brisk_walks_once():
    walks = [
        phone("walking", "2026-12-22T18:05:00+01:00", 28, 2600),  # the phone's copy of the treadmill
        phone("walking", "2026-12-22T09:00:00+01:00", 12, 1000),
        phone("walking", "2026-12-22T10:00:00+01:00", 15, 760),  # a stroll
        phone("walking", "2026-12-22T11:00:00+01:00", 8, 800),  # short
        phone("walking", "2026-12-22T12:00:00+01:00", 20),  # no distance
    ]
    week = result([treadmill("2026-12-22T18:00:00+01:00", 30)], walks)["weeks"]
    assert week == [{"start": "2026-12-21", "minutes": 42, "recorded_min": 30, "phone_min": 12, "partial": True}]


def test_weeks_without_cardio_are_listed():
    weeks = result([treadmill("2026-12-08T18:00:00+01:00", 30)], [])["weeks"]
    assert [(w["start"], w["minutes"]) for w in weeks] == [("2026-12-07", 30), ("2026-12-14", 0), ("2026-12-21", 0)]


def test_a_day_on_the_snow_is_a_training_day_but_not_cardio_minutes():
    found = result(
        [],
        [
            phone("snowboarding", "2026-12-20T10:00:00+01:00", 300, 25000),
            phone("biking", "2026-12-19T10:00:00+01:00", 40, 12000),
            phone("biking", "2026-12-18T10:00:00+01:00", 15, 4000),
            phone("walking", "2026-12-17T10:00:00+01:00", 60, 5500),
        ],
    )
    assert [(d["date"], d["type"], d["duration_min"]) for d in found["days"]] == [
        ("2026-12-19", "biking", 40),
        ("2026-12-20", "snowboarding", 300),
    ]
    assert found["weeks"][0]["minutes"] == 40 + 15 + 60


def test_activity_over_rest_and_mcp(env):  # noqa: F811
    client, h, _ = env
    body = {"records": [phone("snowboarding", "2026-12-20T10:00:00+01:00", 300, 25000)], "deleted_ids": []}
    assert client.post("/api/v1/health/records", json=body, headers=h["alice"]).status_code == 200
    seen = client.get("/api/v1/stats/activity?time_zone=Europe/Rome", headers=h["alice"]).json()
    assert seen["goal_min"] == 150 and seen["days"][0]["type"] == "snowboarding"
    assert ok(client, h["alice"], "get_stats", kind="activity", time_zone="Europe/Rome")["days"] == seen["days"]
    assert client.get("/api/v1/stats/activity", headers=h["bob"]).json()["days"] == []
