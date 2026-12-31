# SPDX-License-Identifier: AGPL-3.0-or-later
"""One invitation for a profile, a gym and a group (docs/api.md, "Invitations")."""

import uuid

from test_coaching import LATER, NOW, Server, server  # noqa: F401 (a fixture)

from lifttracker_backend import invitations
from lifttracker_backend.personal import delete

KEY = "k" * 22


def own_gym(server: Server, owner: str = "anna", **more) -> str:  # noqa: F811
    gym = str(uuid.uuid4())
    doc = {"id": gym, "name": "Centro", "shared": False, "stations": [], "equipment": [], "updated_at": NOW, **more}
    server.ok("PUT", f"/gyms/{gym}", owner, doc)
    return gym


def post(server: Server, path: str, json):  # noqa: F811
    return server.client.post(f"/api/v1{path}", json=json)


def come(server: Server, secret: str, name: str = "Marco", key: str = KEY, **more):  # noqa: F811
    return post(server, "/invitations/accept", {"secret": secret, "name": name, "key": key, **more})


def connect(server: Server, answer: dict) -> None:  # noqa: F811
    """The new person's phone; from here on `server.ok(..., name)` speaks for them."""
    claimed = post(server, "/pairings/claim", {"code": answer["code"], "label": "phone"}).json()
    name = answer["user"]["name"]
    server.ids[name], server.tokens[name] = claimed["user"]["id"], claimed["token"]


def test_a_sign_gives_profile_and_gym_and_no_group(server: Server):  # noqa: F811
    gym = own_gym(server)
    made = server.ok("POST", "/invitations", "anna", {"many": True, "gym_id": gym})
    assert (made["max_people"], made["used"], made["open"]) == (100, 0, True)
    assert post(server, "/invitations/read", {"secret": made["secret"]}).json() == {
        "from": "Centro",
        "many": True,
        "gym": "Centro",
        "group": None,
    }
    connect(server, come(server, made["secret"]).json())
    # The gym is there and in use, without a group: not even the first one of the server, where new people land.
    assert server.ok("GET", "/gyms", "Marco")["gyms"][0]["id"] == gym
    assert server.ok("GET", "/me", "Marco")["profile"]["default_gym_id"] == gym
    assert server.ok("GET", "/me/groups", "Marco")["groups"] == []
    # It follows what the owner changes, and only the owner changes it.
    doc = server.ok("GET", f"/gyms/{gym}", "anna") | {"name": "Nuova", "updated_at": LATER, "others_can_edit": True}
    server.ok("PUT", f"/gyms/{gym}", "anna", doc)
    seen = server.ok("GET", f"/gyms/{gym}", "Marco")
    assert (seen["name"], seen["others_can_edit"]) == ("Nuova", False)
    assert server.ask("PUT", f"/gyms/{gym}", "Marco", {**seen, "updated_at": "2099-01-01T00:00:00Z"}).status_code == 403
    assert [p["name"] for p in server.ok("GET", "/invitations", "anna")["invitations"][0]["people"]] == ["Marco"]


def test_an_invitation_for_one_person_works_once(server: Server):  # noqa: F811
    group = server.groups["friends"]
    made = server.ok("POST", "/invitations", "anna", {"group_id": group})
    read = post(server, "/invitations/read", {"secret": made["secret"]}).json()
    assert read == {
        "from": "anna",
        "many": False,
        "gym": None,
        "group": {"name": "friends", "coach": False},
    }
    connect(server, come(server, made["secret"], group=True).json())
    assert [g["id"] for g in server.ok("GET", "/me/groups", "Marco")["groups"]] == [group]
    assert server.ok("GET", "/me/groups", "Marco")["groups"][0]["friends"] is False  # sharing is asked later
    assert come(server, made["secret"], "Luca", "z" * 22).status_code == 404
    assert post(server, "/invitations/read", {"secret": made["secret"]}).status_code == 404
    # It is over, but there is still somebody to take the group from.
    assert [i["open"] for i in server.ok("GET", "/invitations", "anna")["invitations"]] == [False]
    # Deleting the person does not make it good again.
    delete(server.db, server.settings, server.ids["Marco"])
    assert server.ok("GET", "/invitations", "anna")["invitations"] == []
    assert come(server, made["secret"], "Luca", "z" * 22).status_code == 404


