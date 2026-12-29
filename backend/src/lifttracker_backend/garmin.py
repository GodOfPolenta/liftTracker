# SPDX-License-Identifier: AGPL-3.0-or-later
"""The workout in progress on a Garmin watch, through the server (docs/garmin.md, "Through the server"; ADR 0036).

The page owns the workout. This keeps its last snapshot for the watch, and what the watch sends for the page, and
translates between the two forms: the same as `android/core`, package `garmin`, tested on the same example files."""

import itertools
import json
import re
import zlib
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any
from urllib.parse import parse_qs

from fastapi import Depends, FastAPI, Request
from fastapi.responses import HTMLResponse, Response

from .codes import Attempts, clean_code
from .db import OWN, WATCH_ID_LENGTH, Database, Principal, hash_token, now_iso

SNAPSHOT = "lifttracker.watch/1"
EVENTS = "lifttracker.watch-events/1"
HEART = "lifttracker.watch-heart/1"
KEY_HEADER = "x-lifttracker-key"
MAX_BODY = 64 * 1024
MAX_SNAPSHOT = 1024 * 1024
MAX_EVENTS = 20
MAX_HEART_SAMPLES = 60
#: Far beyond any date, and small enough to count in milliseconds.
MAX_TIME_S = 100_000_000_000
MAX_INT = 2**31 - 1

#: A snapshot that nobody refreshed for this long is of a workout that was left.
SNAPSHOT_KEPT = timedelta(hours=12)
#: What a page never took.
MESSAGES_KEPT = timedelta(days=7)

TYPES = {"d": "done", "u": "undo", "s": "start"}
#: Nothing in it needs to be decoded in a query.
ADDRESS_RE = re.compile(r"^https://([A-Za-z0-9._:/-]{1,200})$")


def _ago(time: timedelta) -> str:
    return (datetime.now(UTC) - time).strftime("%Y-%m-%dT%H:%M:%S.000Z")


# From the watch.


