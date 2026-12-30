# SPDX-License-Identifier: AGPL-3.0-or-later
"""Copies to another server (docs/api.md, "Copy to another server"), between two real servers."""

import socket
import threading
import time
from pathlib import Path

import pytest
import uvicorn
from fastapi.testclient import TestClient
from test_api import workout

from lifttracker_backend.app import create_app
from lifttracker_backend.config import Settings, load_settings
from lifttracker_backend.copying import PATHS, _last, outgoing
from lifttracker_backend.db import Database

NOW = "2026-12-20T10:00:00Z"
LATER = "2026-12-20T11:00:00Z"


def new_id(n: int) -> str:
    return f"0192f3a4-0000-7000-8000-{n:012d}"


class Side:
    def __init__(self, folder: Path, name: str, copy_url: str | None = None) -> None:
        self.settings = Settings(data_dir=folder, max_recording_bytes=1024, copy_url=copy_url)
        self.app = create_app(self.settings)
        self.client = TestClient(self.app)
        self.db = Database(self.settings.db_path)
        self.user_id = self.db.create_user(name)
        self.token = self.db.create_token(self.user_id, "test")

    def ask(self, method: str, path: str, json=None, token: str | None = None):
        headers = {"Authorization": f"Bearer {token or self.token}"}
        return self.client.request(method, f"/api/v1{path}", json=json, headers=headers)

    def ok(self, method: str, path: str, json=None):
        r = self.ask(method, path, json)
        assert r.is_success, r.text
        return r.json()

    def copy(self) -> dict:
        self.app.state.copier.copy_all()
        return self.ok("GET", "/me/copy")["connected"]


@pytest.fixture
def pair(tmp_path: Path):
    """Anna's profile at home and the one she has on the server of her friends, which really listens."""
    (tmp_path / "home").mkdir()
    (tmp_path / "away").mkdir()
    listening = socket.socket()
    listening.bind(("127.0.0.1", 0))
    url = f"http://127.0.0.1:{listening.getsockname()[1]}"
    # The other one would copy back, if it could.
    away = Side(tmp_path / "away", "anna b", copy_url=url)
    server = uvicorn.Server(uvicorn.Config(away.app, log_level="error", lifespan="off"))
    thread = threading.Thread(target=server.run, kwargs={"sockets": [listening]}, daemon=True)
    thread.start()
    while not server.started:
        time.sleep(0.01)
    yield Side(tmp_path / "home", "anna", copy_url=url), away
    server.should_exit = True
    thread.join(5)


def connect(home: Side, away: Side) -> dict:
    code = away.ok("POST", "/pairings")["code"]
    return home.ok("PUT", "/me/copy", {"code": code, "label": "Copies from home"})


def routine(n: int, name: str = "Legs", updated_at: str = NOW, **more) -> dict:
    return {"id": new_id(n), "name": name, "content": {"exercises": []}, "updated_at": updated_at, **more}


def test_only_what_friends_see_is_copied(pair):
    home, away = pair
    done = {**workout(), "feedback": {"pain": 3, "pain_where": "knee"}, "notes": "good"}
    home.ok("PUT", f"/workouts/{done['id']}", done)
    home.ok("PUT", f"/routines/{new_id(20)}", routine(20))
    home.ok("PUT", f"/folders/{new_id(21)}", {"id": new_id(21), "name": "A", "updated_at": NOW})
    home.ok("PUT", f"/exercises/{new_id(22)}", {"id": new_id(22), "name_en": "Odd lift", "updated_at": NOW})
    home.ok("PUT", f"/gyms/{new_id(23)}", {"id": new_id(23), "name": "Garage", "shared": True, "updated_at": NOW})
    home.ok("PUT", f"/measurements/{new_id(24)}", {"id": new_id(24), "weight_kg": 80, "updated_at": NOW})
    home.ok("PUT", "/me/profile", {"id": home.user_id, "sex": "female", "updated_at": NOW})

    assert connect(home, away)["connected"]["name"] == "anna b"
    state = home.copy()
    assert state["problem"] is None
    assert state["copied_at"]

    copied = away.ok("GET", f"/workouts/{done['id']}")
    assert copied["notes"] == "good"
    assert "feedback" not in copied
    assert copied["recordings"] == []
    assert [r["name"] for r in away.ok("GET", "/routines")["routines"]] == ["Legs"]
    assert [f["name"] for f in away.ok("GET", "/folders")["folders"]] == ["A"]
    gym = away.ok("GET", f"/gyms/{new_id(23)}")
    assert (gym["name"], gym["shared"], gym["owner_user_id"]) == ("Garage", False, away.user_id)
    assert away.ok("GET", "/measurements")["measurements"] == []
    assert "sex" not in away.ok("GET", "/me")["profile"]
    with away.db.connect() as c:
        kinds = {r["kind"] for r in c.execute("SELECT DISTINCT kind FROM docs")}
    # The profile is the one every new person starts with.
    assert kinds - {"profile"} == {"routine", "folder", "exercise", "gym"}


