# SPDX-License-Identifier: AGPL-3.0-or-later
"""Copies what a person shares with friends to their profile on another server, and shows the friends they have
there (docs/api.md, "Copy to another server"; ADR 0026). This server opens every connection."""

import http.client
import json
import logging
import re
import threading
from collections.abc import Awaitable, Callable, Iterator
from contextlib import contextmanager
from typing import Annotated, Any, NamedTuple
from urllib.parse import quote, urlsplit

from fastapi import Depends, FastAPI, Request
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from .coaching import CHOICES, PERSON_HEADER, allowed, shown_workout
from .db import FRIEND, OWN, Database, Principal, now_iso
from .store import StoreError, parse_time

#: Marks a copy, so that a profile that sends copies never takes any: two servers would never stop.
COPY_HEADER = "x-copy"
EVERY_S = 60
TIMEOUT_S = 20
PAGE = 50
MAX_ANSWER = 64 * 1024
MAX_READ = 20 * 1024 * 1024
MAX_IDLE = 6
MAX_RECEIVED = 30
#: Friends of the other server are named with this before their id, which may look like one of ours.
AWAY = "away:"
_AWAY_ID = re.compile(r"away:([0-9a-f-]{36})")
_PLAIN_PATH = re.compile(r"/[A-Za-z0-9/_-]+")

#: What goes out and where it is stored over there. Health data and measurements are not here on purpose.
PATHS = {
    "workout": "workouts",
    "routine": "routines",
    "folder": "folders",
    "exercise": "exercises",
    "gym": "gyms",
    "cardio": "cardio",
}
#: What the other server decides by itself.
LOCAL = {"routine": {"revision", "received"}, "gym": {"shared", "others_can_edit", "group_ids", "owner_user_id"}}

log = logging.getLogger("uvicorn.error")


def _last(value: Any) -> dict[str, Any] | None:
    """What a friend did last, as the other server says it: only what our pages know how to show."""
    if not isinstance(value, dict) or not isinstance(value.get("name"), str):
        return None
    try:
        parse_time(value.get("started_at"))
    except StoreError:
        return None
    sets, exercise, kind = value.get("sets_per_muscle"), value.get("exercise"), value.get("kind")
    shown = exercise if isinstance(exercise, dict) and isinstance(exercise.get("name"), str) else None
    return {
        "name": value["name"][:200],
        "started_at": value["started_at"],
        "kind": kind[:40] if isinstance(kind, str) else None,
        "sets_per_muscle": {
            k[:40]: v
            for k, v in (sets if isinstance(sets, dict) else {}).items()
            if isinstance(v, int | float) and not isinstance(v, bool)
        },
        "exercise": shown
        and {k: v[:200] if isinstance(v := shown.get(k), str) else None for k in ("name", "name_it", "source_ref")},
    }


class Unreachable(Exception):
    """No answer, or not the answer of a liftTracker server: worth trying again later."""


class Answer(NamedTuple):
    status: int
    body: dict[str, Any]


class Remote:
    """The other server. Redirects are not followed; whatever it answers is only ever data."""

    def __init__(self, url: str, token: str | None = None) -> None:
        self._parts = urlsplit(url)
        self._token = token
        self._connection: http.client.HTTPConnection | None = None

    def send(self, method: str, path: str, doc: Any) -> Answer:
        headers = {"Content-Type": "application/json", COPY_HEADER: "1"}
        return self._ask(method, path, headers, json.dumps(doc, ensure_ascii=False).encode(), MAX_ANSWER)

    def read(self, path: str, person: str | None = None) -> Answer:
        headers = {PERSON_HEADER: person} if person else {}
        used = self._connection is not None
        try:
            return self._ask("GET", path, headers, None, MAX_READ)
        except Unreachable:
            if not used:
                raise
        # The other side closes a connection that has been quiet for a while.
        return self._ask("GET", path, headers, None, MAX_READ)

    def _ask(self, method: str, path: str, headers: dict[str, str], data: bytes | None, limit: int) -> Answer:
        headers["User-Agent"] = "liftTracker"
        if self._token:
            headers["Authorization"] = f"Bearer {self._token}"
        try:
            if self._connection is None:
                kind = http.client.HTTPSConnection if self._parts.scheme == "https" else http.client.HTTPConnection
                self._connection = kind(self._parts.netloc, timeout=TIMEOUT_S)
            target = f"{self._parts.path.rstrip('/')}/api/v1{path}"
            self._connection.request(method, target, data, headers)
            response = self._connection.getresponse()
            raw = response.read(limit + 1)
            body = json.loads(raw)
        except (OSError, http.client.HTTPException, ValueError, RecursionError) as e:
            self.close()
            raise Unreachable(type(e).__name__) from e
        if len(raw) > limit or not isinstance(body, dict):
            self.close()
            raise Unreachable("not a liftTracker server")
        return Answer(response.status, body)

    def close(self) -> None:
        if self._connection is not None:
            self._connection.close()
            self._connection = None