def _whole(value: Any, low: int, high: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
        raise ValueError("number")
    return value


def _text(value: Any) -> str:
    if not isinstance(value, str) or not 0 < len(value) <= 100:
        raise ValueError("text")
    return value


def _event(row: Any) -> dict[str, Any]:
    """`[seq, type, workout, set, at, load, reps, held]`, as in docs/watch-protocol.md."""
    if not isinstance(row, list) or len(row) != 8:
        raise ValueError("event")
    seq, kind, workout, of, at, load, reps, held = row
    if not isinstance(kind, str) or kind not in TYPES:
        raise ValueError("type")
    event = {
        "seq": _whole(seq, 1, MAX_INT),
        "workout": _text(workout),
        "set": _text(of),
        "type": TYPES[kind],
        "at_ms": _whole(at, 1, MAX_TIME_S) * 1000,
    }
    load, reps, held = (_whole(v, -1, MAX_INT) for v in (load, reps, held))
    if kind == "d":
        event["load"] = None if load < 0 else load // 1000 if load % 1000 == 0 else load / 1000
        event["reps"] = None if reps < 0 else reps
        if held >= 0:
            event["duration_s"] = held
    return event


def _rises(values: list[int]) -> bool:
    return all(a < b for a, b in itertools.pairwise(values))


def read_request(raw: bytes) -> tuple[int, list[dict[str, Any]], str, list[tuple[int, int]]]:
    """The `v` of the last answer, the events, and workout and samples of the heart rate. ValueError if malformed."""
    try:
        doc = json.loads(raw)
    except RecursionError as e:
        raise ValueError("nested") from e
    if not isinstance(doc, dict):
        raise ValueError("body")
    v = _whole(doc.get("v"), 0, MAX_INT)
    rows, beats = doc.get("e", []), doc.get("h", [])
    if not isinstance(rows, list) or len(rows) > MAX_EVENTS:
        raise ValueError("e")
    events = [_event(row) for row in rows]
    if not isinstance(beats, list) or len(beats) % 2 or len(beats) > 2 * MAX_HEART_SAMPLES:
        raise ValueError("h")
    times = [_whole(t, 1, MAX_TIME_S) for t in beats[::2]]
    samples = list(zip(times, (_whole(b, 1, 299) for b in beats[1::2]), strict=True))
    if not _rises([e["seq"] for e in events]) or not _rises(times):
        raise ValueError("order")
    return v, events, _text(doc.get("hw")) if samples else "", samples


# To the watch.


def _plain(value: Any) -> str:
    """En and em dash are not in every font of these watches."""
    return str(value or "").replace("\u2013", "-").replace("\u2014", "-")


def _scaled(value: Any, by: float) -> int:
    return -1 if value is None else int(value * by + 0.5)


def _flags(*flags: Any) -> int:
    return sum(1 << bit for bit, on in enumerate(flags) if on)


def _or_none(value: Any) -> int:
    return -1 if value is None else int(value)


def _workout(w: dict[str, Any]) -> dict[str, Any]:
    lists = w["loads"]
    return {
        "i": w["id"],
        "n": _plain(w["name"]),
        "r": _scaled(w.get("rest_end_ms"), 0.001),
        "l": [[_scaled(load, 1000) for load in loads] for loads in lists],
        "x": [
            [
                _plain(e["name"]),
                _flags(e.get("weighted"), e.get("count") is False, e.get("timed")),
                _plain(e["load_label"]),
                _plain(e["reps_label"]),
                e["loads"] if e.get("loads") in range(len(lists)) else -1,
                _plain(e.get("group")),
            ]
            for e in w["exercises"]
        ],
        "s": [
            [
                s["id"],
                s["ex"],
                _plain(s["label"]),
                _plain(s["type"]),
                _plain(s.get("target")),
                _scaled(s.get("load"), 1000),
                _or_none(s.get("reps")),
                s["rest_s"],
                1 if s["done"] else 0,
                _flags(s.get("reps_follow"), s.get("recording")),
                _or_none(s.get("goal_s")),
                _scaled(s.get("started_ms"), 0.001),
            ]
            for s in w["sets"]
        ],
    }


def _compact(doc: Any) -> str:
    return json.dumps(doc, ensure_ascii=False, separators=(",", ":"))


def answer(snapshot: dict[str, Any] | None, watch: str, v: int, stored: dict[str, int] | None = None) -> str:
    """The body for the watch that holds the answer `v`; `stored` stands beside its `v`."""
    snapshot = snapshot or {}
    rest: dict[str, Any] = {
        "a": (snapshot.get("acks") or {}).get(watch, 0),
        "h": (snapshot.get("heart_acks") or {}).get(watch, 0),
    }
    if snapshot.get("workout"):
        rest["w"] = _workout(snapshot["workout"])
    now = max(1, zlib.crc32(_compact(rest).encode()) & 0x7FFFFFFF)
    return _compact({"v": now, **(stored or {}), **({} if now == v else rest)})


def read_snapshot(raw: bytes) -> dict[str, Any]:
    """The snapshot of the page. ValueError when the watch could not be answered from it."""
    if len(raw) > MAX_SNAPSHOT:
        raise ValueError("too long")
    try:
        doc = json.loads(raw)
        if doc["schema"] != SNAPSHOT:
            raise ValueError("schema")
        for name in ("acks", "heart_acks"):
            for ack in (doc.get(name) or {}).values():
                _whole(ack, 0, MAX_TIME_S)
        if doc["workout"] is not None:
            _text(doc["workout"]["id"])
            answer(doc, "", 0)
    except (KeyError, IndexError, TypeError, AttributeError, OverflowError, RecursionError) as e:
        raise ValueError("not a snapshot") from e
    return doc


class GarminLink:
    """Where the page and the watch meet."""

    def __init__(self, db: Database) -> None:
        self._db = db

    def ask(self, user_id: str, watch: str, raw: bytes) -> str:
        """Keeps what the watch sends and answers it. ValueError when the body is malformed."""
        v, events, heart_of, samples = read_request(raw)
        now = now_iso()
        with self._db.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            c.execute("INSERT OR IGNORE INTO garmin_watches (watch, user_id) VALUES (?, ?)", (watch, user_id))
            row = c.execute("SELECT seq, heart_at FROM garmin_watches WHERE watch = ?", (watch,)).fetchone()
            events = [e for e in events if e["seq"] > row["seq"]]
            samples = [s for s in samples if s[0] > row["heart_at"]]
            c.executemany(
                "INSERT INTO garmin_messages (user_id, watch, workout_id, kind, n, at, body) "
                "VALUES (?, ?, ?, 'event', ?, ?, ?)",
                [(user_id, watch, e["workout"], e["seq"], now, _compact(e)) for e in events],
            )
            c.executemany(
                "INSERT INTO garmin_messages (user_id, watch, workout_id, kind, n, at, body) "
                "VALUES (?, ?, ?, 'heart', ?, ?, ?)",
                [(user_id, watch, heart_of, t, now, str(bpm)) for t, bpm in samples],
            )
            seq = events[-1]["seq"] if events else row["seq"]
            heart_at = samples[-1][0] if samples else row["heart_at"]
            if events or samples:
                c.execute("UPDATE garmin_watches SET seq = ?, heart_at = ? WHERE watch = ?", (seq, heart_at, watch))
            snapshot = self._snapshot(c, user_id)
        return answer(snapshot, watch, v, {"q": seq, "t": heart_at})

    @staticmethod
    def _snapshot(c: Any, user_id: str) -> dict[str, Any] | None:
        row = c.execute(
            "SELECT s.workout_id, s.snapshot, s.at, "
            "EXISTS (SELECT 1 FROM workouts w WHERE w.id = s.workout_id AND w.user_id = s.user_id) AS over "
            "FROM garmin_snapshots s WHERE s.user_id = ?",
            (user_id,),
        ).fetchone()
        if row is None:
            return None
        snapshot = json.loads(row["snapshot"])
        if row["over"] or row["at"] < _ago(SNAPSHOT_KEPT):
            snapshot["workout"] = None
        return snapshot

    def publish(self, user_id: str, workout_id: str, snapshot: dict[str, Any]) -> None:
        with self._db.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            c.execute("DELETE FROM garmin_messages WHERE at < ?", (_ago(MESSAGES_KEPT),))
            for name, kind in (("acks", "event"), ("heart_acks", "heart")):
                c.executemany(
                    "DELETE FROM garmin_messages "
                    "WHERE user_id = ? AND workout_id = ? AND watch = ? AND kind = ? AND n <= ?",
                    [(user_id, workout_id, watch, kind, ack) for watch, ack in (snapshot.get(name) or {}).items()],
                )
            if snapshot["workout"] is None:
                # Another device may have started another workout meanwhile.
                now = c.execute("SELECT workout_id FROM garmin_snapshots WHERE user_id = ?", (user_id,)).fetchone()
                if now is not None and now["workout_id"] != workout_id:
                    return
            c.execute(
                "INSERT INTO garmin_snapshots (user_id, workout_id, at, snapshot) VALUES (?, ?, ?, ?) "
                "ON CONFLICT (user_id) DO UPDATE SET workout_id = excluded.workout_id, at = excluded.at, "
                "snapshot = excluded.snapshot",
                (user_id, workout_id, now_iso(), _compact(snapshot)),
            )

    def waiting(self, user_id: str, workout_id: str) -> dict[str, Any]:
        """What the page takes: whether there is a watch, and its messages for this workout."""
        with self._db.connect() as c:
            connected = c.execute(
                "SELECT 1 FROM tokens WHERE user_id = ? AND actor = 'watch' AND revoked_at IS NULL LIMIT 1", (user_id,)
            ).fetchone()
            rows = c.execute(
                "SELECT watch, kind, n, body FROM garmin_messages WHERE user_id = ? AND workout_id = ? "
                "ORDER BY watch, kind, n",
                (user_id, workout_id),
            ).fetchall()
        events: dict[str, list[Any]] = {}
        heart: dict[str, list[Any]] = {}
        for r in rows:
            if r["kind"] == "event":
                events.setdefault(r["watch"], []).append(json.loads(r["body"]))
            else:
                heart.setdefault(r["watch"], []).append([r["n"], int(r["body"])])
        messages = [{"schema": EVENTS, "watch": watch, "events": found} for watch, found in events.items()]
        messages += [
            {"schema": HEART, "watch": watch, "workout": workout_id, "samples": found} for watch, found in heart.items()
        ]
        return {"connected": connected is not None, "messages": messages}


#: Of the project, for every server: Garmin Connect opens it, and may have no way back to it.
PAGE = "https://polentalabs.github.io/liftTracker/garmin/"
PROBLEMS = {
    "address": (
        "Non è la riga di liftTracker. Copiala di nuovo e tocca Riprova.",
        "This is not the line from liftTracker. Copy it again and tap Try again.",
    ),
    "code": (
        "Codice sbagliato, scaduto o già usato. In liftTracker chiedine uno nuovo, copia la riga e tocca Riprova.",
        "The code is wrong, expired or already used. Get a new one in liftTracker, copy the line and tap Try again.",
    ),
    "wait": (
        "Troppi codici sbagliati. Aspetta un minuto e tocca Riprova.",
        "Too many wrong codes. Wait a minute and tap Try again.",
    ),
}
STYLE = (
    "body{font:1.1rem/1.5 system-ui;margin:2rem 1.25rem}"
    "a{display:block;padding:1rem;border-radius:16px;background:CanvasText;color:Canvas;"
    "font-weight:700;text-align:center;text-decoration:none}"
)


def _problem(request: Request, status: int, what: str) -> HTMLResponse:
    italian = request.headers.get("accept-language", "").strip().lower().startswith("it")
    words = PROBLEMS[what][0 if italian else 1]
    page = (
        f'<!doctype html><html lang="{"it" if italian else "en"}"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark">'
        f"<title>liftTracker</title><style>{STYLE}</style>"
        f'<h1>liftTracker</h1><p>{words}</p><a href="{PAGE}">{"Riprova" if italian else "Try again"}</a></html>'
    )
    return HTMLResponse(page, status, {"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'"})


def add_garmin_routes(
    app: FastAPI,
    db: Database,
    attempts: Attempts,
    current_principal: Callable[..., Principal],
    api_error: Callable[..., Exception],
) -> None:
    link = GarminLink(db)

    @app.post("/garmin/connect")
    async def connect(request: Request) -> Response:
        """The form of the project's page, inside Garmin Connect: a code against a key for the watch."""
        try:
            form = parse_qs((await request.body()).decode("utf-8", "replace"), max_num_fields=10)
        except ValueError:
            form = {}
        given = ADDRESS_RE.match(form.get("address", [""])[0].strip())
        if given is None:
            return _problem(request, 400, "address")
        if attempts.blocked():
            return _problem(request, 429, "wait")
        claimed = db.claim_pairing(clean_code(form.get("code", [""])[0]), "Garmin", "watch")
        if claimed is None:
            attempts.failed()
            return _problem(request, 404, "code")
        # Garmin Connect recognises this address and gives the two values to the watch.
        target = f"https://localhost/?address={given[1].rstrip('/')}&key={claimed[0]}"
        return Response(status_code=303, headers={"Location": target})

    @app.post("/garmin/1")
    async def ask(request: Request) -> Response:
        token = request.headers.get(KEY_HEADER, "")
        who = db.principal_for_token(token, watch=True) if token else None
        if who is None:
            raise api_error(403, "forbidden", "this watch is not connected")
        try:
            body = link.ask(who.user_id, hash_token(token)[:WATCH_ID_LENGTH], await request.body())
        except ValueError as e:
            raise api_error(400, "invalid_document", "not a request of docs/garmin.md") from e
        return Response(body, media_type="application/json")

    def own_device(who: Annotated[Principal, Depends(current_principal)]) -> str:
        if who.level != OWN or who.actor != "user" or not who.can_write:
            raise api_error(403, "forbidden", "only a device of the person can do this")
        return who.user_id

    Me = Annotated[str, Depends(own_device)]

    @app.get("/api/v1/watch-workout/{workout_id}")
    def look(workout_id: str, me: Me) -> dict[str, Any]:
        return link.waiting(me, workout_id)

    @app.put("/api/v1/watch-workout/{workout_id}")
    async def put(workout_id: str, me: Me, request: Request) -> dict[str, Any]:
        try:
            snapshot = read_snapshot(await request.body())
            if snapshot["workout"] is not None and snapshot["workout"]["id"] != workout_id:
                raise ValueError("another workout")
        except ValueError as e:
            raise api_error(400, "invalid_document", "not a snapshot of docs/watch-protocol.md") from e
        link.publish(me, workout_id, snapshot)
        return link.waiting(me, workout_id)
