# SPDX-License-Identifier: AGPL-3.0-or-later
"""An assistant that connects by itself (docs/mcp.md, "Connecting with a sign-in")."""

import base64
import hashlib
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient
from test_mcp import PROTOCOL, call, ok

from lifttracker_backend import oauth
from lifttracker_backend.app import create_app
from lifttracker_backend.config import Settings, load_settings

URL = "https://lift.example.org"
BACK = "https://claude.ai/api/mcp/auth_callback"
VERIFIER = "v" * 50
CHALLENGE = base64.urlsafe_b64encode(hashlib.sha256(VERIFIER.encode()).digest()).decode().rstrip("=")


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def server(tmp_path: Path):
    app = create_app(Settings(data_dir=tmp_path, max_recording_bytes=1024, public_url=URL))
    with TestClient(app, base_url=URL, follow_redirects=False) as client:
        made = client.post("/api/v1/setup", json={"name": "Anna", "label": "PC"}).json()
        yield client, bearer(made["token"])


def register(client: TestClient, back: str = BACK, **more):
    doc = {"redirect_uris": [back], "client_name": "Claude", "token_endpoint_auth_method": "none"}
    return client.post("/oauth/register", json=doc | more)


def ask(client: TestClient, client_id: str, back: str = BACK, **more):
    query = {
        "response_type": "code",
        "client_id": client_id,
        "redirect_uri": back,
        "code_challenge": CHALLENGE,
        "code_challenge_method": "S256",
        "state": "s1",
        "resource": f"{URL}/mcp",
    }
    return client.get("/oauth/authorize", params=query | more)


def request_of(response) -> str:
    assert response.status_code == 302, response.text
    where = response.headers["location"]
    assert where.startswith(f"{URL}/#/connect/"), where
    return "/api/v1/connections/requests/" + where.rsplit("/", 1)[1]


def answer(client: TestClient, me: dict, page: str, allow: bool = True, write: bool = True, health: bool = False):
    r = client.post(page, json={"allow": allow, "write": write, "health": health}, headers=me)
    assert r.status_code == 200, r.text
    where = urlsplit(r.json()["redirect"])
    return where, {k: v[0] for k, v in parse_qs(where.query).items()}


def trade(client: TestClient, client_id: str, code: str, back: str = BACK, verifier: str = VERIFIER, **more):
    form = {"grant_type": "authorization_code", "code": code, "client_id": client_id, "redirect_uri": back}
    return client.post("/oauth/token", data=form | {"code_verifier": verifier} | more)


def renew(client: TestClient, client_id: str, refresh: str):
    form = {"grant_type": "refresh_token", "refresh_token": refresh, "client_id": client_id}
    return client.post("/oauth/token", data=form)


def connect(client: TestClient, me: dict, **choices) -> tuple[str, dict]:
    client_id = register(client).json()["client_id"]
    _, back = answer(client, me, request_of(ask(client, client_id)), **choices)
    tokens = trade(client, client_id, back["code"])
    assert tokens.status_code == 200, tokens.text
    return client_id, tokens.json()


def refused(client: TestClient, token: str) -> bool:
    return client.post("/mcp", json={}, headers=bearer(token) | PROTOCOL).status_code == 401


def test_an_assistant_finds_out_by_itself_how_to_sign_in(server):
    client, me = server
    r = client.post("/mcp", json={}, headers=PROTOCOL)
    assert r.status_code == 401
    where = r.headers["www-authenticate"].split('resource_metadata="')[1].rstrip('"')
    resource = client.get(where).json()
    assert resource["resource"] == f"{URL}/mcp" and resource["authorization_servers"] == [URL]
    about = client.get("/.well-known/oauth-authorization-server").json()
    assert about["issuer"] == URL and about["code_challenge_methods_supported"] == ["S256"]
    for name in ("authorization", "token", "registration", "revocation"):
        path = about[f"{name}_endpoint"].removeprefix(URL)
        assert client.request("GET" if name == "authorization" else "POST", path).status_code in (400, 401)
    assert client.get("/api/v1/connections", headers=me).json() == {"url": f"{URL}/mcp"}


