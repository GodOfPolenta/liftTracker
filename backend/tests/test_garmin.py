# SPDX-License-Identifier: AGPL-3.0-or-later
import json
import zlib
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from test_api import workout

from lifttracker_backend import garmin
from lifttracker_backend.app import create_app
from lifttracker_backend.config import Settings

#: The same example files as android/core and garmin/test.
EXAMPLES = Path(__file__).parents[2] / "android/core/src/test/resources/garmin"
W1 = "0198a000-0000-7000-8000-000000000001"
W2 = "0198a000-0000-7000-8000-000000000002"
NOTHING = {"connected": False, "messages": [], "routines": None, "prepared": []}


@pytest.fixture
def home(tmp_path: Path):
    client = TestClient(
        create_app(Settings(data_dir=tmp_path, max_recording_bytes=1024)), base_url="https://gym.example.net"
    )
    token = client.post("/api/v1/setup", json={"name": "Anna", "label": "PC"}).json()["token"]
    return client, {"Authorization": f"Bearer {token}"}


def connect(client: TestClient, code: str, address: str = "https://gym.example.net:8001/", **headers):
    form = {"address": address, "code": code}
    return client.post("/garmin/connect", data=form, headers=headers, follow_redirects=False)


def watch_of(home) -> str:
    client, me = home
    code = client.post("/api/v1/pairings", headers=me).json()["code"]
    made = connect(client, code)
    assert made.status_code == 303, made.text
    before, _, key = made.headers["location"].partition("&key=")
    assert before == "https://localhost/?address=gym.example.net:8001"
    return key


def ask(client: TestClient, key: str, **body):
    return client.post("/garmin/1", json={"v": 0, **body}, headers={"X-LiftTracker-Key": key})


def snapshot(workout_id: str | None = W1, acks: dict | None = None, heart: dict | None = None) -> dict:
    doc = json.loads((EXAMPLES / "snapshot.json").read_text("utf-8"))
    doc["workout"] = doc["workout"] | {"id": workout_id} if workout_id else None
    return doc | {"acks": acks or {}, "heart_acks": heart or {}}


def done(seq: int, of: str = W1, at: int = 1797955080) -> list:
    return [seq, "d", of, "b", at, 22500, 8, -1]


def test_the_example_files():
    page = (EXAMPLES / "snapshot.json").read_bytes()
    assert (
        garmin.answer(garmin.read_snapshot(page), "4f1c2a9be07d", 0) == (EXAMPLES / "answer.json").read_text().strip()
    )
    asked = garmin.read_request((EXAMPLES / "request.json").read_bytes())
    assert asked.events == [
        {"seq": 1, "workout": "w1", "set": "b", "type": "done", "at_ms": 1797955000000, "load": 12.5, "reps": 10}
    ]


def test_every_field_of_a_set_and_an_exercise():
    page = snapshot()
    page["workout"] = {
        "id": W1,
        "name": "Push \u2013 A",
        "rest_end_ms": 1797955200499,
        "loads": [[2, 4.5]],
        "exercises": [
            {
                "name": "Plank \u2014 long",
                "weighted": False,
                "count": False,
                "timed": True,
                "load_label": "kg",
                "reps_label": "reps",
                "loads": None,
                "group": "Superset 1/2",
            }
        ],
        "sets": [
            {
                "id": "s",
                "ex": 0,
                "label": "1/1",
                "type": "normal",
                "target": None,
                "load": None,
                "reps": None,
                "rest_s": 0,
                "done": True,
                "recording": True,
                "goal_s": 60,
                "started_ms": 1797955201500,
            }
        ],
    }
    body = json.loads(garmin.answer(page, "x", 0))
    assert body["w"] == {
        "i": W1,
        "n": "Push - A",
        "r": 1797955200,
        "l": [[2000, 4500]],
        "x": [["Plank - long", 6, "kg", "reps", -1, "Superset 1/2"]],
        "s": [["s", 0, "1/1", "normal", "", -1, -1, 0, 1, 2, 60, 1797955202]],
    }
    rest = json.dumps({k: v for k, v in body.items() if k != "v"}, separators=(",", ":"))
    assert body["v"] == zlib.crc32(rest.encode()) & 0x7FFFFFFF