def outgoing(kind: str, doc: dict[str, Any]) -> dict[str, Any] | None:
    """The document as the other server gets it, or None when it has to wait."""
    if kind != "workout":
        return {k: v for k, v in doc.items() if k not in LOCAL.get(kind, ())}
    if doc.get("deleted_at"):
        # Over there nothing of it must stay.
        kept = ("schema", "id", "started_at", "ended_at", "updated_at", "deleted_at")
        return {**{k: doc[k] for k in kept if k in doc}, "name": "", "exercises": [], "heart_rate": None}
    if not doc.get("ended_at"):
        return None
    # Whole, but for how the person felt: what friends see of it is chosen over there.
    everything = Principal("", "", "read", "friend", FRIEND, sees=frozenset(CHOICES))
    return {**shown_workout(everything, doc), "recordings": []}


NOT_SHARED = Answer(403, {"error": "not_shared", "message": "this person does not share anything with you"})


class Copier:
    def __init__(self, db: Database, url: str) -> None:
        self._db = db
        self._url = url
        self._stop = threading.Event()
        self._wake = threading.Event()
        self._idle: list[tuple[str, Remote]] = []
        self._lock = threading.Lock()

    def connect(self, user_id: str, code: str, label: str) -> str | None:
        """Uses a pairing code of the other server. Returns the error code, None when connected."""
        remote = Remote(self._url)
        try:
            answer = remote.send("POST", "/pairings/claim", {"code": code, "label": label})
        except Unreachable:
            return "unreachable"
        finally:
            remote.close()
        if answer.status != 200:
            error = answer.body.get("error")
            return error if error in ("wrong_code", "too_many_attempts") else "unreachable"
        user = answer.body.get("user")
        token, name = answer.body.get("token"), user.get("name") if isinstance(user, dict) else None
        if not isinstance(token, str) or not token.isascii() or not token.isprintable() or not isinstance(name, str):
            return "unreachable"
        with self._db.connect() as c:
            last = c.execute("SELECT value FROM meta WHERE key = 'seq'").fetchone()
            c.execute(
                "INSERT OR REPLACE INTO copies (user_id, token, name, since_seq, done_seq) VALUES (?, ?, ?, ?, 0)",
                (user_id, token, name[:60], last["value"] if last else 0),
            )
        self._wake.set()
        return None

    def state(self, user_id: str) -> dict[str, Any]:
        with self._db.connect() as c:
            row = c.execute("SELECT name, copied_at, problem FROM copies WHERE user_id = ?", (user_id,)).fetchone()
        return {"server": self._url, "connected": dict(row) if row else None}

    # Reading: the friends the person has over there.

    @contextmanager
    def _remote(self, token: str) -> Iterator[Remote]:
        """A connection to the other server, open already if there is one: a page asks many things in a row."""
        with self._lock:
            place = next((i for i, (t, _) in enumerate(self._idle) if t == token), None)
            remote = Remote(self._url, token) if place is None else self._idle.pop(place)[1]
        try:
            yield remote
        finally:
            with self._lock:
                self._idle.append((token, remote))
                extra = self._idle.pop(0)[1] if len(self._idle) > MAX_IDLE else None
            if extra:
                extra.close()

    def read(self, user_id: str, path: str, person: str | None = None) -> Answer:
        """Asks the other server in the place of the user; without a connection there is nobody to show."""
        with self._db.connect() as c:
            row = c.execute("SELECT token, problem FROM copies WHERE user_id = ?", (user_id,)).fetchone()
        if row is None or row["problem"] == "disconnected":
            return NOT_SHARED
        with self._remote(row["token"]) as remote:
            answer = remote.read(path, person)
        # Refused there is not refused here: a 401 would tell the app that its own token is wrong.
        return NOT_SHARED if answer.status == 401 else answer

    def friends(self, user_id: str) -> list[dict[str, Any]]:
        answer = self.read(user_id, "/me/groups")
        found = answer.body.get("friends") if answer.status == 200 else None
        return [
            {"id": AWAY + f["id"], "name": f["name"][:60], "last": _last(f.get("last"))}
            for f in (found if isinstance(found, list) else [])
            if isinstance(f, dict)
            and isinstance(f.get("name"), str)
            and isinstance(f.get("id"), str)
            and _AWAY_ID.fullmatch(AWAY + f["id"])
        ]

    def _write(self, user_id: str, method: str, path: str, doc: Any) -> Answer:
        """One of the few things written over there that are not copies: what the person does with their friends."""
        with self._db.connect() as c:
            row = c.execute("SELECT token, problem FROM copies WHERE user_id = ?", (user_id,)).fetchone()
        if row is None or row["problem"] == "disconnected":
            return NOT_SHARED
        remote = Remote(self._url, row["token"])
        try:
            answer = remote.send(method, path, doc)
        finally:
            remote.close()
        return NOT_SHARED if answer.status == 401 else answer

    def send_routine(self, user_id: str, person: str, doc: dict[str, Any]) -> Answer:
        named = _AWAY_ID.fullmatch(person)
        return self._write(user_id, "POST", f"/friends/{named[1]}/routines", doc) if named else NOT_SHARED

    def received(self, user_id: str) -> list[dict[str, Any]]:
        """Routines that friends sent to the profile over there. The app reads their content with care."""
        answer = self.read(user_id, "/me/received")
        found = answer.body.get("routines") if answer.status == 200 else None
        return [
            {
                "id": AWAY + r["id"],
                "from": {"id": AWAY + sender["id"], "name": sender["name"][:60]},
                "sent_at": r["sent_at"],
                "routine": r["routine"],
            }
            for r in (found if isinstance(found, list) else [])[:MAX_RECEIVED]
            if isinstance(r, dict)
            and isinstance(r.get("routine"), dict)
            and isinstance(r.get("sent_at"), str)
            and isinstance(r.get("id"), str)
            and _AWAY_ID.fullmatch(AWAY + r["id"])
            and isinstance(sender := r.get("from"), dict)
            and isinstance(sender.get("name"), str)
            and isinstance(sender.get("id"), str)
            and _AWAY_ID.fullmatch(AWAY + sender["id"])
        ]

    def received_done(self, user_id: str, sent_id: str) -> bool:
        named = _AWAY_ID.fullmatch(sent_id)
        return named is not None and self._write(user_id, "DELETE", f"/me/received/{named[1]}", {}).status == 200

    def feedback_done(self, user_id: str, feedback_id: str) -> bool:
        """Takes feedback off the list over there."""
        named = _AWAY_ID.fullmatch(feedback_id)
        with self._db.connect() as c:
            row = c.execute("SELECT token FROM copies WHERE user_id = ?", (user_id,)).fetchone()
        if named is None or row is None:
            return False
        remote = Remote(self._url, row["token"])
        try:
            return remote.send("PUT", f"/feedback/{named[1]}", {"done": True}).status == 200
        finally:
            remote.close()

    # The copies, in a thread of their own.

    def run(self) -> None:
        while not self._stop.is_set():
            try:
                self.copy_all()
            except Exception:  # a thread that ends would end the copies, without a word
                log.exception("copy: failed, trying again in a minute")
            self._wake.wait(EVERY_S)
            self._wake.clear()

    def stop(self) -> None:
        self._stop.set()
        self._wake.set()

    def copy_all(self) -> None:
        with self._db.connect() as c:
            query = "SELECT user_id, token FROM copies WHERE problem IS NULL OR problem = 'unreachable'"
            waiting = c.execute(query).fetchall()
        for row in waiting:
            remote = Remote(self._url, row["token"])
            try:
                problem = self._copy(remote, row["user_id"], row["token"])
            except Unreachable:
                problem = "unreachable"
            finally:
                remote.close()
            if self._stop.is_set():
                return
            with self._db.connect() as c:
                c.execute(
                    "UPDATE copies SET problem = ?, copied_at = CASE WHEN ? IS NULL THEN ? ELSE copied_at END "
                    "WHERE user_id = ? AND token = ?",
                    (problem, problem, now_iso(), row["user_id"], row["token"]),
                )

    def _copy(self, remote: Remote, user_id: str, token: str) -> str | None:
        """Sends all that changed since the last time. Returns the problem that ends the copies, if any."""
        while True:
            with self._db.connect() as c:
                place = c.execute(
                    "SELECT since_seq, done_seq FROM copies WHERE user_id = ? AND token = ?", (user_id, token)
                ).fetchone()
                if place is None:
                    return None
                kinds = [k for k in PATHS if k != "workout"]
                rows = c.execute(
                    "SELECT seq, 'workout' AS kind, id, document FROM workouts WHERE user_id = ? AND seq > ? "  # noqa: S608
                    "UNION ALL SELECT seq, kind, id, document FROM docs WHERE user_id = ? AND seq > ? "
                    f"AND kind IN ({','.join('?' * len(kinds))}) ORDER BY seq LIMIT ?",
                    (user_id, place["done_seq"], user_id, place["done_seq"], *kinds, PAGE),
                ).fetchall()
            for row in rows:
                if self._stop.is_set():
                    return None
                doc = json.loads(row["document"])
                # What was deleted before the copies began was never there.
                old = doc.get("deleted_at") and row["seq"] <= place["since_seq"]
                sent = None if old else outgoing(row["kind"], doc)
                if sent is not None:
                    problem = self._send(remote, f"/{PATHS[row['kind']]}/{row['id']}", sent)
                    if problem:
                        return problem
                with self._db.connect() as c:
                    done = c.execute(
                        "UPDATE copies SET done_seq = ? WHERE user_id = ? AND token = ?", (row["seq"], user_id, token)
                    )
                    if done.rowcount == 0:  # disconnected in the meantime
                        return None
            if len(rows) < PAGE:
                return None

    @staticmethod
    def _send(remote: Remote, path: str, doc: dict[str, Any]) -> str | None:
        status, body = remote.send("PUT", path, doc)
        error = body.get("error")
        if status == 401:
            return "disconnected"
        if error == "sends_copies":
            return "sends_copies"
        if status == 200 or (400 <= status < 500 and status not in (408, 429) and isinstance(error, str)):
            # A document refused, for example because the copy was changed there later, does not stop the others.
            return None
        raise Unreachable(str(status))


