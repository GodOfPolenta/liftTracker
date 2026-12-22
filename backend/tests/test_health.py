# SPDX-License-Identifier: AGPL-3.0-or-later
from test_hub import env  # noqa: F401
from test_mcp import ok

URL = "/api/v1/health/records"


def mass(n: int, day: str, kg: float) -> dict:
    return {
        "id": f"m{n}",
        "type": "body_mass",
        "start_at": f"{day}T07:00:00+01:00",
        "source": "scale.app",
        "data": {"kg": kg},
    }


def pulse() -> dict:
    samples = [{"at": f"2026-12-20T18:0{i}:00+01:00", "bpm": 90 + 10 * i} for i in range(5)]
    return {
        "id": "hr:1",
        "type": "heart_rate",
        "start_at": "2026-12-20T18:00:00+01:00",
        "end_at": "2026-12-20T18:04:00+01:00",
        "source": "watch.app",
        "data": {"samples": samples},
    }


def test_health_records_are_stored_replaced_deleted_and_private(env):  # noqa: F811
    client, h, _ = env
    body = {"records": [mass(1, "2026-12-19", 80.4), mass(2, "2026-12-20", 80.1), pulse()]}
    assert client.post(URL, json=body).status_code == 401
    assert client.post(URL, json=body, headers=h["coach"]).status_code == 403
    assert client.post(URL, json=body, headers=h["viewer"]).status_code == 403
    assert client.post(URL, json=body, headers=h["alice"]).json() == {"stored": 3, "deleted": 0}
    again = {"records": [mass(2, "2026-12-20", 80.0)], "deleted_ids": ["m1", "nope"]}
    assert client.post(URL, json=again, headers=h["alice"]).json() == {"stored": 1, "deleted": 1}

    records = client.get(URL, headers=h["alice"]).json()["records"]
    assert [r["id"] for r in records] == ["hr:1", "m2"] and records[1]["data"]["kg"] == 80.0
    assert records[0]["data"] == {"count": 5, "min_bpm": 90, "avg_bpm": 110.0, "max_bpm": 130}
    full = client.get(URL + "?type=heart_rate&samples=true", headers=h["alice"]).json()["records"]
    assert len(full) == 1 and len(full[0]["data"]["samples"]) == 5
    ranged = client.get(
        URL, params={"from": "2026-12-20T00:00:00+01:00", "to": "2026-12-20T12:00:00+01:00"}, headers=h["alice"]
    )
    assert [r["id"] for r in ranged.json()["records"]] == ["m2"]
    paged = client.get(URL + "?limit=1", headers=h["alice"]).json()
    assert len(paged["records"]) == 1 and paged["next_before"].startswith("2026-12-20T17:00:00")
    assert client.get(URL + "?type=mood", headers=h["alice"]).status_code == 400
    assert client.get(URL, headers=h["bob"]).json()["records"] == []

    status = client.get("/api/v1/health/status", headers=h["alice"]).json()["types"]
    assert status["body_mass"]["count"] == 1 and status["heart_rate"]["sources"] == ["watch.app"]
    assert ok(client, h["coach"], "get_health_overview")["types"]["heart_rate"]["count"] == 1
    listed = ok(client, h["coach"], "list_health_records", types=["body_mass"], from_date="2026-12-01")
    assert [r["data"]["kg"] for r in listed["records"]] == [80.0]


def test_an_invalid_health_record_rejects_the_whole_request(env):  # noqa: F811
    client, h, _ = env
    bad = [
        mass(1, "2026-12-19", 80) | {"type": "mood"},
        mass(1, "2026-12-19", 80) | {"id": "has space"},
        mass(1, "2026-12-19", 80) | {"data": {"kg": "heavy"}},
        mass(1, "2026-12-19", 80) | {"start_at": "2026-12-19T07:00:00"},
        pulse() | {"data": {"samples": [{"at": "2026-12-20T18:00:00+01:00", "bpm": 900}]}},
        {
            "id": "s",
            "type": "sleep",
            "start_at": "2026-12-20T23:00:00+01:00",
            "data": {"stages": [{"stage": "dreaming"}]},
        },
        {
            "id": "e",
            "type": "exercise",
            "start_at": "2026-12-20T10:00:00+01:00",
            "data": {"exercise_type": "Snow Boarding"},
        },
    ]
    for record in bad:
        r = client.post(URL, json={"records": [mass(9, "2026-12-18", 80), record]}, headers=h["alice"])
        assert r.status_code == 400 and r.json()["index"] == 1, record
    assert client.get(URL, headers=h["alice"]).json()["records"] == []
    good = [
        {
            "id": "s",
            "type": "sleep",
            "start_at": "2026-12-20T23:00:00+01:00",
            "end_at": "2026-12-21T07:00:00+01:00",
            "data": {
                "stages": [
                    {"stage": "deep", "start_at": "2026-12-20T23:30:00+01:00", "end_at": "2026-12-21T00:30:00+01:00"}
                ]
            },
        },
        {
            "id": "e",
            "type": "exercise",
            "start_at": "2026-12-20T10:00:00+01:00",
            "end_at": "2026-12-20T12:00:00+01:00",
            "data": {"exercise_type": "snowboarding", "title": None, "distance_m": 18250.0, "elevation_gain_m": None},
        },
    ]
    assert client.post(URL, json={"records": good}, headers=h["alice"]).json()["stored"] == 2