def test_only_the_rows_of_cardio_are_longer():
    page = snapshot()
    names = {"load_label": "", "reps_label": ""}
    row = {"label": "1/1", "type": "normal", "target": None, "load": None, "reps": None, "rest_s": 0, "done": False}
    run = {"name": "Run", "count": False, "cardio": True, "distance_label": "mi", "distance_unit_m": 1609}
    page["workout"] = {
        "id": W1,
        "name": "Run",
        "loads": [],
        "exercises": [{**run, **names}, {"name": "Press", "weighted": True, **names}],
        "sets": [
            {"id": "a", "ex": 0, **row, "goal_s": 1800, "goal_m": 3000, "distance_m": 1234.5},
            {"id": "b", "ex": 0, **row},
            {"id": "c", "ex": 1, **row},
        ],
    }
    w = json.loads(garmin.answer(page, "x", 0))["w"]
    assert w["x"] == [["Run", 10, "", "", -1, "", "mi", 1609], ["Press", 1, "", "", -1, ""]]
    assert w["s"] == [
        ["a", 0, "1/1", "normal", "", -1, -1, 0, 0, 0, 1800, -1, 3000, 1235],
        ["b", 0, "1/1", "normal", "", -1, -1, 0, 0, 0, -1, -1, -1, -1],
        ["c", 1, "1/1", "normal", "", -1, -1, 0, 0, 0, -1, -1],
    ]


def test_a_code_connects_a_watch_once(home):
    client, me = home
    key = watch_of(home)
    assert ask(client, key).json() == {"v": ask(client, key).json()["v"], "q": 0, "t": 0, "a": 0, "h": 0}
    listed = client.get("/api/v1/devices", headers=me).json()["devices"]
    mine = next(d for d in listed if d["actor"] == "watch")
    assert (mine["label"], mine["current"]) == ("Garmin", False)
    # Ended from the devices.
    client.delete(f"/api/v1/devices/{mine['id']}", headers=me)
    assert ask(client, key).status_code == 403


def test_a_wrong_code_or_address(home):
    client, me = home
    code = client.post("/api/v1/pairings", headers=me).json()["code"]
    for address in (
        "http://gym.example.net",
        "https://",
        "https://a b",
        "https://x?y=1",
        "https://x#y",
        "https://a%20b",
    ):
        assert connect(client, code, address).status_code == 400
    wrong = connect(client, "AAAA-AAAA", **{"Accept-Language": "it-IT,it;q=0.9"})
    assert (wrong.status_code, "Codice sbagliato" in wrong.text and garmin.PAGE in wrong.text) == (404, True)
    assert "The code is wrong" in connect(client, "AAAA-AAAA").text
    assert connect(client, code).status_code == 303
    assert connect(client, code).status_code == 404
    for _ in range(10):
        last = connect(client, "AAAA-AAAA")
    assert last.status_code == 429


def test_the_key_of_a_watch_opens_nothing_else(home):
    client, me = home
    key = watch_of(home)
    for method, path in (
        ("GET", "/api/v1/me"),
        ("GET", f"/api/v1/watch-workout/{W1}"),
        ("POST", "/api/v1/pairings"),
        ("POST", "/mcp"),
    ):
        assert client.request(method, path, headers={"Authorization": f"Bearer {key}"}).status_code == 401
    # Nor is a device a watch.
    assert ask(client, me["Authorization"].partition(" ")[2]).status_code == 403
    assert client.post("/garmin/1", json={"v": 0}).status_code == 403


