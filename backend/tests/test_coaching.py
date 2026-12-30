# SPDX-License-Identifier: AGPL-3.0-or-later
"""Groups and coach (docs/api.md, "Groups" and "Coach")."""

import json
import re
import sqlite3
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from test_api import workout
from test_mcp import PROTOCOL, ok

from lifttracker_backend.app import create_app
from lifttracker_backend.coaching import COACH_TOOLS, MAX_INVITATIONS, allowed
from lifttracker_backend.config import Settings
from lifttracker_backend.db import COACH, FRIEND, Database, Principal, hash_token
from lifttracker_backend.personal import delete
from lifttracker_backend.store import Store

NOW = "2026-12-20T10:00:00Z"
LATER = "2026-12-20T11:00:00Z"


def auth(token: str, athlete: str | None = None) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"} | ({"X-Person": athlete} if athlete else {})


class Server:
    """Anna manages the server. Bruno and Carla train together, Dario is in another group."""

    def __init__(self, client: TestClient, settings: Settings) -> None:
        self.client = client
        self.settings = settings
        self.db = Database(settings.db_path)
        self.ids: dict[str, str] = {}
        self.tokens: dict[str, str] = {}
        self.groups: dict[str, str] = {}
        self._add("anna", None)
        for group, names in (("friends", ("bruno", "carla")), ("others", ("dario",))):
            made = self.ok("POST", "/groups", "anna", {"name": group})
            self.groups[group] = made["id"]
            for name in names:
                self._add(name, made["id"])

    def _add(self, name: str, group: str | None) -> None:
        self.ids[name] = self.db.create_user(name, group)
        self.tokens[name] = self.db.create_token(self.ids[name], "test")

    def ask(self, method: str, path: str, who: str, json=None, athlete: str | None = None):
        headers = auth(self.tokens[who], self.ids[athlete] if athlete else None)
        return self.client.request(method, f"/api/v1{path}", json=json, headers=headers)

    def ok(self, method: str, path: str, who: str, json=None, athlete: str | None = None):
        r = self.ask(method, path, who, json, athlete)
        assert r.is_success, r.text
        return r.json()

    def coached(self) -> None:
        """Bruno is the coach of the friends and Carla has said yes."""
        self.ok("PATCH", f"/groups/{self.groups['friends']}", "anna", {"coach_id": self.ids["bruno"]})
        self.answer("carla", "bruno", True)

    def answer(self, who: str, coach: str, accepted: bool):
        return self.ok("PUT", f"/me/coaches/{self.ids[coach]}", who, {"accepted": accepted})

    def befriend(self, group: str, *names: str) -> None:
        for name in names:
            self.ok("PUT", f"/me/groups/{self.groups[group]}", name, {"friends": True})


@pytest.fixture
def server(tmp_path: Path):
    settings = Settings(data_dir=tmp_path, max_recording_bytes=1 << 20)
    with TestClient(create_app(settings)) as client:
        yield Server(client, settings)


def shared_gym(server: Server, owner: str) -> str:
    gym = str(uuid.uuid4())
    doc = {"id": gym, "name": owner, "shared": True, "stations": [], "equipment": [], "updated_at": NOW}
    server.ok("PUT", f"/gyms/{gym}", owner, doc)
    return gym


def heart_workout(server: Server, who: str) -> str:
    doc = workout()
    doc["id"] = str(uuid.uuid4())
    doc["feedback"] = {"pain": 2}
    doc["heart_rate"] = {"source": "watch", "started_at": doc["started_at"], "t_s": [0, 5], "bpm": [111, 113]}
    server.ok("PUT", f"/workouts/{doc['id']}", who, doc)
    return doc["id"]


def test_groups_do_not_see_each_other(server: Server):
    gym = shared_gym(server, "bruno")
    names = {who: [g["name"] for g in server.ok("GET", "/gyms", who)["gyms"]] for who in server.ids}
    assert names == {"anna": [], "bruno": ["bruno"], "carla": ["bruno"], "dario": []}
    doc = server.ok("GET", f"/gyms/{gym}", "carla") | {"updated_at": LATER}
    for outsider in ("anna", "dario"):
        assert server.ask("GET", f"/gyms/{gym}", outsider).status_code == 404
        assert server.ask("PUT", f"/gyms/{gym}", outsider, doc).status_code == 404
        assert gym not in [c["id"] for c in server.ok("GET", "/changes", outsider)["changes"]]
    assert server.ask("PUT", f"/gyms/{gym}", "carla", doc).status_code == 403
    server.ok("PUT", f"/gyms/{gym}", "bruno", {**doc, "others_can_edit": True, "updated_at": NOW})
    server.ok("PUT", f"/gyms/{gym}", "carla", doc)


def test_a_default_gym_no_longer_shared_does_not_stop_the_person(server: Server):
    gym, store = shared_gym(server, "bruno"), Store(server.db)
    server.ok("PUT", "/me/profile", "carla", {"default_gym_id": gym, "updated_at": NOW})
    assert store.gym(server.ids["carla"])["id"] == gym
    doc = server.ok("GET", f"/gyms/{gym}", "bruno")
    server.ok("PUT", f"/gyms/{gym}", "bruno", doc | {"shared": False, "updated_at": LATER})
    assert store.gym(server.ids["carla"]) is None


