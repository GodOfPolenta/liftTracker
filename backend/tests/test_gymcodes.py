# SPDX-License-Identifier: AGPL-3.0-or-later
"""A copy of a gym with a code (docs/api.md, "Gyms")."""

from test_coaching import LATER, Server, server, shared_gym  # noqa: F401 (a fixture)


def read(server: Server, who: str, code: str):  # noqa: F811
    return server.ask("POST", "/gym-codes", who, {"code": code})


def test_a_code_gives_what_is_in_the_gym_and_nothing_else(server: Server):  # noqa: F811
    gym = shared_gym(server, "bruno")
    made = server.ok("POST", f"/gyms/{gym}/code", "bruno")
    # Dario is in another group, and may use it more than once, also typed by hand.
    for typed in (made["code"], made["code"].lower().replace("-", " ")):
        assert read(server, "dario", typed).json() == {
            "gym": {"name": "bruno", "stations": [], "equipment": []},
            "owner": False,
        }
    assert server.ask("GET", f"/gyms/{gym}", "dario").status_code == 404
    assert server.client.post("/api/v1/gym-codes", json={"code": made["code"]}).status_code == 401
    # A new code takes the place of the old one, and the owner can end it.
    newer = server.ok("POST", f"/gyms/{gym}/code", "bruno")["code"]
    assert read(server, "dario", made["code"]).json()["error"] == "wrong_code"
    assert read(server, "dario", newer).is_success
    server.ok("DELETE", f"/gyms/{gym}/code", "bruno")
    assert read(server, "dario", newer).status_code == 404


def test_only_the_owner_makes_a_code_and_it_ends_with_the_gym(server: Server):  # noqa: F811
    gym = shared_gym(server, "bruno")
    assert server.ask("POST", f"/gyms/{gym}/code", "carla").status_code == 403
    assert server.ask("DELETE", f"/gyms/{gym}/code", "carla").status_code == 403
    assert server.ask("POST", f"/gyms/{gym}/code", "dario").status_code == 404
    code = server.ok("POST", f"/gyms/{gym}/code", "bruno")["code"]
    doc = server.ok("GET", f"/gyms/{gym}", "bruno") | {"updated_at": LATER, "deleted_at": LATER}
    server.ok("PUT", f"/gyms/{gym}", "bruno", doc)
    assert read(server, "dario", code).status_code == 404


def test_a_code_expires_and_cannot_be_guessed(server: Server):  # noqa: F811
    code = server.ok("POST", f"/gyms/{shared_gym(server, 'bruno')}/code", "bruno")["code"]
    with server.db.connect() as c:
        c.execute("UPDATE gym_codes SET expires_at = '2026-01-01T00:00:00.000Z'")
    assert [read(server, "dario", code).status_code for _ in range(11)] == [404] * 10 + [429]


def test_a_gym_passes_to_who_accepts_it(server: Server):  # noqa: F811
    gym = shared_gym(server, "bruno")
    copy = server.ok("POST", f"/gyms/{gym}/code", "bruno")["code"]
    assert server.ask("POST", "/gym-codes/owner", "carla", {"code": copy}).status_code == 400
    assert server.ask("POST", f"/gyms/{gym}/owner-code", "carla").status_code == 403
    code = {"code": server.ok("POST", f"/gyms/{gym}/owner-code", "bruno")["code"]}
    assert read(server, "carla", copy).status_code == 404  # one code at a time
    assert server.ok("POST", "/gym-codes", "carla", code)["owner"] is True
    assert server.ok("GET", f"/gyms/{gym}", "bruno")["owner_user_id"] == server.ids["bruno"]  # only looked at
    assert server.ask("POST", "/gym-codes/owner", "bruno", code).json()["error"] == "already_owner"
    seen = server.ok("GET", "/changes", "bruno")["next"]
    assert server.ok("POST", "/gym-codes/owner", "carla", code) == {"id": gym}
    # Now it is hers to change; he still uses it, and hears of it on his devices.
    doc = server.ok("GET", f"/gyms/{gym}", "carla")
    assert (doc["owner_user_id"], doc["group_ids"]) == (server.ids["carla"], [server.groups["friends"]])
    assert [c["id"] for c in server.ok("GET", f"/changes?since={seen}", "bruno")["changes"]] == [gym]
    later = {"name": "Hers", "updated_at": "2099-01-01T00:00:00Z"}
    assert (
        server.ask("PUT", f"/gyms/{gym}", "bruno", server.ok("GET", f"/gyms/{gym}", "bruno") | later).status_code == 403
    )
    server.ok("PUT", f"/gyms/{gym}", "carla", doc | later)
    assert server.ok("GET", f"/gyms/{gym}", "bruno")["name"] == "Hers"
    assert server.ask("POST", "/gym-codes/owner", "carla", code).status_code == 404


def test_a_gym_passes_only_inside_a_group_it_is_shared_with(server: Server):  # noqa: F811
    gym = shared_gym(server, "bruno")
    code = {"code": server.ok("POST", f"/gyms/{gym}/owner-code", "bruno")["code"]}
    assert server.ask("POST", "/gym-codes/owner", "dario", code).json()["error"] == "not_shared"
    assert server.ok("GET", f"/gyms/{gym}", "bruno")["owner_user_id"] == server.ids["bruno"]
    # The refusal does not use the code up. Shared with two groups, it stays in the ones of the new owner.
    server.ok("PUT", f"/groups/{server.groups['others']}/members/{server.ids['bruno']}", "anna")
    both = [server.groups["friends"], server.groups["others"]]
    doc = server.ok("GET", f"/gyms/{gym}", "bruno") | {"group_ids": both, "updated_at": LATER}
    server.ok("PUT", f"/gyms/{gym}", "bruno", doc)
    server.ok("POST", "/gym-codes/owner", "dario", code)
    assert server.ok("GET", f"/gyms/{gym}", "dario")["group_ids"] == [server.groups["others"]]
    assert server.ask("GET", f"/gyms/{gym}", "bruno").is_success
    assert server.ask("GET", f"/gyms/{gym}", "carla").status_code == 404