def add_copy_routes(
    app: FastAPI,
    db: Database,
    copier: Copier | None,
    own: Any,
    body: Callable[[Request], Awaitable[dict[str, Any]]],
    api_error: type[Exception],
) -> None:
    Own = Annotated[Principal, Depends(own)]

    @app.get("/api/v1/me/copy")
    def copy_state(who: Own) -> dict[str, Any]:
        return copier.state(who.user_id) if copier else {"server": None, "connected": None}

    @app.get("/api/v1/me/copy/friends")
    def friends_there(who: Own) -> dict[str, Any]:
        try:
            return {"friends": copier.friends(who.user_id) if copier else []}
        except Unreachable as e:
            raise api_error(502, "unreachable", "the other server does not answer") from e

    @app.put("/api/v1/me/copy")
    async def connect_copy(request: Request, who: Own) -> dict[str, Any]:
        doc = await body(request)
        if copier is None:
            raise api_error(409, "copy_off", "this server does not send copies")
        code, label = doc.get("code"), doc.get("label")
        if not isinstance(code, str) or not isinstance(label, str):
            raise api_error(400, "invalid_document", "code and label are required")
        problem = await run_in_threadpool(copier.connect, who.user_id, code[:40], label[:60])
        if problem:
            status = {"wrong_code": 404, "too_many_attempts": 429}.get(problem, 502)
            raise api_error(status, problem, "the other server did not accept the connection")
        return copier.state(who.user_id)

    @app.delete("/api/v1/me/copy")
    def end_copy(who: Own) -> dict[str, Any]:
        # Also on a server where copies are now off: the key to the other one must not stay here.
        with db.connect() as c:
            c.execute("DELETE FROM copies WHERE user_id = ?", (who.user_id,))
        return copy_state(who)