def test_only_the_administrator_makes_groups(server: Server):
    friends = server.groups["friends"]
    for method, path, body in (
        ("GET", "/groups", None),
        ("POST", "/groups", {"name": "x"}),
        ("PATCH", f"/groups/{friends}", {"coach_id": server.ids["bruno"]}),
        ("PUT", f"/groups/{friends}/members/{server.ids['dario']}", None),
        ("DELETE", f"/groups/{friends}/members/{server.ids['carla']}", None),
    ):
        assert server.ask(method, path, "bruno", body).status_code == 403
    assert server.ask("DELETE", f"/groups/{friends}", "anna").json()["error"] == "not_empty"
    assert server.ask("POST", "/people", "anna", {"name": "Eva", "group_id": "nowhere"}).status_code == 404
    made = server.ok("POST", "/people", "anna", {"name": "Eva", "group_id": friends})
    people = {p["name"]: p["group_ids"] for p in server.ok("GET", "/people", "anna")["people"]}
    assert made["name"] == "Eva" and people["Eva"] == [friends]


def test_a_person_in_two_groups(server: Server):
    """Dario joins the friends too: he sees their gyms, and chooses which of his groups sees his own."""
    theirs, friends, others = shared_gym(server, "bruno"), server.groups["friends"], server.groups["others"]
    his = shared_gym(server, "dario")
    seen = server.ok("GET", "/changes", "dario")["next"]
    member = f"/groups/{friends}/members/{server.ids['dario']}"
    server.ok("PUT", member, "anna")
    assert theirs in [c["id"] for c in server.ok("GET", f"/changes?since={seen}", "dario")["changes"]]
    assert [g["name"] for g in server.ok("GET", "/me/groups", "dario")["groups"]] == ["friends", "others"]
    # Shared before he joined: it stays with the group it was shared with, until he says otherwise.
    assert server.ask("GET", f"/gyms/{his}", "carla").status_code == 404
    doc = server.ok("GET", f"/gyms/{his}", "dario")
    assert doc["group_ids"] == [others]
    now = doc | {"group_ids": [friends, others], "others_can_edit": True, "updated_at": LATER}
    server.ok("PUT", f"/gyms/{his}", "dario", now)
    # Who sees it does not learn of the other group, and an app that knows nothing of groups changes nothing.
    seen_by_carla = server.ok("GET", f"/gyms/{his}", "carla")
    assert "group_ids" not in seen_by_carla
    server.ok("PUT", f"/gyms/{his}", "carla", seen_by_carla | {"name": "new", "group_ids": []})
    old_app = {k: v for k, v in server.ok("GET", f"/gyms/{his}", "dario").items() if k != "group_ids"}
    server.ok("PUT", f"/gyms/{his}", "dario", old_app)
    assert server.ok("GET", f"/gyms/{his}", "dario")["group_ids"] == [friends, others]
    # He leaves: his gym goes with him, theirs is no longer in sight.
    server.ok("DELETE", member, "anna")
    assert server.ask("GET", f"/gyms/{his}", "carla").status_code == 404
    assert server.ask("GET", f"/gyms/{theirs}", "dario").status_code == 404
    assert server.ok("GET", f"/gyms/{his}", "dario")["group_ids"] == [others]


def test_a_gym_is_shared_only_with_groups_of_the_owner(server: Server):
    gym = shared_gym(server, "bruno")
    doc = server.ok("GET", f"/gyms/{gym}", "bruno") | {"updated_at": LATER}
    for wrong in ([server.groups["others"]], ["x"], "x", [{}]):
        assert server.ask("PUT", f"/gyms/{gym}", "bruno", doc | {"group_ids": wrong}).status_code == 400, wrong
    server.ok("PUT", f"/gyms/{gym}", "bruno", doc | {"shared": False})
    assert server.ok("GET", f"/gyms/{gym}", "bruno")["group_ids"] == []


def test_an_older_server_becomes_one_group(tmp_path: Path):
    path = tmp_path / "old.sqlite3"
    db = Database(path)
    anna, bruno = db.create_user("Anna"), db.create_user("Bruno")
    gym = {"id": "g", "name": "Home", "shared": True, "owner_user_id": anna, "updated_at": NOW}
    with sqlite3.connect(path) as c:
        c.execute(
            "INSERT INTO docs (kind, id, user_id, shared, updated_at, document, seq) "
            "VALUES ('gym', 'g', ?, 1, ?, ?, 1)",
            (anna, NOW, json.dumps(gym)),
        )
        c.executescript("DROP TABLE memberships; DROP TABLE gym_shares; DROP TABLE coaching; DROP TABLE groups")
    for _ in range(2):
        store = Store(Database(path))
    people = store.db.people()
    assert people[0]["group_ids"] == people[1]["group_ids"] and len(people[0]["group_ids"]) == 1
    assert store.get("gym", "g", bruno)["name"] == "Home"
    assert store.get("gym", "g", anna)["group_ids"] == people[0]["group_ids"]
    # Everyone could change it then, and still can until the owner says otherwise.
    assert store.get("gym", "g", bruno)["others_can_edit"] is True