def test_from_the_watch_to_the_page_and_back(home):
    client, me = home
    path = f"/api/v1/watch-workout/{W1}"
    assert client.get(path, headers=me).json() == NOTHING
    key = watch_of(home)
    assert client.put(path, json=snapshot(), headers=me).json() == NOTHING | {"connected": True}

    first = ask(client, key).json()
    assert first["w"]["i"] == W1
    assert ask(client, key, v=first["v"]).json() == {"v": first["v"], "q": 0, "t": 0}

    sent = ask(client, key, v=first["v"], e=[done(3), done(4)], hw=W1, h=[1797955075, 120, 1797955080, 124]).json()
    # The page has not seen them: the workout is the same, but the watch need not send them again.
    assert sent == {"v": first["v"], "q": 4, "t": 1797955080}
    ask(client, key, e=[done(3), done(4), done(5)], hw=W1, h=[1797955080, 124])

    events, heart = client.get(path, headers=me).json()["messages"]
    watch = events["watch"]
    assert (events["schema"], [e["seq"] for e in events["events"]]) == ("lifttracker.watch-events/1", [3, 4, 5])
    assert heart == {
        "schema": "lifttracker.watch-heart/1",
        "watch": watch,
        "workout": W1,
        "samples": [[1797955075, 120], [1797955080, 124]],
    }
    # Taken by the page up to 4.
    left = client.put(path, json=snapshot(acks={watch: 4}, heart={watch: 1797955080}), headers=me).json()["messages"]
    assert [e["seq"] for e in left[0]["events"]] == [5]
    assert len(left) == 1
    after = ask(client, key, v=first["v"]).json()
    assert (after["a"], after["h"], after["q"], after["t"]) == (4, 1797955080, 5, 1797955080)
    assert key not in json.dumps([events, heart])


def test_a_workout_that_ends(home):
    client, me = home
    key = watch_of(home)
    client.put(f"/api/v1/watch-workout/{W1}", json=snapshot(), headers=me)
    ask(client, key, e=[done(1)])
    # Another device started one of its own: it does not get, or lose, the sets of the first.
    assert client.put(f"/api/v1/watch-workout/{W2}", json=snapshot(W2), headers=me).json()["messages"] == []
    assert ask(client, key).json()["w"]["i"] == W2
    # The first one ends, without taking the second away.
    ended = client.put(f"/api/v1/watch-workout/{W1}", json=snapshot(None), headers=me).json()
    assert len(ended["messages"]) == 1
    assert ask(client, key).json()["w"]["i"] == W2
    client.put(f"/api/v1/watch-workout/{W2}", json=snapshot(None), headers=me)
    assert "w" not in ask(client, key).json()


def test_a_finished_or_old_workout_is_not_shown(home, monkeypatch):
    client, me = home
    key = watch_of(home)
    client.put(f"/api/v1/watch-workout/{W1}", json=snapshot(), headers=me)
    monkeypatch.setattr(garmin, "SNAPSHOT_KEPT", -garmin.SNAPSHOT_KEPT)
    assert "w" not in ask(client, key).json()
    monkeypatch.undo()
    assert "w" in ask(client, key).json()
    doc = workout() | {"id": W1}
    assert client.put(f"/api/v1/workouts/{W1}", json=doc, headers=me).status_code == 200
    assert "w" not in ask(client, key).json()


def test_people_do_not_see_each_other(home):
    client, me = home
    key = watch_of(home)
    code = client.post("/api/v1/people", json={"name": "Bea"}, headers=me).json()["code"]
    token = client.post("/api/v1/pairings/claim", json={"code": code, "label": "PC"}).json()["token"]
    other = {"Authorization": f"Bearer {token}"}
    client.put(f"/api/v1/watch-workout/{W1}", json=snapshot(), headers=other)
    assert "w" not in ask(client, key, e=[done(1)]).json()
    assert client.get(f"/api/v1/watch-workout/{W1}", headers=other).json() == NOTHING