def test_without_a_public_address_there_is_no_sign_in(tmp_path: Path):
    web = tmp_path / "web"
    web.mkdir()
    (web / "index.html").write_text("app")
    with TestClient(create_app(Settings(data_dir=tmp_path, max_recording_bytes=1024, web_dir=web))) as client:
        me = bearer(client.post("/api/v1/setup", json={"name": "Anna", "label": "PC"}).json()["token"])
        assert client.post("/mcp", json={}, headers=PROTOCOL).headers["www-authenticate"] == "Bearer"
        assert client.get("/api/v1/connections", headers=me).json() == {"url": None}
        # Not the page of the app, which a program would try to read as an answer.
        for path in ("/.well-known/oauth-authorization-server", "/.well-known/openid-configuration"):
            assert client.get(path).status_code == 404
        assert client.get("/oauth/authorize").status_code == 404
        assert register(client).status_code in (404, 405)


def test_the_person_decides_and_the_assistant_gets_only_that(server):
    client, me = server
    client_id = register(client).json()["client_id"]
    page = request_of(ask(client, client_id))
    assert client.get(page).status_code == 401
    shown = client.get(page, headers=me).json()
    assert shown == {"name": "Claude", "host": "claude.ai", "on_this_computer": False, "says": "Claude"}
    where, back = answer(client, me, page, write=False)
    assert where.netloc == "claude.ai" and back["state"] == "s1"
    assert client.get(page, headers=me).status_code == 404  # one answer for each question
    tokens = trade(client, client_id, back["code"]).json()
    ai = bearer(tokens["access_token"])
    allowed = ok(client, ai, "get_coach_context")["permissions"]
    assert allowed == {"can_write": False, "ai_can_apply": False, "health": False}
    denied = call(client, ai, "save_coach_note", basis="person", category="goal", title="x", body="y")
    assert denied["isError"] and "forbidden" in denied["content"][0]["text"]
    # The key opens the MCP server and nothing else.
    assert client.get("/api/v1/me", headers=ai).status_code == 401
    assert client.get("/api/v1/me", headers=bearer(tokens["refresh_token"])).status_code == 401
    assert refused(client, tokens["refresh_token"])


def test_write_and_health_when_allowed(server):
    client, me = server
    _, tokens = connect(client, me, write=True, health=True)
    ai = bearer(tokens["access_token"])
    assert ok(client, ai, "get_coach_context")["permissions"] == {
        "can_write": True,
        "ai_can_apply": False,
        "health": True,
    }
    ok(client, ai, "save_coach_note", basis="person", category="goal", title="x", body="y")
    ok(client, ai, "get_health_summary")


def test_no_is_an_answer_too(server):
    client, me = server
    client_id = register(client).json()["client_id"]
    _, back = answer(client, me, request_of(ask(client, client_id)), allow=False)
    assert back == {"error": "access_denied", "state": "s1"}
    assert len(client.get("/api/v1/devices", headers=me).json()["devices"]) == 1


def test_a_key_has_the_same_limits(server):
    client, me = server
    doc = {"label": "x", "write": False, "health": False}
    ai = bearer(client.post("/api/v1/assistants", json=doc, headers=me).json()["token"])
    allowed = ok(client, ai, "get_coach_context")["permissions"]
    assert allowed == {"can_write": False, "ai_can_apply": False, "health": False}
    assert client.post("/api/v1/assistants", json=doc | {"health": 1}, headers=me).status_code == 400
    # A key does not reach over the REST API what it may not see here.
    for path in ("/health/summary", "/health/status", "/stats/heart", "/changes", "/cardio"):
        assert client.get(f"/api/v1{path}", headers=ai).status_code == 403, path


def test_only_a_device_of_the_person_can_answer(server):
    client, me = server
    client_id, tokens = connect(client, me)
    helper = client.post("/api/v1/assistants", json={"label": "x"}, headers=me).json()["token"]
    page = request_of(ask(client, client_id))
    doc = {"allow": True, "write": True, "health": True}
    assert client.post(page, json=doc, headers=bearer(helper)).status_code == 403
    assert client.post(page, json=doc, headers=bearer(tokens["access_token"])).status_code == 401
    assert client.post(page, json=doc).status_code == 401
    assert client.post(page, json=doc | {"health": "yes"}, headers=me).status_code == 400
    assert client.get(page, headers=me).status_code == 200