def test_friends_see_each_other_only_when_both_share(server: Server):
    wid = heart_workout(server, "carla")
    server.befriend("friends", "carla")
    # Sharing alone shows nothing to who does not share, and nobody can look without being seen.
    assert (
        server.ok("GET", "/me/groups", "bruno")["friends"] == server.ok("GET", "/me/groups", "carla")["friends"] == []
    )
    assert server.ask("GET", "/workouts", "bruno", athlete="carla").json()["error"] == "not_shared"
    server.befriend("friends", "bruno")
    server.befriend("others", "dario")
    assert [f["name"] for f in server.ok("GET", "/me/groups", "bruno")["friends"]] == ["carla"]
    seen = server.ok("GET", f"/workouts/{wid}", "bruno", athlete="carla")
    assert seen["heart_rate"]["bpm"] == [111, 113] and "feedback" not in seen
    assert server.ok("GET", f"/workouts/{wid}", "carla")["feedback"] == {"pain": 2}
    for who in ("dario", "anna"):
        assert server.ask("GET", "/workouts", who, athlete="carla").status_code == 403
    group = f"/me/groups/{server.groups['friends']}"
    server.ok("PUT", group, "carla", {"friends": False})
    assert server.ask("GET", "/workouts", "bruno", athlete="carla").status_code == 403
    assert server.ask("PUT", group, "dario", {"friends": True}).status_code == 404


def test_what_a_friend_does_not_see(server: Server):
    server.befriend("friends", "bruno", "carla")
    server.ok("PUT", "/me/profile", "carla", {"sex": "female", "goals": "g", "figure_style": "3d", "updated_at": NOW})
    profile = server.ok("GET", "/me", "bruno", athlete="carla")["profile"]
    assert profile["figure_style"] == "3d" and not {"sex", "goals"} & set(profile)
    closed = (
        "measurements",
        "stats/heart",
        "health/summary",
        "health/records",
        "coach/notes",
        "coach/comments",
        "proposals",
    )
    for path in closed:
        assert server.ask("GET", f"/{path}", "bruno", athlete="carla").json()["error"] == "forbidden", path
    routine = str(uuid.uuid4())
    doc = {"id": routine, "name": "A", "content": {"notes": "", "exercises": []}, "updated_at": NOW}
    assert server.ask("PUT", f"/routines/{routine}", "bruno", doc, athlete="carla").status_code == 403
    # Neither a friend's assistant nor a friend's own token reaches the tools.
    token = server.ok("POST", "/assistants", "bruno", {"label": "x"})["token"]
    assert server.client.get("/api/v1/workouts", headers=auth(token, server.ids["carla"])).status_code == 403
    assert tool(server, server.tokens["bruno"], "list_workouts", "carla").status_code == 403


def test_what_each_person_did_last(server: Server):
    """Only of who is in sight: a friend who shares, a person who said yes to the coach."""
    group = f"/groups/{server.groups['friends']}"
    catalog = server.ok("GET", "/exercises", "carla")["exercises"]
    press = next(e for e in catalog if e["primary_muscles"] == ["chest"] and "triceps" in e["secondary_muscles"])

    def did(number: int, day: int, refs: list[dict], **more) -> None:
        doc = workout(wid=f"0192f3a4-0000-7000-8000-{number:012d}")
        sets = doc["exercises"][0]["sets"]
        doc["exercises"] = [
            {"id": str(uuid.uuid4()), "position": i + 1, "exercise": ref, "sets": sets} for i, ref in enumerate(refs)
        ]
        doc |= {"name": f"Day {day}", "started_at": f"2026-12-{day:02d}T18:00:00Z"}
        doc |= {"ended_at": f"2026-12-{day:02d}T19:00:00Z"} | more
        server.ok("PUT", f"/workouts/{doc['id']}", "carla", doc)

    ref = {"id": press["id"], "name": press["name_en"], "source": "catalog", "source_ref": press["source_ref"]}
    other = {"id": str(uuid.uuid4()), "name": "Mine", "source": "custom"}
    did(501, 2, [ref, other])
    did(502, 1, [ref])
    did(503, 5, [ref], ended_at=None)
    did(504, 4, [ref], deleted_at=LATER)

    server.ok("PATCH", group, "anna", {"coach_id": server.ids["bruno"]})
    (waiting,) = server.ok("GET", "/me/groups", "bruno")["athletes"]
    assert (waiting["accepted"], waiting["last"]) == (False, None)
    server.answer("carla", "bruno", True)
    server.befriend("friends", "bruno", "carla")
    mine = server.ok("GET", "/me/groups", "bruno")
    assert mine["athletes"][0]["last"] == mine["friends"][0]["last"]
    last = mine["friends"][0]["last"]
    assert (last["name"], last["kind"], last["exercise"]) == ("Day 2", None, None)
    assert last["sets_per_muscle"]["chest"] == 2 * last["sets_per_muscle"]["triceps"]

    walk = {
        "schema": "lifttracker.cardio/1",
        "id": "0192f3a4-0000-7000-8000-000000000510",
        "name": "Walk",
        "kind": "treadmill",
        "started_at": "2026-12-03T08:00:00Z",
        "ended_at": "2026-12-03T08:30:00Z",
        "samples": {"t_s": [0, 5], "speed_mps": [1, 1]},
        "updated_at": NOW,
    }
    server.ok("PUT", f"/cardio/{walk['id']}", "carla", walk)
    last = server.ok("GET", "/me/groups", "bruno")["friends"][0]["last"]
    assert (last["name"], last["kind"], last["sets_per_muscle"]) == ("Walk", "treadmill", {})
    did(505, 6, [ref])
    last = server.ok("GET", "/me/groups", "bruno")["friends"][0]["last"]
    assert last["exercise"]["source_ref"] == press["source_ref"]