def test_what_is_malformed(home):
    client, me = home
    key = watch_of(home)
    event = done(1)
    for body in (
        b"",
        b"[]",
        b"{}",
        b'{"v":1.5}',
        b'{"v":-1}',
        b'{"v":true}',
        b"[" * 60_000,
        b"\xff\xfe",
        *(
            json.dumps({"v": 0} | bad).encode()
            for bad in (
                {"e": {}},
                {"e": [event[:7]]},
                {"e": [[1, "x", *event[2:]]]},
                {"e": [[1, ["d"], *event[2:]]]},
                {"e": [[0, *event[1:]]]},
                {"e": [[*event[:5], 22.5, 8, -1]]},
                {"e": [[*event[:5], -2, 8, -1]]},
                {"e": [event, event]},
                {"e": [done(n) for n in range(1, 22)]},
                {"h": [10, 120]},
                {"hw": W1, "h": [10]},
                {"hw": W1, "h": [10, 120, 10, 121]},
                {"hw": W1, "h": [10, 0]},
                {"hw": W1, "h": [n for t in range(1, 62) for n in (t, 100)]},
                {"r": 5},
                {"r": "", "g": 0},
                {"r": "", "u": "x"},
                {"e": [[1, "b", W1, "p1", 1797955080, -1, -1, -1]]},
                {"e": [[1, "b", W1, "p1", 1797955080, -1, -1, -1, [""]]]},
            )
        ),
    ):
        got = client.post("/garmin/1", content=body, headers={"X-LiftTracker-Key": key})
        assert got.status_code == 400, body[:80]
    assert client.post("/garmin/1", content=b" " * 70_000, headers={"X-LiftTracker-Key": key}).status_code == 413
    path = f"/api/v1/watch-workout/{W1}"
    broken = snapshot()
    del broken["workout"]["sets"][0]["label"]
    for doc in ([], {}, snapshot(W2), broken, snapshot(acks={"x": "1"}), {"schema": "lifttracker.watch/1"}):
        assert client.put(path, json=doc, headers=me).status_code == 400, doc


def routines(made: int = 1797950000000) -> dict:
    message = json.loads((EXAMPLES / "routines.json").read_text("utf-8")) | {"made_ms": made}
    return {"list": message, "workouts": [r["workout"] for r in message["routines"]]}


def test_the_routines_as_the_watch_keeps_them():
    listed, texts = garmin.compact_routines(routines()["list"])
    expected = json.loads((EXAMPLES / "routines-watch.json").read_text("utf-8"))
    assert {"r": listed, "g": [[int(n), json.loads(t)] for n, t in texts.items()]} == expected


def test_routines_too_long_for_the_watch_are_left_out(monkeypatch):
    message = routines()["list"]
    _, texts = garmin.compact_routines(message)
    push, plank = (len(t.encode()) for t in texts.values())
    monkeypatch.setattr(garmin, "ROUTINE_BYTES", min(push, plank))
    listed, texts = garmin.compact_routines(message)
    assert [[r[0] for r in listed["i"]], len(texts)] == [["p1" if push < plank else "p2"], 1]
    assert all(row[0] == 0 for _, order in listed["d"] for row in order)
    monkeypatch.undo()
    monkeypatch.setattr(garmin, "ROUTINES_BYTES", push + plank - 1)
    assert [r[0] for r in garmin.compact_routines(message)[0]["i"]] == ["p1"]


def test_routines_reach_the_watch_piece_by_piece(home):
    client, me = home
    key = watch_of(home)
    path = "/api/v1/watch-routines"
    assert client.put(path, json=routines(), headers=me).status_code == 204
    assert client.get("/api/v1/watch-workout/none", headers=me).json()["routines"] == 1797950000000
    # A watch of before does not ask, and is not told.
    assert "r" not in ask(client, key).json()
    listed = ask(client, key, r="").json()["r"]
    number = listed["i"][1][1]
    got = ask(client, key, r=listed["m"], g=number).json()
    assert ("r" in got, got["g"][0], got["g"][1]["n"]) == (False, number, "Core - A")
    assert "g" not in ask(client, key, r=listed["m"], g=1).json()
    # An older list, of a page left open elsewhere, does not come back.
    client.put(path, json=routines(1797940000000), headers=me)
    assert "r" not in ask(client, key, r=listed["m"]).json()
    client.put(path, json=routines(1797960000000), headers=me)
    assert ask(client, key, r=listed["m"]).json()["r"]["m"] == "1797960000000"
    # During a workout nothing of this is sent.
    client.put(f"/api/v1/watch-workout/{W1}", json=snapshot(), headers=me)
    assert "r" not in ask(client, key, r="").json()
    for bad in ({}, [], {"list": {}, "workouts": []}, routines() | {"workouts": [{}]}):
        assert client.put(path, json=bad, headers=me).status_code == 400