def test_the_group_can_be_refused(server: Server):  # noqa: F811
    made = server.ok("POST", "/invitations", "anna", {"group_id": server.groups["friends"]})
    connect(server, come(server, made["secret"]).json())
    assert server.ok("GET", "/me/groups", "Marco")["groups"] == []


def test_the_same_page_comes_back_to_the_same_profile(server: Server):  # noqa: F811
    made = server.ok("POST", "/invitations", "anna", {})
    first, again = come(server, made["secret"]).json(), come(server, made["secret"]).json()
    assert first["user"] == again["user"] and first["code"] != again["code"]
    connect(server, again)
    # From now on the key is worth nothing: whoever finds the page cannot get in.
    assert come(server, made["secret"]).json()["error"] == "already_in"


def test_two_people_with_the_same_name(server: Server):  # noqa: F811
    made = server.ok("POST", "/invitations", "anna", {"many": True})
    names = [come(server, made["secret"], key=str(n) * 22).json()["user"]["name"] for n in range(3)]
    assert names == ["Marco", "Marco 2", "Marco 3"]


def test_someone_with_a_profile_gets_only_what_is_missing(server: Server):  # noqa: F811
    gym = own_gym(server)
    group = server.groups["others"]
    made = server.ok("POST", "/invitations", "anna", {"many": True, "gym_id": gym, "group_id": group})
    secret = {"secret": made["secret"]}
    seen = server.ok("POST", "/me/invitations", "bruno", secret)
    assert (seen["has_gym"], seen["has_group"]) == (False, False)
    since = server.ok("GET", "/changes", "bruno")["next"]
    assert server.ok("POST", "/me/invitations/accept", "bruno", {**secret, "group": True}) == {"gym_id": gym}
    assert gym in [c["id"] for c in server.ok("GET", f"/changes?since={since}", "bruno")["changes"]]
    assert "default_gym_id" not in server.ok("GET", "/me", "bruno")["profile"]  # the app asks
    server.ok("POST", "/me/invitations/accept", "bruno", {**secret, "group": True})
    now = server.ok("GET", "/invitations", "anna")["invitations"][0]
    assert (now["used"], len(now["people"])) == (1, 1)
    # Whoever goes away loses that and nothing else, and does not come back with the same sign.
    server.ok("DELETE", f"/invitations/{made['id']}/people/{server.ids['bruno']}", "anna")
    assert server.ask("GET", f"/gyms/{gym}", "bruno").status_code == 404
    assert [g["name"] for g in server.ok("GET", "/me/groups", "bruno")["groups"]] == ["friends"]
    assert server.ask("POST", "/me/invitations/accept", "bruno", secret).status_code == 404
    assert server.ask("DELETE", f"/invitations/{made['id']}/people/{server.ids['bruno']}", "anna").status_code == 404


def test_what_was_there_before_is_not_taken_away(server: Server):  # noqa: F811
    made = server.ok("POST", "/invitations", "anna", {"many": True, "group_id": server.groups["friends"]})
    server.ok("POST", "/me/invitations/accept", "bruno", {"secret": made["secret"], "group": True})
    server.ok("DELETE", f"/invitations/{made['id']}/people/{server.ids['bruno']}", "anna")
    assert [g["name"] for g in server.ok("GET", "/me/groups", "bruno")["groups"]] == ["friends"]


def test_closing_and_changing(server: Server, monkeypatch):  # noqa: F811
    made = server.ok("POST", "/invitations", "anna", {"many": True, "gym_id": own_gym(server)})
    path = f"/invitations/{made['id']}"
    assert server.ok("PATCH", path, "anna", {"max_people": 2, "days": 1})["secret"] == made["secret"]
    for wrong in ({"max_people": 0}, {"max_people": True}, {"days": 366}, {"days": "9"}):
        assert server.ask("PATCH", path, "anna", wrong).status_code == 400
    monkeypatch.setattr(invitations, "PER_DAY", 1)
    connect(server, come(server, made["secret"]).json())
    assert come(server, made["secret"], "Luca", "z" * 22).json()["error"] == "too_many_today"
    server.ok("DELETE", path, "anna")
    assert come(server, made["secret"], "Luca", "z" * 22).json()["error"] == "not_valid"
    assert post(server, "/invitations/gym", {"secret": made["secret"]}).status_code == 404
    assert server.ask("PATCH", path, "anna", {"days": 9}).status_code == 409
    assert server.ok("GET", "/gyms", "Marco")["gyms"]  # who came in stays
    assert server.ok("GET", "/invitations", "anna")["invitations"][0]["open"] is False