def test_each_person_chooses_what_friends_see(server: Server):
    server.befriend("friends", "bruno", "carla")
    ids = [str(uuid.uuid4()) for _ in range(3)]
    doc = workout() | {"id": ids[0], "notes": "secret day", "feedback": {"pain": 2}}
    doc["heart_rate"] = {"source": "watch", "started_at": doc["started_at"], "t_s": [0, 5], "bpm": [111, 113]}
    first = doc["exercises"][0]
    first["sets"][0]["notes"] = "secret set"
    planned = {
        **first,
        "id": str(uuid.uuid4()),
        "planned_key": "e1",
        "notes": "plan note",
        "session_notes": "secret now",
    }
    doc["exercises"] = [{**first, "notes": "secret, no routine"}, planned]
    server.ok("PUT", f"/workouts/{ids[0]}", "carla", doc)
    exercise = {"key": "e1", "exercise_id": first["exercise"]["id"], "notes": "plan note", "sets": []}
    routine = {"id": ids[1], "name": "R", "updated_at": NOW, "content": {"notes": "plan all", "exercises": [exercise]}}
    server.ok("PUT", f"/routines/{ids[1]}", "carla", routine)
    cardio = {
        "schema": "lifttracker.cardio/1",
        "id": ids[2],
        "name": "Walk",
        "kind": "treadmill",
        "started_at": "2026-12-03T08:00:00Z",
        "ended_at": "2026-12-03T08:30:00Z",
        "hr_source": "strap",
        "hr_target": {"low_bpm": 111, "high_bpm": 113},
        "notes": "secret walk",
        "summary": {"duration_s": 1800, "avg_hr_bpm": 111, "max_hr_bpm": 113},
        "samples": {"t_s": [0, 5], "speed_mps": [1, 1], "hr_bpm": [111, 113]},
        "updated_at": NOW,
    }
    server.ok("PUT", f"/cardio/{ids[2]}", "carla", cardio)
    exercise_id = first["exercise"]["id"]

    def seen(who: str = "bruno") -> str:
        pages = [f"/workouts/{ids[0]}", "/routines", f"/routines/{ids[1]}", "/cardio", f"/cardio/{ids[2]}", "/changes"]
        pages += ["/workouts", f"/stats/workouts/{ids[0]}", f"/stats/exercises/{exercise_id}", "/stats/periods"]
        pages += ["/stats/progress", "/stats/lifts", "/stats/activity", "/me"]
        return json.dumps([server.ok("GET", p, who, athlete="carla") for p in pages])

    def beats(text: str) -> list[str]:
        """The heart rates in it, as whole numbers: a random id can contain the same digits."""
        return re.findall(r"\b11[13]\b", text)

    # At first: heart rate and the notes of the routines, not those of the day.
    assert server.ok("GET", "/me/groups", "carla")["friends_see"] == {
        "heart_rate": True,
        "routine_notes": True,
        "session_notes": False,
    }
    text = seen()
    assert beats(text) and "plan note" in text and "plan all" in text and "secret" not in text

    server.ok("PUT", "/me/friends-see", "carla", {"heart_rate": False, "routine_notes": False})
    text = seen()
    assert not beats(text) and not any(word in text for word in ("strap", "plan ", "secret"))

    chosen = server.ok("PUT", "/me/friends-see", "carla", {"session_notes": True})["friends_see"]
    assert chosen == {"heart_rate": False, "routine_notes": False, "session_notes": True}
    text = seen()
    for word in ("secret day", "secret set", "secret, no routine", "secret now", "secret walk"):
        assert word in text
    assert "plan " not in text and not beats(text)
    assert server.ask("PUT", "/me/friends-see", "carla", {"heart_rate": "yes"}).status_code == 400

    # A coach sees it all, whatever friends see.
    server.ok("PUT", "/me/friends-see", "carla", {"session_notes": False})
    server.coached()
    text = seen()
    assert beats(text) and all(word in text for word in ("plan note", "secret day", "secret now"))


def test_a_coach_needs_the_consent_of_each_person(server: Server):
    group, bruno = f"/groups/{server.groups['friends']}", server.ids["bruno"]
    assert server.ok("GET", "/me/groups", "carla")["coaches"] == []
    server.ok("PATCH", group, "anna", {"coach_id": bruno})
    assert server.ok("GET", "/me/groups", "carla")["coaches"] == [
        {"id": bruno, "name": "bruno", "accepted": False, "accepted_at": None, "invited": False}
    ]
    assert server.ask("GET", "/routines", "bruno", athlete="carla").json()["error"] == "not_shared"
    server.coached()
    mine = server.ok("GET", "/me/groups", "bruno")
    assert (mine["coaches"], mine["friends"]) == ([], [])
    assert mine["athletes"][0].pop("accepted_at")
    assert mine["athletes"] == [
        {"id": server.ids["carla"], "name": "carla", "accepted": True, "invited": False, "last": None}
    ]
    assert server.ok("GET", "/me", "bruno", athlete="carla")["name"] == "carla"
    # Nobody else: not the administrator, not the athlete towards the coach, not towards another group.
    for who, athlete in (("anna", "carla"), ("carla", "bruno"), ("bruno", "dario")):
        assert server.ask("GET", "/routines", who, athlete=athlete).status_code == 403
    # The answer is for one coach. With another one, everybody is asked again; back to the first one too.
    server.ok("PATCH", group, "anna", {"coach_id": server.ids["anna"]})
    assert server.ask("GET", "/routines", "bruno", athlete="carla").status_code == 403
    assert server.ask("PUT", f"/me/coaches/{bruno}", "carla", {"accepted": True}).status_code == 404
    server.ok("PATCH", group, "anna", {"coach_id": bruno})
    assert server.ask("GET", "/routines", "bruno", athlete="carla").status_code == 403