def sends_copies(db: Database, user_id: str) -> bool:
    with db.connect() as c:
        return c.execute("SELECT 1 FROM copies WHERE user_id = ?", (user_id,)).fetchone() is not None


class AwayMiddleware:
    """Answers what is asked about a friend of the other server with what that server says, and only reads there."""

    def __init__(self, app: ASGIApp, db: Database, copier: Copier | None) -> None:
        self.app = app
        self._db = db
        self._copier = copier

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        person = Headers(scope=scope).get(PERSON_HEADER, "") if scope["type"] == "http" else ""
        if not person.startswith(AWAY) or not scope["path"].startswith("/api/"):
            await self.app(scope, receive, send)
            return
        answer = await run_in_threadpool(self._answer, scope, person)
        await JSONResponse(answer.body, status_code=answer.status)(scope, receive, send)

    def _answer(self, scope: Scope, person: str) -> Answer:
        scheme, _, token = Headers(scope=scope).get("authorization", "").partition(" ")
        who = self._db.principal_for_token(token.strip()) if scheme.lower() == "bearer" and token else None
        if who is None:
            return Answer(401, {"error": "unauthorized", "message": "unknown or revoked token"})
        named = _AWAY_ID.fullmatch(person)
        # Like for a friend of this server, an assistant has no way in.
        if self._copier is None or named is None or who.actor != "user" or who.level != OWN:
            return NOT_SHARED
        path = scope["path"]
        if not (allowed(scope["method"], path, FRIEND) and _PLAIN_PATH.fullmatch(path)):
            return Answer(403, {"error": "forbidden", "message": "this cannot be done for someone else"})
        query = quote(scope["query_string"], safe="=&%+")
        rest = path.removeprefix("/api/v1") + (f"?{query}" if query else "")
        try:
            return self._copier.read(who.user_id, rest, named[1])
        except Unreachable:
            return Answer(502, {"error": "unreachable", "message": "the other server does not answer"})