def test_health_data_has_no_way_out():
    assert set(PATHS) == {"workout", "routine", "folder", "exercise", "gym", "cardio"}


def test_changes_and_deletions_follow(pair):
    home, away = pair
    old = routine(30, "Gone before", deleted_at=NOW)
    home.ok("PUT", f"/routines/{old['id']}", old)
    home.ok("PUT", f"/routines/{new_id(31)}", routine(31))
    going = {**workout(), "ended_at": None}
    home.ok("PUT", f"/workouts/{going['id']}", going)
    connect(home, away)
    home.copy()
    assert away.ask("GET", f"/routines/{old['id']}").status_code == 404
    assert away.ask("GET", f"/workouts/{going['id']}").status_code == 404  # not while it goes on

    ended = workout(updated_at="2026-12-02T10:00:00Z")
    home.ok("PUT", f"/workouts/{ended['id']}", ended)
    home.ok("PUT", f"/routines/{new_id(31)}", routine(31, "Legs 2", LATER))
    home.copy()
    assert away.ok("GET", f"/workouts/{ended['id']}")["exercises"]
    assert away.ok("GET", f"/routines/{new_id(31)}")["name"] == "Legs 2"

    gone = "2026-12-03T10:00:00Z"
    home.ok("PUT", f"/workouts/{ended['id']}", {**ended, "updated_at": gone, "deleted_at": gone})
    home.copy()
    left = away.ok("GET", f"/workouts/{ended['id']}")
    assert (left["name"], left["exercises"], left["deleted_at"]) == ("", [], gone)


def test_a_change_made_there_stays_and_does_not_stop_the_rest(pair):
    home, away = pair
    connect(home, away)
    home.ok("PUT", f"/routines/{new_id(40)}", routine(40))
    home.copy()
    away.ok("PUT", f"/routines/{new_id(40)}", routine(40, "Changed there", "2026-12-21T10:00:00Z"))
    home.ok("PUT", f"/routines/{new_id(40)}", routine(40, "Changed here", LATER))
    home.ok("PUT", f"/routines/{new_id(41)}", routine(41, "Next"))
    assert home.copy()["problem"] is None
    assert {r["name"] for r in away.ok("GET", "/routines")["routines"]} == {"Changed there", "Next"}
    assert home.ok("GET", f"/routines/{new_id(40)}")["name"] == "Changed here"  # nothing comes back


def test_a_gym_shared_there_stays_shared(pair):
    home, away = pair
    gym = {"id": new_id(50), "name": "Garage", "updated_at": NOW}
    home.ok("PUT", f"/gyms/{gym['id']}", gym)
    connect(home, away)
    home.copy()
    away.ok("PUT", f"/gyms/{gym['id']}", {**gym, "shared": True})
    changed = {**gym, "name": "Garage 2", "others_can_edit": True, "updated_at": LATER}
    home.ok("PUT", f"/gyms/{gym['id']}", changed)
    home.copy()
    there = away.ok("GET", f"/gyms/{gym['id']}")
    assert (there["name"], there["shared"], len(there["group_ids"])) == ("Garage 2", True, 1)
    assert there["others_can_edit"] is False  # who may change it is decided there too