def test_consent_can_be_taken_back(server: Server):
    server.coached()
    server.answer("carla", "bruno", False)
    assert server.ask("GET", "/workouts", "bruno", athlete="carla").status_code == 403


def test_two_coaches(server: Server):
    """One consent for each coach; it lasts while there is a group with both."""
    server.coached()
    others, carla = server.groups["others"], server.ids["carla"]
    server.ok("PUT", f"/groups/{others}/members/{carla}", "anna")
    server.ok("PATCH", f"/groups/{others}", "anna", {"coach_id": server.ids["dario"]})
    coaches = {c["name"]: c["accepted"] for c in server.ok("GET", "/me/groups", "carla")["coaches"]}
    assert coaches == {"bruno": True, "dario": False}
    assert server.ask("GET", "/routines", "dario", athlete="carla").status_code == 403
    server.answer("carla", "dario", True)
    server.ok("GET", "/routines", "dario", athlete="carla")
    server.ok("DELETE", f"/groups/{others}/members/{carla}", "anna")
    assert server.ask("GET", "/routines", "dario", athlete="carla").status_code == 403
    server.ok("GET", "/routines", "bruno", athlete="carla")


def test_a_coach_writes_routines(server: Server):
    server.coached()
    routine = str(uuid.uuid4())
    doc = {"id": routine, "name": "A", "content": {"notes": "", "exercises": []}, "updated_at": NOW}
    server.ok("PUT", f"/routines/{routine}", "bruno", doc, athlete="carla")
    assert server.ok("GET", f"/routines/{routine}", "carla")["name"] == "A"
    assert server.ok("GET", f"/routines/{routine}/revisions", "carla")["revisions"][0]["author"] == "coach"
    assert server.ok("GET", "/routines", "bruno")["routines"] == []


def test_a_coach_sees_health_data(server: Server):
    server.coached()
    wid = heart_workout(server, "carla")
    server.ok("PUT", "/me/profile", "carla", {"sex": "female", "updated_at": NOW})
    seen = server.ok("GET", f"/workouts/{wid}", "bruno", athlete="carla")
    assert seen["heart_rate"]["bpm"] == [111, 113] and seen["feedback"] == {"pain": 2}
    assert server.ok("GET", "/me", "bruno", athlete="carla")["profile"]["sex"] == "female"
    for path in ("/measurements", "/stats/heart", "/health/summary", "/health/records", "/coach/notes"):
        server.ok("GET", path, "bruno", athlete="carla")


#: What a coach can never do for someone else.
NEVER = (
    ("PUT", "/me/profile"),
    ("DELETE", "/me"),
    ("GET", "/me/export"),
    ("GET", "/me/groups"),
    ("PUT", "/me/friends-see"),
    ("PUT", "/me/coaches/x"),
    ("GET", "/devices"),
    ("POST", "/pairings"),
    ("POST", "/assistants"),
    ("GET", "/people"),
    ("GET", "/groups"),
    ("GET", "/recordings"),
    ("POST", "/health/records"),
    ("POST", "/events"),
    ("POST", "/import/workouts-csv"),
)


@pytest.mark.parametrize(("method", "path"), NEVER)
def test_what_a_coach_can_never_do(server: Server, method: str, path: str):
    server.coached()
    r = server.ask(method, path, "bruno", {}, athlete="carla")
    assert (r.status_code, r.json()["error"]) == (403, "forbidden")


def test_a_coach_cannot_change_what_was_logged(server: Server):
    server.coached()
    wid = heart_workout(server, "carla")
    doc = server.ok("GET", f"/workouts/{wid}", "carla")
    assert server.ask("PUT", f"/workouts/{wid}", "bruno", doc, athlete="carla").status_code == 403
    gym = shared_gym(server, "carla")
    assert server.ask("PUT", f"/gyms/{gym}", "bruno", {}, athlete="carla").status_code == 403


def test_the_list_of_what_is_allowed_names_real_routes(server: Server):
    """A route renamed without its rule would be closed to coaches without a word."""
    routes = [
        (m, re.sub(r"\{[^}]+\}", "x", r.path))
        for r in server.client.app.routes
        if r.path.startswith("/api/")
        for m in r.methods
    ]
    assert sum(allowed(m, p, COACH) for m, p in routes) == 36
    assert sum(allowed(m, p, FRIEND) for m, p in routes) == 19


def post(server: Server, headers: dict[str, str], method: str, **params):
    body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
    return server.client.post("/mcp", json=body, headers=headers | PROTOCOL)


def tool(server: Server, token: str, name: str, athlete: str, **arguments):
    return post(server, auth(token, server.ids[athlete]), "tools/call", name=name, arguments=arguments)


