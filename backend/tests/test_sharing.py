# SPDX-License-Identifier: AGPL-3.0-or-later
"""Routines sent to a friend (docs/shared-routine.md)."""

from test_coaching import server  # noqa: F401 (a fixture)
from test_copying import connect, pair  # noqa: F401 (a fixture)

from lifttracker_backend import personal
from lifttracker_backend.sharing import MAX_FROM_ONE

EXERCISE = {"key": "e1", "exercise_id": "x", "sets": [{"set_type": "normal", "reps_min": 8, "reps_max": 10}]}


def scheda(name: str = "Legs", **more) -> dict:
    return {"name": name, "content": {"notes": "", "exercises": [EXERCISE]}, "exercises": [], **more}


def test_a_friend_gets_it_and_answers(server):  # noqa: F811
    server.befriend("friends", "bruno", "carla")
    to = f"/friends/{server.ids['carla']}/routines"
    server.ok("POST", to, "bruno", scheda(message="Friday?", secret="no"))
    got = server.ok("GET", "/me/received", "carla")["routines"]
    assert [r["from"] for r in got] == [{"id": server.ids["bruno"], "name": "bruno"}]
    assert got[0]["routine"] == scheda(message="Friday?")
    assert server.ok("GET", "/me/received", "bruno")["routines"] == []
    # Someone else cannot answer in her place.
    server.ok("DELETE", f"/me/received/{got[0]['id']}", "bruno")
    assert len(server.ok("GET", "/me/received", "carla")["routines"]) == 1
    server.ok("DELETE", f"/me/received/{got[0]['id']}", "carla")
    assert server.ok("GET", "/me/received", "carla")["routines"] == []


def test_only_between_friends_and_never_in_someone_elses_place(server):  # noqa: F811
    to = f"/friends/{server.ids['carla']}/routines"
    assert server.ask("POST", to, "bruno", scheda()).json()["error"] == "not_shared"
    server.befriend("friends", "bruno", "carla")
    assert server.ask("POST", to, "dario", scheda()).status_code == 403
    assert server.ask("POST", f"/friends/away:{server.ids['carla']}/routines", "bruno", scheda()).status_code == 403
    assert server.ask("GET", "/me/received", "bruno", athlete="carla").status_code == 403


def test_sent_again_takes_the_place_and_there_is_a_limit(server):  # noqa: F811
    server.befriend("friends", "bruno", "carla")
    to = f"/friends/{server.ids['carla']}/routines"
    for n in range(MAX_FROM_ONE):
        server.ok("POST", to, "bruno", scheda(f"R{n}"))
    server.ok("POST", to, "bruno", scheda("R1", message="again"))
    assert len(server.ok("GET", "/me/received", "carla")["routines"]) == MAX_FROM_ONE
    r = server.ask("POST", to, "bruno", scheda("one more"))
    assert (r.status_code, r.json()["error"]) == (409, "too_many")


def test_what_is_not_a_routine_is_refused(server):  # noqa: F811
    server.befriend("friends", "bruno", "carla")
    to = f"/friends/{server.ids['carla']}/routines"
    for wrong in (
        {},
        scheda(""),
        scheda(7),
        scheda("x" * 121),
        {**scheda(), "content": {"exercises": []}},
        {**scheda(), "content": {"exercises": ["x"]}},
        {**scheda(), "exercises": "x"},
        scheda(message="x" * 501),
        scheda(gym="x"),
        {**scheda(), "content": {"notes": "x" * 200_000, "exercises": [EXERCISE]}},
    ):
        assert server.ask("POST", to, "bruno", wrong).status_code == 400, str(wrong)[:80]


def test_a_person_who_leaves_takes_them_along(server):  # noqa: F811
    server.befriend("friends", "bruno", "carla")
    server.ok("POST", f"/friends/{server.ids['carla']}/routines", "bruno", scheda())
    with server.db.connect() as c:
        assert c.execute("SELECT COUNT(*) FROM received_routines").fetchone()[0] == 1
    personal.delete(server.db, server.settings, server.ids["bruno"])
    assert server.ok("GET", "/me/received", "carla")["routines"] == []


def test_a_friend_does_not_see_who_gave_a_routine(server):  # noqa: F811
    server.befriend("friends", "bruno", "carla")
    rid = "0192f3a4-0000-7000-8000-000000000077"
    doc = {"id": rid, "name": "A", "content": {"exercises": []}, "updated_at": "2026-12-20T10:00:00Z"}
    server.ok("PUT", f"/routines/{rid}", "bruno", {**doc, "received": {"from": "dario", "at": "2026-12-20"}})
    assert "received" in server.ok("GET", f"/routines/{rid}", "bruno")
    assert "received" not in server.ok("GET", f"/routines/{rid}", "carla", athlete="bruno")


def test_between_two_servers(pair):  # noqa: F811
    home, away = pair
    connect(home, away)
    friend = away.db.create_user("bruno")
    token = away.db.create_token(friend, "test")
    group = away.ok("GET", "/me/groups")["groups"][0]["id"]
    away.ok("PUT", f"/me/groups/{group}", {"friends": True})
    assert away.ask("PUT", f"/me/groups/{group}", {"friends": True}, token=token).is_success

    home.ok("POST", f"/friends/away:{friend}/routines", scheda())
    got = away.ask("GET", "/me/received", token=token).json()["routines"]
    assert got[0]["from"]["name"] == "anna b"

    back = away.ask("POST", f"/friends/{away.user_id}/routines", scheda("Better"), token=token)
    assert back.is_success
    assert home.ok("GET", "/me/received")["routines"] == []
    (there,) = home.ok("GET", "/me/copy/received")["routines"]
    assert there["from"] == {"id": f"away:{friend}", "name": "bruno"}
    assert there["routine"]["name"] == "Better"
    home.ok("DELETE", f"/me/received/{there['id']}")
    assert home.ok("GET", "/me/copy/received")["routines"] == []

    home.app.state.copier._url = "http://127.0.0.1:9"
    home.app.state.copier._idle.clear()
    assert home.ask("GET", "/me/copy/received").status_code == 502
    assert home.ask("POST", f"/friends/away:{friend}/routines", scheda()).json()["error"] == "unreachable"