def test_an_expired_one_is_over(server: Server):  # noqa: F811
    made = server.ok("POST", "/invitations", "anna", {})
    with server.db.connect() as c:
        c.execute("UPDATE invitations SET expires_at = '2026-01-01T00:00:00.000Z'")
    assert come(server, made["secret"]).status_code == 404


def test_only_the_administrator_invites_and_only_to_their_own_gym(server: Server):  # noqa: F811
    theirs = own_gym(server, "bruno")
    assert server.ask("POST", "/invitations", "bruno", {"gym_id": theirs}).status_code == 403
    assert server.ask("GET", "/invitations", "bruno").status_code == 403
    assert server.ask("POST", "/invitations", "anna", {"gym_id": theirs}).status_code == 404
    assert server.ask("POST", "/invitations", "anna", {"group_id": "nope"}).status_code == 404


def test_wrong_secrets_and_keys(server: Server):  # noqa: F811
    made = server.ok("POST", "/invitations", "anna", {})
    for secret in (None, 3, "", "x" * 22):
        assert post(server, "/invitations/read", {"secret": secret}).status_code == 404
    assert come(server, made["secret"], key="short").status_code == 400
    assert come(server, made["secret"], name=" ").status_code == 400
    # Wrong secrets do not stop who is connecting a device with a code.
    assert post(server, "/pairings/claim", {"code": "ABCD-EFGH", "label": "x"}).status_code == 404


def test_the_gym_can_be_copied_without_a_profile(server: Server):  # noqa: F811
    made = server.ok("POST", "/invitations", "anna", {"many": True, "gym_id": own_gym(server)})
    assert post(server, "/invitations/gym", {"secret": made["secret"]}).json() == {
        "gym": {"name": "Centro", "stations": [], "equipment": []}
    }


def test_an_old_invitation_is_no_way_back_into_a_group(server: Server):  # noqa: F811
    group = server.ok("POST", "/groups", "anna", {"name": "friends"})["id"]
    made = server.ok("POST", "/invitations", "anna", {"group_id": group, "many": True})
    connect(server, come(server, made["secret"], group=True).json())
    me = next(p["id"] for p in server.ok("GET", "/people", "anna")["people"] if p["name"] == "Marco")
    server.ok("DELETE", f"/groups/{group}/members/{me}", "anna")
    assert server.ok("POST", "/me/invitations", "Marco", {"secret": made["secret"]})["group"] is None
    server.ok("POST", "/me/invitations/accept", "Marco", {"secret": made["secret"], "group": True})
    assert server.ok("GET", "/me/groups", "Marco")["groups"] == []
    server.ok("DELETE", f"/invitations/{made['id']}", "anna")
    body = {"secret": made["secret"], "group": True}
    assert server.ask("POST", "/me/invitations/accept", "Marco", body).status_code == 404


def test_a_deleted_person_does_not_come_back_by_opening_the_page(server: Server):  # noqa: F811
    made = server.ok("POST", "/invitations", "anna", {"many": True})
    again = post(
        server, "/invitations/accept", {"secret": made["secret"], "name": "Marco", "key": "k" * 32, "again": True}
    )
    assert (again.status_code, again.json()["error"]) == (404, "unknown_key")


def test_a_gym_that_passed_to_another_owner_is_no_longer_given(server: Server):  # noqa: F811
    group = server.groups["friends"]
    server.ok("PUT", f"/groups/{group}/members/{server.ids['anna']}", "anna")
    gym = own_gym(server, shared=True, group_ids=[group])
    made = server.ok("POST", "/invitations", "anna", {"many": True, "gym_id": gym})
    connect(server, come(server, made["secret"]).json())
    assert [g["id"] for g in server.ok("GET", "/gyms", "Marco")["gyms"]] == [gym]
    code = server.ok("POST", f"/gyms/{gym}/owner-code", "anna")["code"]
    server.ok("POST", "/gym-codes/owner", "bruno", {"code": code})
    assert server.ok("GET", "/gyms", "Marco")["gyms"] == []
    assert post(server, "/invitations/gym", {"secret": made["secret"]}).status_code == 404
    assert post(server, "/invitations/read", {"secret": made["secret"]}).json()["gym"] is None
