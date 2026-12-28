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
        assert read(server, "dario", typed).json() == {"gym": {"name": "bruno", "stations": [], "equipment": []}}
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