def test_the_assistant_of_a_coach(server: Server):
    token = server.ok("POST", "/assistants", "bruno", {"label": "my assistant", "coached": True})["token"]
    assert tool(server, token, "list_routines", "carla").status_code == 403
    server.coached()
    wid = heart_workout(server, "carla")
    carla = auth(token, server.ids["carla"])
    assert ok(server.client, carla, "get_workout", workout_id=wid)["workout"]["feedback"] == {"pain": 2}
    assert ok(server.client, carla, "get_coach_context")["recent_workouts"]
    for name in ("list_recordings", "import_workouts", "list_changes", "save_gym", "save_workout_correction"):
        assert "forbidden" in tool(server, token, name, "carla").text, name
    content = {"notes": "", "exercises": []}
    proposed = ok(server.client, carla, "propose_routine", name="A", content=content, rationale="r")
    assert proposed["status"] == "pending", proposed
    # It waits for the athlete, or for the coach.
    waiting = server.ok("GET", "/proposals?status=pending", "carla")["proposals"][0]["id"]
    server.ok("POST", f"/proposals/{waiting}/decision", "bruno", {"decision": "approve"}, athlete="carla")
    assert [r["name"] for r in server.ok("GET", "/routines", "carla")["routines"]] == ["A"]
    # What she allows her own assistant is not for that of the coach.
    server.ok("PUT", "/me/profile", "carla", {"id": server.ids["carla"], "ai_can_apply": True, "updated_at": NOW})
    again = ok(server.client, carla, "propose_routine", name="B", content=content, rationale="r")
    assert again["status"] == "pending"
    assert ok(server.client, carla, "get_coach_context")["permissions"]["ai_can_apply"] is False
    doc = {"id": str(uuid.uuid4()), "name": "C", "content": content, "updated_at": NOW}
    assert server.client.put(f"/api/v1/routines/{doc['id']}", json=doc, headers=carla).status_code == 403
    # What she has for a friend is not for the coach.
    hers = Principal(server.ids["carla"], "carla", "read_write", "ai")
    friend = {"id": server.ids["dario"], "name": "dario", "message": "secret", "gym_id": None}
    private = Store(server.db).propose(hers, "D", content, send_to=friend)
    assert "secret" in server.ask("GET", "/proposals", "carla").text
    for path in ("/proposals", f"/proposals/{private['id']}"):
        assert "secret" not in server.ask("GET", path, "bruno", athlete="carla").text
    decision = {"decision": "approve"}
    assert server.ask("POST", f"/proposals/{private['id']}/decision", "bruno", decision, "carla").status_code == 404
    assert private["id"] not in json.dumps(ok(server.client, carla, "list_proposals"))
    Store(server.db).propose(hers, "E", content, idempotency_key="k", send_to=friend)
    repeated = post(
        server,
        carla,
        "tools/call",
        name="propose_routine",
        arguments={"name": "E", "content": content, "rationale": "r", "idempotency_key": "k"},
    ).text
    assert "conflict" in repeated and "secret" not in repeated
    assert private["id"] not in json.dumps(ok(server.client, carla, "get_coach_context"))
    # For its own person the assistant keeps every tool.
    ok(server.client, auth(token), "list_changes")


def test_one_connection_for_everyone_the_coach_follows(server: Server):
    assert server.ask("POST", "/assistants", "bruno", {"label": "x", "coached": "yes"}).status_code == 400
    one = auth(server.ok("POST", "/assistants", "bruno", {"label": "one", "coached": True, "health": False})["token"])
    alone = auth(server.ok("POST", "/assistants", "bruno", {"label": "alone"})["token"])
    carla = server.ids["carla"]

    def says(headers: dict[str, str], name: str, **arguments) -> str:
        return post(server, headers, "tools/call", name=name, arguments=arguments).text

    def schema(headers: dict[str, str]) -> dict[str, dict]:
        listed = post(server, headers, "tools/list").json()["result"]["tools"]
        return {t["name"]: t["inputSchema"].get("properties", {}) for t in listed}

    # The choice of a person is there only for who has it, and only on the tools of a coach.
    with_choice = schema(one)
    assert {n for n, p in with_choice.items() if "person_id" in p} == COACH_TOOLS
    assert "list_coached_people" in with_choice
    without = schema(alone)
    assert "list_coached_people" not in without and not any("person_id" in p for p in without.values())
    assert "forbidden" in says(alone, "list_coached_people")

    # Nothing before her yes, and not even after for an assistant connected for its own person.
    server.ok("PATCH", f"/groups/{server.groups['friends']}", "anna", {"coach_id": server.ids["bruno"]})
    assert not any(p["accepted"] for p in ok(server.client, one, "list_coached_people")["people"])
    assert "forbidden" in says(one, "list_routines", person_id=carla)
    server.coached()
    assert {"id": carla, "name": "carla", "accepted": True} in ok(server.client, one, "list_coached_people")["people"]
    assert "forbidden" in says(alone, "list_routines", person_id=carla)
    for other in (server.ids["dario"], "nobody", ""):
        assert "forbidden" in says(one, "list_routines", person_id=other), other

    wid = heart_workout(server, "carla")
    seen = ok(server.client, one, "list_workouts", person_id=carla)
    assert seen["person"] == {"id": carla, "name": "carla"} and seen["workouts"][0]["id"] == wid
    # Without the choice, or with their own id, it is about the coach.
    for own in ({}, {"person_id": None}, {"person_id": server.ids["bruno"]}):
        mine = ok(server.client, one, "list_workouts", **own)
        assert mine["workouts"] == [] and "person" not in mine
    # The health choice of the connection holds for everybody.
    assert "forbidden" in says(one, "get_health_summary", person_id=carla)
    assert ok(server.client, one, "get_coach_context", person_id=carla)["permissions"]["health"] is False
    for name in ("list_changes", "list_friends", "save_gym", "get_workout_in_progress"):
        assert name not in COACH_TOOLS
        assert "forbidden" in says(one, name, person_id=carla)
    # Nor with the header, for an assistant connected for its own person.
    assert post(server, alone | {"X-Person": carla}, "tools/list").status_code == 403
    assert server.client.get("/api/v1/routines", headers=alone | {"X-Person": carla}).status_code == 403

    server.ok("PUT", "/me/profile", "carla", {"id": carla, "ai_can_apply": True, "updated_at": NOW})
    server.ok("PUT", "/me/profile", "bruno", {"id": server.ids["bruno"], "ai_can_apply": True, "updated_at": NOW})
    content = {"notes": "", "exercises": []}
    proposed = ok(server.client, one, "propose_routine", person_id=carla, name="A", content=content, rationale="r")
    assert proposed["status"] == "pending" and proposed["person"]["name"] == "carla"
    assert len(server.ok("GET", "/proposals?status=pending", "carla")["proposals"]) == 1
    assert server.ok("GET", "/proposals", "bruno")["proposals"] == []
    ok(server.client, one, "save_coach_note", person_id=carla, category="goal", title="t", body="b", basis="coach")
    assert server.ok("GET", "/coach/notes", "bruno")["notes"] == []

    # Her no counts from the next call.
    server.answer("carla", "bruno", False)
    assert "forbidden" in says(one, "list_routines", person_id=carla)