def test_a_workout_begun_on_the_watch(home):
    client, me = home
    key = watch_of(home)
    client.put("/api/v1/watch-routines", json=routines(), headers=me)
    begin = [1, "b", W1, "p2", 1797955000, -1, -1, -1, ["n1:right", "n1:left"]]
    held = [2, "d", W1, "n1:right", 1797955080, -1, -1, 45]
    end = [3, "e", W1, "", 1797955300, -1, -1, -1]
    assert ask(client, key, e=[begin, held, end], hw=W1, h=[1797955075, 120]).json()["q"] == 3
    # A page on a computer is not given it.
    none = "/api/v1/watch-workout/none"
    assert client.get(none, headers=me).json()["messages"] == []
    got = client.get(none + "?begun=true", headers=me).json()
    events, heart = got["messages"]
    assert events["events"][0] == {
        "seq": 1,
        "workout": W1,
        "from": "p2",
        "type": "begin",
        "at_ms": 1797955000000,
        "sets": ["n1:right", "n1:left"],
    }
    assert events["events"][2] == {"seq": 3, "workout": W1, "type": "end", "at_ms": 1797955300000}
    assert (heart["workout"], [w["id"] for w in got["prepared"]]) == (W1, ["p2"])
    # Taken, but for the heart rate; what comes later for it still arrives.
    watch = events["watch"]
    left = client.put(none + "?begun=true", json=snapshot(None, {watch: 3}), headers=me).json()
    assert [m["schema"] for m in left["messages"]] == ["lifttracker.watch-heart/1"]
    assert ask(client, key).json()["a"] == 3
    done = client.put(none + "?begun=true", json=snapshot(None, {watch: 3}, {watch: 1797955075}), headers=me).json()
    assert (done["messages"], done["prepared"]) == ([], [])
    ask(client, key, hw=W1, h=[1797955090, 118])
    assert len(client.get(none + "?begun=true", headers=me).json()["messages"]) == 1


def test_the_list_a_watch_uses_is_kept(home):
    client, me = home
    key = watch_of(home)
    first = 1797950000000
    for n in range(garmin.LISTS_KEPT + 5):
        doc = routines(first + n)
        for w in doc["workouts"]:
            w["id"] = f"{w['id']}-{n}"
        client.put("/api/v1/watch-routines", json=doc, headers=me)
        if n == 0:
            ask(client, key, r=str(first), u=str(first))
    ask(client, key, e=[[1, "b", W1, "p1-0", 1797955000, -1, -1, -1, ["a", "b"]]], r="", u=str(first))
    ask(client, key, e=[[2, "b", W2, "p1-1", 1797955000, -1, -1, -1, ["a", "b"]]], r="", u=str(first))
    got = client.get("/api/v1/watch-workout/none?begun=true", headers=me).json()
    assert [w["id"] for w in got["prepared"]] == ["p1-0"]


def test_a_page_without_a_workout_leaves_the_one_of_another(home):
    client, me = home
    key = watch_of(home)
    client.put(f"/api/v1/watch-workout/{W1}", json=snapshot(acks={"x": 5}), headers=me)
    client.put("/api/v1/watch-workout/none", json=snapshot(None, {"x": 7, "y": 1}), headers=me)
    assert ask(client, key).json()["w"]["i"] == W1
    client.put(f"/api/v1/watch-workout/{W1}", json=snapshot(acks={"x": 6}), headers=me)
    with client.app.state.db.connect() as c:
        kept = json.loads(c.execute("SELECT snapshot FROM garmin_snapshots").fetchone()[0])
    assert kept["acks"] == {"x": 7, "y": 1}


def test_the_messages_go_with_the_person(home):
    client, me = home
    code = client.post("/api/v1/people", json={"name": "Bea"}, headers=me).json()
    connect(client, code["code"])
    key = connect(client, client.post(f"/api/v1/people/{code['id']}/pairings", headers=me).json()["code"])
    key = key.headers["location"].partition("&key=")[2]
    ask(client, key, e=[done(1)])
    gone = client.request("DELETE", f"/api/v1/people/{code['id']}", json={"name": "Bea"}, headers=me)
    assert gone.status_code == 200, gone.text
    with client.app.state.db.connect() as c:
        assert (
            c.execute(
                "SELECT (SELECT COUNT(*) FROM garmin_messages) + (SELECT COUNT(*) FROM garmin_watches)"
            ).fetchone()[0]
            == 0
        )