def test_two_servers_never_copy_to_each_other(pair):
    home, away = pair
    connect(home, away)
    # The profile over there starts to send copies too (here to itself, which is just as wrong).
    connect(away, away)
    home.ok("PUT", f"/routines/{new_id(60)}", routine(60))
    assert home.copy()["problem"] == "sends_copies"
    away.ok("PUT", f"/routines/{new_id(61)}", routine(61))
    assert away.copy()["problem"] == "sends_copies"


def test_disconnected_there_or_here(pair):
    home, away = pair
    connect(home, away)
    home.copy()
    away.db.revoke_tokens(away.user_id, "Copies from home")
    home.ok("PUT", f"/routines/{new_id(70)}", routine(70))
    assert home.copy()["problem"] == "disconnected"
    connect(home, away)
    assert home.copy()["problem"] is None
    assert len(away.ok("GET", "/routines")["routines"]) == 1

    assert home.ok("DELETE", "/me/copy")["connected"] is None
    home.ok("PUT", f"/routines/{new_id(71)}", routine(71))
    home.app.state.copier.copy_all()
    assert len(away.ok("GET", "/routines")["routines"]) == 1
    with home.db.connect() as c:
        assert c.execute("SELECT COUNT(*) AS n FROM copies").fetchone()["n"] == 0


def test_a_server_that_does_not_answer_is_tried_again(pair):
    home, away = pair
    connect(home, away)
    home.ok("PUT", f"/routines/{new_id(80)}", routine(80))
    copier = home.app.state.copier
    right, copier._url = copier._url, "http://127.0.0.1:1"
    assert home.copy()["problem"] == "unreachable"
    assert home.ask("PUT", "/me/copy", {"code": "AAAA-AAAA", "label": "x"}).status_code == 502
    copier._url = right
    assert home.copy()["problem"] is None
    assert len(away.ok("GET", "/routines")["routines"]) == 1


def test_a_page_that_is_not_the_server_loses_nothing(pair):
    home, away = pair
    connect(home, away)
    home.ok("PUT", f"/routines/{new_id(81)}", routine(81))
    copier = home.app.state.copier
    right, copier._url = copier._url, copier._url + "/elsewhere"  # its 404 is not one of the documents
    state = home.copy()
    assert state["problem"] == "unreachable"
    copier._url = right
    home.copy()
    assert len(away.ok("GET", "/routines")["routines"]) == 1


def test_who_may_turn_it_on(pair):
    home, _ = pair
    assert home.ask("PUT", "/me/copy", {"code": "AAAA-AAAA", "label": "x"}).json()["error"] == "wrong_code"
    assert home.ask("PUT", "/me/copy", {"label": "x"}).status_code == 400
    assistant = home.db.create_token(home.user_id, "ai", "read_write", "ai")
    for method in ("GET", "PUT", "DELETE"):
        assert home.ask(method, "/me/copy", {}, token=assistant).status_code == 403


def test_the_key_is_not_in_the_export_and_goes_with_the_person(pair, tmp_path):
    home, away = pair
    admin_first = home.db.create_user("dora")
    assert admin_first
    connect(home, away)
    with home.db.connect() as c:
        key = c.execute("SELECT token FROM copies").fetchone()["token"]
    from lifttracker_backend import personal

    with home.db.connect() as c:
        data = personal._data(c, home.user_id)
    assert data["copies"][0]["name"] == "anna b"
    assert key not in str(data)
    assert key not in home.ask("GET", "/me/copy").text
    personal.delete(home.db, home.settings, home.user_id)
    assert key.encode() not in home.settings.db_path.read_bytes()


