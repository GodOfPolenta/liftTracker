# SPDX-License-Identifier: AGPL-3.0-or-later
import json
import logging
import threading
from dataclasses import replace
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest
from fastapi.testclient import TestClient
from test_hub import env  # noqa: F401

from lifttracker_backend import events
from lifttracker_backend.app import create_app
from lifttracker_backend.config import load_settings

URL = "/api/v1/events"
OPENED = {"event": "treadmill.opened"}


@pytest.fixture
def listener():
    received = []

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = self.rfile.read(int(self.headers["Content-Length"]))
            received.append((self.path, self.headers["Content-Type"], json.loads(body)))
            self.send_response(500 if self.path == "/broken-secret" else 200)
            self.end_headers()

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}", received
    server.shutdown()
    server.server_close()


def with_webhook(tmp_path, monkeypatch, url: str | None) -> TestClient:
    monkeypatch.setenv("LIFTTRACKER_DATA_DIR", str(tmp_path))
    return TestClient(create_app(replace(load_settings(), web_dir=None, webhook_url=url)))


def test_without_a_webhook_events_are_accepted_and_dropped(env):  # noqa: F811
    client, h, _ = env
    answer = client.post(URL, json=OPENED, headers=h["alice"])
    assert answer.status_code == 202 and answer.json() == {"forwarding": False}


def test_only_the_users_own_writing_token_and_known_names(env):  # noqa: F811
    client, h, _ = env
    assert client.post(URL, json=OPENED).status_code == 401
    assert client.post(URL, json=OPENED, headers=h["viewer"]).status_code == 403
    assert client.post(URL, json=OPENED, headers=h["coach"]).status_code == 403
    for body in ({"event": "treadmill.start"}, {"event": ["treadmill.opened"]}, {}, [], "x"):
        assert client.post(URL, json=body, headers=h["alice"]).status_code == 400
    assert client.post(URL, content=b"{", headers=h["alice"]).status_code == 400


def test_an_event_reaches_the_webhook(tmp_path, monkeypatch, listener):
    address, received = listener
    client = with_webhook(tmp_path, monkeypatch, address + "/hook")
    token = client.app.state.db.create_token(client.app.state.db.create_user("alice"), "phone")
    answer = client.post(URL, json=OPENED, headers={"Authorization": f"Bearer {token}"})
    assert answer.json() == {"forwarding": True}
    [(path, content_type, body)] = received
    assert path == "/hook" and content_type == "application/json"
    assert body.pop("at") and body == {"event": "treadmill.opened", "user": "alice"}


def test_a_failure_is_logged_without_the_address(listener, caplog):
    address, received = listener
    with caplog.at_level(logging.WARNING, logger="uvicorn.error"):
        events.deliver(address + "/broken-secret", {"event": "workout.started"})
        events.deliver("http://127.0.0.1:1/secret", {"event": "workout.ended"})
        events.deliver("http://bad host/secret", {"event": "workout.ended"})
    assert len(received) == 1 and len(caplog.records) == 3
    assert "500" in caplog.text and "ConnectionRefusedError" in caplog.text and "secret" not in caplog.text


def test_the_address_must_be_http(monkeypatch):
    monkeypatch.setenv("LIFTTRACKER_WEBHOOK_URL", "file:///etc/passwd")
    with pytest.raises(ValueError, match="http"):
        load_settings()
    monkeypatch.setenv("LIFTTRACKER_WEBHOOK_URL", " http://ha.example/hook ")
    settings = load_settings()
    assert settings.webhook_url == "http://ha.example/hook" and "hook" not in repr(settings)
    monkeypatch.setenv("LIFTTRACKER_WEBHOOK_URL", "")
    assert load_settings().webhook_url is None