def test_keys_made_before_the_choice_go_on(tmp_path):
    db = Database(tmp_path / "old.db")
    user = db.create_user("bruno")
    tokens = {n: db.create_token(user, n, actor=a) for n, a in (("key", "ai"), ("sign-in", "ai"), ("phone", "user"))}
    with db.connect() as c:
        c.execute(
            "INSERT INTO oauth_tokens (token_hash, kind, connection, user_id, client_id, expires_at) "
            "VALUES ('x', 'refresh', ?, ?, 'c', '2099')",
            (hash_token(tokens["sign-in"]), user),
        )
        c.execute("ALTER TABLE tokens DROP COLUMN coached")
    again = Database(tmp_path / "old.db")
    assert {n: again.principal_for_token(t).coached for n, t in tokens.items()} == {
        "key": True,
        "sign-in": False,
        "phone": False,
    }


def test_the_tools_of_a_coach_exist(server: Server):
    names = post(server, auth(server.tokens["anna"]), "tools/list").json()["result"]["tools"]
    assert {t["name"] for t in names} >= COACH_TOOLS


def test_deleting_a_coach_and_the_owner_of_a_shared_gym(server: Server):
    server.coached()
    gym = shared_gym(server, "bruno")
    alone = shared_gym(server, "dario")
    for name in ("bruno", "dario"):
        server.ok("DELETE", f"/people/{server.ids[name]}", "anna", {"name": name})
    assert server.ok("GET", "/me/groups", "carla")["coaches"] == []
    # The gym stays in the group, not with the administrator; without anybody left there it goes.
    assert server.ok("GET", f"/gyms/{gym}", "carla")["owner_user_id"] == server.ids["carla"]
    with sqlite3.connect(server.db.path) as c:
        assert c.execute("SELECT COUNT(*) FROM docs WHERE id = ?", (alone,)).fetchone()[0] == 0


def invitation(server: Server, coach: str) -> dict[str, str]:
    return {"code": server.ok("POST", "/me/coach-invitations", coach)["code"]}


def test_a_coach_by_invitation_needs_no_group(server: Server):
    """Dario invites Carla, who shares no group with him."""
    code = invitation(server, "dario")
    assert server.ok("POST", "/coach-invitations", "carla", code) == {
        "coach": {"id": server.ids["dario"], "name": "dario"}
    }
    # Reading it gives the coach nothing.
    assert server.ok("GET", "/me/groups", "dario")["athletes"] == []
    assert server.ask("GET", "/workouts", "dario", athlete="carla").status_code == 403
    mine = server.ok("POST", "/coach-invitations/accept", "carla", code)["coaches"]
    assert [(c["name"], c["accepted"], c["invited"]) for c in mine] == [("dario", True, True)]
    assert mine[0]["accepted_at"]
    athletes = server.ok("GET", "/me/groups", "dario")["athletes"]
    assert [(a["name"], a["accepted"], a["invited"]) for a in athletes] == [("carla", True, True)]
    server.ok("GET", "/measurements", "dario", athlete="carla")
    # Carla sees nothing of him.
    assert server.ask("GET", "/workouts", "carla", athlete="dario").status_code == 403


def test_an_invitation_works_once_and_not_for_oneself(server: Server):
    code = invitation(server, "dario")
    for path in ("/coach-invitations", "/coach-invitations/accept"):
        assert server.ask("POST", path, "dario", code).json()["error"] == "own_invitation"
    server.ok("POST", "/coach-invitations/accept", "carla", code)
    assert server.ask("POST", "/coach-invitations/accept", "bruno", code).json()["error"] == "wrong_code"