def test_off_unless_the_server_says_where(tmp_path, monkeypatch):
    side = Side(tmp_path, "anna")
    assert side.ok("GET", "/me/copy") == {"server": None, "connected": None}
    assert side.ask("PUT", "/me/copy", {"code": "x", "label": "x"}).json()["error"] == "copy_off"
    monkeypatch.setenv("LIFTTRACKER_COPY_URL", "https://lift.example.org/")
    assert load_settings().copy_url == "https://lift.example.org"
    for wrong in ("http://lift.example.org", "ftp://x", "https://", "https://a:b@x.org", "https://x.org/?a=1"):
        monkeypatch.setenv("LIFTTRACKER_COPY_URL", wrong)
        with pytest.raises(ValueError, match="LIFTTRACKER_COPY_URL"):
            load_settings()


def test_what_a_friend_there_did_last_is_checked():
    good = {"name": "Legs", "started_at": NOW, "sets_per_muscle": {"quads": 3, "x": "y"}, "exercise": "no", "more": 1}
    shown = {"name": "Legs", "started_at": NOW, "kind": None, "sets_per_muscle": {"quads": 3}, "exercise": None}
    assert _last(good) == shown
    for wrong in (None, [], {**good, "name": 1}, {**good, "started_at": "soon"}):
        assert _last(wrong) is None


def test_what_goes_out():
    assert outgoing("workout", {"id": "1", "ended_at": None}) is None
    # Whole, notes and heart rate included: what friends see is chosen on the other server.
    entry = {"notes": "a", "session_notes": "b", "sets": [{"notes": "c"}]}
    doc = {"id": "1", "ended_at": NOW, "notes": "d", "heart_rate": {"bpm": [90]}, "exercises": [entry]}
    assert outgoing("workout", {**doc, "feedback": {"pain": 1}}) == {**doc, "recordings": []}
    assert outgoing("gym", {"id": "1", "shared": True, "group_ids": ["g"], "owner_user_id": "u"}) == {"id": "1"}
    assert outgoing("routine", {"id": "1", "revision": 3}) == {"id": "1"}


def friends_there(away: Side) -> str:
    """Bruno, a friend of Anna on the other server, with a workout and a routine. Returns his token."""
    group = away.db.people()[0]["group_ids"][0]
    bruno = away.db.create_user("bruno", group)
    token = away.db.create_token(bruno, "test")
    for t in (token, away.token):
        assert away.ask("PUT", f"/me/groups/{group}", {"friends": True}, token=t).is_success
    done = {**workout(wid=new_id(90)), "feedback": {"pain": 2}}
    assert away.ask("PUT", f"/workouts/{done['id']}", done, token=token).is_success
    assert away.ask("PUT", f"/routines/{new_id(91)}", routine(91, "Bruno's"), token=token).is_success
    return token


def look(home: Side, person: str, method: str, path: str, token: str | None = None, json=None):
    headers = {"Authorization": f"Bearer {token or home.token}", "X-Person": person}
    return home.client.request(method, f"/api/v1{path}", json=json, headers=headers)