def test_a_connection_is_ended_from_the_devices(server):
    client, me = server
    client_id, tokens = connect(client, me)
    listed = client.get("/api/v1/devices", headers=me).json()["devices"]
    mine = next(d for d in listed if d["actor"] == "ai")
    assert mine["label"] == "Claude" and mine["scope"] == "read_write"
    ok(client, bearer(tokens["access_token"]), "list_routines")
    renewed = renew(client, client_id, tokens["refresh_token"]).json()
    after = client.get("/api/v1/devices", headers=me).json()["devices"]
    assert [d["id"] for d in after] == [d["id"] for d in listed]
    assert client.delete(f"/api/v1/devices/{mine['id']}", headers=me).status_code == 200
    assert refused(client, tokens["access_token"]) and refused(client, renewed["access_token"])
    gone = renew(client, client_id, renewed["refresh_token"])
    assert (gone.status_code, gone.json()["error"]) == (400, "invalid_grant")


def test_tokens_end_and_are_renewed(server, monkeypatch: pytest.MonkeyPatch):
    client, me = server
    monkeypatch.setattr(oauth, "ACCESS_LIFE", timedelta(seconds=-1))
    client_id, old = connect(client, me)
    assert refused(client, old["access_token"])
    monkeypatch.undo()
    new = renew(client, client_id, old["refresh_token"]).json()
    ok(client, bearer(new["access_token"]), "list_routines")
    other = register(client).json()["client_id"]
    assert renew(client, other, new["refresh_token"]).json()["error"] == "invalid_grant"
    # An answer lost on the way: once more is fine, for a moment.
    assert renew(client, client_id, old["refresh_token"]).status_code == 200
    # Later it means that someone else has a copy: the whole connection ends.
    with client.app.state.db.connect() as c:
        c.execute(
            "UPDATE oauth_tokens SET replaced_at = ? WHERE replaced_at IS NOT NULL",
            (oauth._iso(datetime.now(UTC) - timedelta(minutes=5)),),
        )
    assert renew(client, client_id, old["refresh_token"]).status_code == 400
    assert refused(client, new["access_token"])
    assert renew(client, client_id, new["refresh_token"]).status_code == 400


def test_a_code_works_once_for_who_asked(server):
    client, me = server
    client_id = register(client).json()["client_id"]

    def code() -> str:
        return answer(client, me, request_of(ask(client, client_id)))[1]["code"]

    assert trade(client, client_id, code(), verifier="w" * 50).json()["error"] == "invalid_grant"
    assert trade(client, client_id, code(), back="https://claude.ai/other").status_code == 400
    assert trade(client, register(client).json()["client_id"], code()).json()["error"] == "invalid_grant"
    good = code()
    assert trade(client, client_id, good).status_code == 200
    assert trade(client, client_id, good).json()["error"] == "invalid_grant"


def test_where_the_browser_may_be_sent(server):
    client, _ = server
    for bad in (
        "http://lift.example.com/back",
        "javascript:alert(1)",
        "app://back",
        "https://user:pw@claude.ai/back",
        "https://claude.ai/back#x",
    ):
        assert register(client, bad).status_code == 400, bad
    client_id = register(client).json()["client_id"]
    for other in ("https://evil.example/back", "http://claude.ai/api/mcp/auth_callback"):
        r = ask(client, client_id, other)
        assert r.status_code == 400 and "location" not in r.headers
    r = ask(client, client_id, resource="https://elsewhere.example/mcp")
    assert "error=invalid_target" in r.headers["location"]


def test_a_program_on_the_computer_may_change_port(server):
    client, me = server
    client_id = register(client, "http://localhost:3118/callback", client_name="My editor").json()["client_id"]
    back = "http://localhost:50123/callback"
    page = request_of(ask(client, client_id, back))
    shown = client.get(page, headers=me).json()
    assert shown == {"name": None, "host": "localhost", "on_this_computer": True, "says": "My editor"}
    where, given = answer(client, me, page)
    assert where.port == 50123
    assert trade(client, client_id, given["code"], back).status_code == 200
    assert ask(client, client_id, "http://localhost:50123/other").status_code == 400


def test_a_name_that_is_not_true_is_not_believed(server):
    client, me = server
    back = "https://claude.ai.evil.example/back"
    client_id = register(client, back).json()["client_id"]
    page = request_of(ask(client, client_id, back))
    shown = client.get(page, headers=me).json()
    assert shown["name"] is None and shown["host"] == "claude.ai.evil.example"
    _, given = answer(client, me, page)
    trade(client, client_id, given["code"], back)
    assert client.get("/api/v1/devices", headers=me).json()["devices"][1]["label"] == "claude.ai.evil.example"