def test_an_invitation_ends(server: Server):
    code = invitation(server, "dario")
    # Someone else's stays.
    server.ok("DELETE", f"/me/coach-invitations/{code['code']}", "bruno")
    server.ok("POST", "/coach-invitations", "carla", code)
    server.ok("DELETE", f"/me/coach-invitations/{code['code']}", "dario")
    assert server.ask("POST", "/coach-invitations", "carla", code).status_code == 404
    code = invitation(server, "dario")
    with server.db.connect() as c:
        c.execute("UPDATE coach_invitations SET expires_at = ?", (NOW,))
    assert server.ask("POST", "/coach-invitations/accept", "carla", code).status_code == 404


def test_old_invitations_make_room(server: Server):
    codes = [invitation(server, "dario") for _ in range(MAX_INVITATIONS + 1)]
    assert server.ask("POST", "/coach-invitations", "carla", codes[0]).status_code == 404
    server.ok("POST", "/coach-invitations", "carla", codes[1])


def test_wrong_invitation_codes_are_limited(server: Server):
    for _ in range(10):
        assert server.ask("POST", "/coach-invitations", "carla", {"code": "AAAA-AAAA"}).status_code == 404
    assert server.ask("POST", "/coach-invitations", "carla", invitation(server, "dario")).status_code == 429
    # Only for who got them wrong.
    server.ok("POST", "/coach-invitations", "bruno", invitation(server, "dario"))


def test_a_code_with_odd_characters_is_wrong(server: Server):
    headers = auth(server.tokens["carla"]) | {"Content-Type": "application/json"}
    for code in (r"\ud800", "ÀÈÌÒ-ABCD", ""):
        body = f'{{"code": "{code}"}}'.encode()
        assert server.client.post("/api/v1/coach-invitations", content=body, headers=headers).status_code == 404, code


def test_a_yes_without_a_bond_opens_nothing(server: Server):
    with server.db.connect() as c:
        c.execute(
            "INSERT INTO coaching (user_id, coach_id, accepted_at) VALUES (?, ?, '2026-01-01T00:00:00Z')",
            (server.ids["carla"], server.ids["dario"]),
        )
    assert server.ask("GET", "/measurements", "dario", athlete="carla").status_code == 403


def test_whether_there_is_anybody_else(server: Server):
    assert server.ok("GET", "/me/groups", "carla")["others"] is True


def test_both_can_end_an_invited_coaching(server: Server):
    server.ok("POST", "/coach-invitations/accept", "carla", invitation(server, "dario"))
    assert server.answer("carla", "dario", False)["coaches"] == []
    assert server.ask("GET", "/workouts", "dario", athlete="carla").status_code == 403
    # Once ended only a new invitation starts it again.
    assert server.ask("PUT", f"/me/coaches/{server.ids['dario']}", "carla", {"accepted": True}).status_code == 404
    server.ok("POST", "/coach-invitations/accept", "carla", invitation(server, "dario"))
    assert server.ok("DELETE", f"/me/athletes/{server.ids['carla']}", "dario")["athletes"] == []
    assert server.ok("GET", "/me/groups", "carla")["coaches"] == []
    assert server.ask("DELETE", f"/me/athletes/{server.ids['carla']}", "dario").status_code == 404


def test_changes_of_the_groups_leave_invited_coaches(server: Server):
    server.coached()
    server.ok("POST", "/coach-invitations/accept", "carla", invitation(server, "dario"))
    server.ok("PATCH", f"/groups/{server.groups['friends']}", "anna", {"coach_id": None})
    assert [c["name"] for c in server.ok("GET", "/me/groups", "carla")["coaches"]] == ["dario"]


def test_the_coach_of_a_group_is_not_ended_by_the_coach(server: Server):
    server.coached()
    assert server.ask("DELETE", f"/me/athletes/{server.ids['carla']}", "bruno").status_code == 404
    # With an invitation too, there is one coach, and the yes outlives the group.
    server.ok("POST", "/coach-invitations/accept", "carla", invitation(server, "bruno"))
    assert len(server.answer("carla", "bruno", True)["coaches"]) == 1
    server.ok("PATCH", f"/groups/{server.groups['friends']}", "anna", {"coach_id": None})
    assert [c["invited"] for c in server.ok("GET", "/me/groups", "carla")["coaches"]] == [True]


def test_only_the_person_uses_invitations(server: Server):
    """Neither an assistant nor someone in the place of another one."""
    code = invitation(server, "dario")
    ai = server.db.create_token(server.ids["carla"], "ai", "read_write", "ai")
    for path, body in (("/me/coach-invitations", None), ("/coach-invitations/accept", code)):
        assert server.client.post(f"/api/v1{path}", json=body, headers=auth(ai)).status_code == 403
    server.coached()
    assert server.ask("POST", "/coach-invitations/accept", "bruno", code, athlete="carla").status_code == 403


def test_who_leaves_takes_the_invitations_along(server: Server):
    invitation(server, "dario")
    server.ok("POST", "/coach-invitations/accept", "carla", invitation(server, "dario"))
    settings = Settings(data_dir=server.db.path.parent, max_recording_bytes=1 << 20)
    delete(server.db, settings, server.ids["dario"])
    with server.db.connect() as c:
        for table in ("coach_invitations", "coaching"):
            assert c.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 0  # noqa: S608