def test_friends_there_are_seen_from_here(pair):
    home, away = pair
    bruno = friends_there(away)
    assert home.ok("GET", "/me/copy/friends") == {"friends": []}
    connect(home, away)
    (friend,) = home.ok("GET", "/me/copy/friends")["friends"]
    assert friend["name"] == "bruno"
    assert (friend["last"]["name"], friend["last"]["exercise"]["name"]) == ("Workout 2026-12-01", "Bench press")

    seen = look(home, friend["id"], "GET", f"/workouts/{new_id(90)}")
    assert seen.status_code == 200
    assert "feedback" not in seen.json()
    assert look(home, friend["id"], "GET", "/routines").json()["routines"][0]["name"] == "Bruno's"
    changes = look(home, friend["id"], "GET", "/changes?since=0&limit=1").json()
    assert (len(changes["changes"]), changes["more"]) == (1, True)
    assert look(home, friend["id"], "GET", "/me").json()["name"] == "bruno"

    # Only looking, only what a friend sees, only with a device of the person.
    assert look(home, friend["id"], "PUT", f"/routines/{new_id(92)}", json=routine(92)).status_code == 403
    for path in (
        "/measurements",
        "/health/records",
        "/devices",
        "/people",
        "/me/export",
        "/workouts/..",
        "/workouts/%2e%2e",
    ):
        assert look(home, friend["id"], "GET", path).status_code in (403, 404), path
    assistant = home.db.create_token(home.user_id, "ai", "read_write", "ai")
    assert look(home, friend["id"], "GET", "/routines", token=assistant).json()["error"] == "not_shared"
    assert look(home, friend["id"], "GET", "/routines", token="lt_wrong").status_code == 401
    stranger = home.db.create_token(home.db.create_user("dora"), "test")
    assert look(home, friend["id"], "GET", "/routines", token=stranger).json()["error"] == "not_shared"
    for wrong in ("away:x", f"away:{new_id(1)}", "away:../../x"):
        assert look(home, wrong, "GET", "/routines").json()["error"] == "not_shared"

    # Bruno stops, then the copies stop: in both cases there is nothing left to see.
    group = away.db.people()[0]["group_ids"][0]
    away.ask("PUT", f"/me/groups/{group}", {"friends": False}, token=bruno)
    assert look(home, friend["id"], "GET", "/routines").json()["error"] == "not_shared"
    assert home.ok("GET", "/me/copy/friends") == {"friends": []}
    away.ask("PUT", f"/me/groups/{group}", {"friends": True}, token=bruno)
    assert look(home, friend["id"], "GET", "/routines").status_code == 200
    home.ok("DELETE", "/me/copy")
    assert look(home, friend["id"], "GET", "/routines").json()["error"] == "not_shared"


def test_the_other_server_cannot_look_disconnected_or_silent_as_this_one(pair):
    home, away = pair
    friends_there(away)
    connect(home, away)
    (friend,) = home.ok("GET", "/me/copy/friends")["friends"]
    copier = home.app.state.copier
    right, copier._url, copier._idle = copier._url, "http://127.0.0.1:1", []
    assert look(home, friend["id"], "GET", "/routines").status_code == 502
    assert home.ask("GET", "/me/copy/friends").status_code == 502
    copier._url, copier._idle = right, []
    away.db.revoke_tokens(away.user_id, "Copies from home")
    refused = look(home, friend["id"], "GET", "/routines")
    assert (refused.status_code, refused.json()["error"]) == (403, "not_shared")


def test_feedback_of_the_other_server(pair):
    home, away = pair
    assert home.ok("GET", "/feedback") == {"feedback": [], "away": None}
    connect(home, away)
    friend = away.db.create_user("bruno")
    told = away.app.state.feedback.draft(friend, "idea", "A bigger timer")["id"]
    away.app.state.feedback.decide(friend, told, True)
    there = home.ok("GET", "/feedback")["away"]
    assert there["server"] == home.settings.copy_url
    assert [(f["id"], f["name"], f["text"]) for f in there["feedback"]] == [(f"away:{told}", "bruno", "A bigger timer")]
    assert home.ask("PUT", "/feedback/away:../people", {"done": True}).status_code in (404, 405)
    assert home.ask("PUT", f"/feedback/away:{new_id(1)}", {"done": True}).status_code == 404
    copier = home.app.state.copier
    right, copier._url = copier._url, "http://127.0.0.1:1"
    copier._idle.clear()
    assert home.ok("GET", "/feedback")["away"]["feedback"] is None
    assert home.ask("PUT", f"/feedback/away:{told}", {"done": True}).json()["error"] == "unreachable"
    copier._url = right
    copier._idle.clear()
    home.ok("PUT", f"/feedback/away:{told}", {"done": True})
    assert home.ok("GET", "/feedback")["away"]["feedback"] == []
    # Who is not administrator over there gets nothing of it.
    with away.db.connect() as c:
        c.execute("UPDATE users SET role = 'member' WHERE id = ?", (away.user_id,))
    assert home.ok("GET", "/feedback")["away"] is None