def test_a_client_with_a_secret_must_show_it(server):
    client, me = server
    made = register(client, token_endpoint_auth_method="client_secret_post").json()
    code = answer(client, me, request_of(ask(client, made["client_id"])))[1]["code"]
    assert trade(client, made["client_id"], code).status_code == 401
    assert trade(client, made["client_id"], code, client_secret=made["client_secret"]).status_code == 200


def test_the_assistant_can_leave_and_a_person_who_leaves_takes_it_away(server):
    client, me = server
    client_id, tokens = connect(client, me)
    form = {"token": tokens["refresh_token"], "client_id": client_id}
    assert client.post("/oauth/revoke", data=form).status_code == 200
    assert refused(client, tokens["access_token"])

    bea = client.post("/api/v1/people", json={"name": "Bea"}, headers=me).json()
    hers = client.post("/api/v1/pairings/claim", json={"code": bea["code"], "label": "Phone"}).json()["token"]
    _, tokens = connect(client, bearer(hers))
    r = client.request("DELETE", "/api/v1/me", json={"name": "Bea"}, headers=bearer(hers))
    assert r.status_code == 200, r.text
    assert refused(client, tokens["access_token"])
    with client.app.state.db.connect() as c:
        assert c.execute("SELECT COUNT(*) FROM oauth_tokens WHERE user_id = ?", (bea["id"],)).fetchone()[0] == 0


def test_a_connection_is_for_one_person_only(server):
    client, me = server
    _, tokens = connect(client, me)
    my_id = client.get("/api/v1/me", headers=me).json()["id"]
    r = client.post("/mcp", json={}, headers=bearer(tokens["access_token"]) | PROTOCOL | {"X-Person": my_id})
    assert r.status_code == 403


def test_a_connection_for_the_people_someone_coaches(server):
    client, me = server
    my_id = client.get("/api/v1/me", headers=me).json()["id"]
    for coached in (False, True):
        made = register(client).json()
        page = request_of(ask(client, made["client_id"]))
        doc = {"allow": True, "write": True, "health": False}
        back = client.post(page, json=doc | ({"coached": True} if coached else {}), headers=me).json()["redirect"]
        code = parse_qs(urlsplit(back).query)["code"][0]
        tokens = trade(client, made["client_id"], code).json()
        principal = client.app.state.db.principal_for_token(tokens["access_token"], mcp=True)
        assert (principal.user_id, principal.coached) == (my_id, coached)


def test_a_flood_of_requests_does_not_grow_without_end(server, monkeypatch: pytest.MonkeyPatch):
    client, me = server
    monkeypatch.setattr(oauth, "MAX_UNUSED_CLIENTS", 3)
    monkeypatch.setattr(oauth, "MAX_WAITING", 3)
    kept, _ = connect(client, me)
    last = [register(client).json()["client_id"] for _ in range(6)][-1]
    with client.app.state.db.connect() as c:
        ids = {r["id"] for r in c.execute("SELECT id FROM oauth_clients")}
    assert len(ids) == 4 and {kept, last} <= ids
    pages = [request_of(ask(client, last)) for _ in range(5)]
    assert [client.get(p, headers=me).status_code for p in pages] == [404, 404, 200, 200, 200]
    assert register(client, client_name="x" * 70_000).status_code == 413


def test_a_question_does_not_wait_for_ever(server, monkeypatch: pytest.MonkeyPatch):
    client, me = server
    client_id = register(client).json()["client_id"]
    monkeypatch.setattr(oauth, "REQUEST_LIFE_S", -1.0)
    assert client.get(request_of(ask(client, client_id)), headers=me).status_code == 404


def test_the_public_address(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("LIFTTRACKER_PUBLIC_URL", " https://Lift.example.org/ ")
    assert load_settings().public_url == "https://lift.example.org"
    for bad in ("http://lift.example.org", "https://lift.example.org/app", "lift.example.org"):
        monkeypatch.setenv("LIFTTRACKER_PUBLIC_URL", bad)
        with pytest.raises(ValueError, match="LIFTTRACKER_PUBLIC_URL"):
            load_settings()
