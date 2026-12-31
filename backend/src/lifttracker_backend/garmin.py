# SPDX-License-Identifier: AGPL-3.0-or-later
"""The workout in progress on a Garmin watch, through the server (docs/garmin.md, "Through the server"; ADR 0036).

The page owns the workout. This keeps its last snapshot for the watch, and what the watch sends for the page, and
translates between the two forms: the same as `android/core`, package `garmin`, tested on the same example files."""

import itertools
import json
import re
import zlib
from collections.abc import Callable
from dataclasses import dataclass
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
ROUTINES = "lifttracker.watch-routines/1"
KEY_HEADER = "x-lifttracker-key"
MAX_BODY = 64 * 1024
MAX_SNAPSHOT = 1024 * 1024
MAX_ROUTINES = 4 * 1024 * 1024
#: What a watch can keep: one routine, and all of them.
ROUTINE_BYTES = 12_000
ROUTINES_BYTES = 48_000
MAX_EVENTS = 20
MAX_HEART_SAMPLES = 60
#: Far beyond any date, and small enough to count in milliseconds.
MAX_TIME_S = 100_000_000_000
MAX_INT = 2**31 - 1

#: A snapshot that nobody refreshed for this long is of a workout that was left.
SNAPSHOT_KEPT = timedelta(hours=12)
#: What a page never took.
MESSAGES_KEPT = timedelta(days=90)
#: Lists of routines a watch may still start from, besides the one it uses.
LISTS_KEPT = 20

TYPES = {"d": "done", "u": "undo", "s": "start", "b": "begin", "e": "end"}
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
    if not isinstance(row, list) or len(row) != (9 if row[1:2] == ["b"] else 8):
        raise ValueError("event")
    seq, kind, workout, of, at, load, reps, held = row[:8]
    if not isinstance(kind, str) or kind not in TYPES:
        raise ValueError("type")
    event = {
        "seq": _whole(seq, 1, MAX_INT),
        "workout": _text(workout),
        **({"from": _text(of)} if kind == "b" else {} if kind == "e" else {"set": _text(of)}),
        "type": TYPES[kind],
        "at_ms": _whole(at, 1, MAX_TIME_S) * 1000,
    }
    load, reps, held = (_whole(v, -1, MAX_INT) for v in (load, reps, held))
    if kind == "d":
        event["load"] = None if load < 0 else load // 1000 if load % 1000 == 0 else load / 1000
        event["reps"] = None if reps < 0 else reps
        if held >= 0:
            event["duration_s"] = held
    if kind == "b":
        if not isinstance(row[8], list):
            raise ValueError("sets")
        event["sets"] = [_text(id_) for id_ in row[8]]
    return event


def _rises(values: list[int]) -> bool:
    return all(a < b for a, b in itertools.pairwise(values))


@dataclass(frozen=True)
class Asked:
    """A request of the watch."""

    v: int
    events: list[dict[str, Any]]
    heart_of: str
    samples: list[tuple[int, int]]
    #: `made_ms` of the last list received, "" without one; None from a watch that does not know routines.
    list_received: str | None
    #: `made_ms` of the list in use, 0 without one.
    list_used: int
    #: The number of a routine that is missing.
    missing: int | None


def read_request(raw: bytes) -> Asked:
    """ValueError if malformed."""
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
    received, used, missing = doc.get("r"), doc.get("u") or "0", doc.get("g")
    if received is not None and (not isinstance(received, str) or len(received) > 20):
        raise ValueError("r")
    if not isinstance(used, str) or not re.fullmatch(r"[0-9]{1,15}", used):
        raise ValueError("u")
    return Asked(
        v,
        events,
        _text(doc.get("hw")) if samples else "",
        samples,
        received,
        int(used),
        None if missing is None else _whole(missing, 1, MAX_INT),
    )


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
    plan = _plan(w)
    return {
        "i": w["id"],
        "n": plan.pop("n"),
        "r": _scaled(w.get("rest_end_ms"), 0.001),
        **plan,
        **({} if w.get("started_ms") is None else {"b": _scaled(w["started_ms"], 0.001)}),
        **({"e": 1} if w.get("can_end") is True else {}),
    }


def _is_cardio(w: dict[str, Any], s: dict[str, Any]) -> bool:
    return bool(w["exercises"][s["ex"]].get("cardio"))


def _plan(w: dict[str, Any]) -> dict[str, Any]:
    lists = w["loads"]
    return {
        "n": _plain(w["name"]),
        "l": [[_scaled(load, 1000) for load in loads] for loads in lists],
        "x": [
            [
                _plain(e["name"]),
                _flags(e.get("weighted"), e.get("count") is False, e.get("timed"), e.get("cardio")),
                _plain(e["load_label"]),
                _plain(e["reps_label"]),
                e["loads"] if e.get("loads") in range(len(lists)) else -1,
                _plain(e.get("group")),
                *([_plain(e.get("distance_label")), _scaled(e.get("distance_unit_m"), 1)] if e.get("cardio") else []),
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
                *([_scaled(s.get("goal_m"), 1), _scaled(s.get("distance_m"), 1)] if _is_cardio(w, s) else []),
            ]
            for s in w["sets"]
        ],
    }


def _compact(doc: Any) -> str:
    return json.dumps(doc, ensure_ascii=False, separators=(",", ":"))


def _number(text: str) -> int:
    return max(1, zlib.crc32(text.encode()) & 0x7FFFFFFF)


def compact_routines(message: dict[str, Any]) -> tuple[dict[str, Any], dict[str, str]]:
    """The list for the watch, and per number the text of each routine (docs/garmin.md, "Routines")."""
    rows: list[list[Any]] = []
    texts: dict[str, str] = {}
    places: dict[int, int] = {}
    total = 0
    for index, routine in enumerate(message["routines"]):
        plan = _plan(routine["workout"])
        whole: dict[str, int] = {}
        for row in plan["s"]:
            # The same routine has other ids in every list. Entries of one set differ only after the colon.
            name, colon, part = row[0].partition(":")
            row[0] = f"{whole.setdefault(name, len(whole))}{colon}{part}"
        text = _compact(plan)
        size = len(text.encode())
        if size > ROUTINE_BYTES or total + size > ROUTINES_BYTES:
            continue
        total += size
        number = _number(text)
        texts[str(number)] = text
        places[index] = len(rows)
        rows.append([_text(routine["workout"]["id"]), number, plan["n"], _plain(routine.get("about"))])
    days = [
        [str(date), [[places[i], _plain(line)] for i, line in order if i in places]]
        for date, order in sorted((message.get("days") or {}).items())
    ]
    return {"m": str(_whole(message["made_ms"], 1, MAX_TIME_S * 1000)), "i": rows, "d": days}, texts


def read_routines(raw: bytes) -> tuple[dict[str, Any], dict[str, str], dict[str, Any]]:
    """List and routines for the watch, and the prepared workouts by id. ValueError when they cannot be used."""
    if len(raw) > MAX_ROUTINES:
        raise ValueError("too long")
    try:
        doc = json.loads(raw)
        if doc["list"]["schema"] != ROUTINES:
            raise ValueError("schema")
        listed, texts = compact_routines(doc["list"])
        workouts = {_text(w["id"]): w for w in doc["workouts"]}
    except (KeyError, IndexError, TypeError, AttributeError, OverflowError, RecursionError) as e:
        raise ValueError("not routines") from e
    return listed, texts, workouts


def answer(snapshot: dict[str, Any] | None, watch: str, v: int, stored: dict[str, Any] | None = None) -> str:
    """The body for the watch that holds the answer `v`; `stored` stands beside its `v`."""
    snapshot = snapshot or {}
    rest: dict[str, Any] = {
        "a": (snapshot.get("acks") or {}).get(watch, 0),
        "h": (snapshot.get("heart_acks") or {}).get(watch, 0),
    }
    if snapshot.get("workout"):
        rest["w"] = _workout(snapshot["workout"])
    now = _number(_compact(rest))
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


#: The messages a page takes: of its workout, and of those begun on the watch when it asks for them.
MINE = (
    "user_id = ?1 AND (workout_id = ?2 OR (?3 AND workout_id IN (SELECT workout_id FROM garmin_begun "
    "WHERE user_id = ?1)))"
)


class GarminLink:
    """Where the page and the watch meet."""

    def __init__(self, db: Database) -> None:
        self._db = db

    def ask(self, user_id: str, watch: str, raw: bytes) -> str:
        """Keeps what the watch sends and answers it. ValueError when the body is malformed."""
        asked = read_request(raw)
        now = now_iso()
        with self._db.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            c.execute("INSERT OR IGNORE INTO garmin_watches (watch, user_id) VALUES (?, ?)", (watch, user_id))
            row = c.execute("SELECT seq, heart_at FROM garmin_watches WHERE watch = ?", (watch,)).fetchone()
            events = [e for e in asked.events if e["seq"] > row["seq"]]
            samples = [s for s in asked.samples if s[0] > row["heart_at"]]
            c.executemany(
                "INSERT INTO garmin_messages (user_id, watch, workout_id, kind, n, at, body) "
                "VALUES (?, ?, ?, 'event', ?, ?, ?)",
                [(user_id, watch, e["workout"], e["seq"], now, _compact(e)) for e in events],
            )
            c.executemany(
                "INSERT INTO garmin_messages (user_id, watch, workout_id, kind, n, at, body) "
                "VALUES (?, ?, ?, 'heart', ?, ?, ?)",
                [(user_id, watch, asked.heart_of, t, now, str(bpm)) for t, bpm in samples],
            )
            seq = events[-1]["seq"] if events else row["seq"]
            heart_at = samples[-1][0] if samples else row["heart_at"]
            if events or samples:
                c.execute("UPDATE garmin_watches SET seq = ?, heart_at = ? WHERE watch = ?", (seq, heart_at, watch))
            if asked.list_used:
                c.execute(
                    "INSERT OR REPLACE INTO garmin_lists_used (watch, user_id, made) VALUES (?, ?, ?)",
                    (watch, user_id, asked.list_used),
                )
            for e in events:
                if e["type"] == "begin":
                    self._begun(c, user_id, e)
            snapshot = self._snapshot(c, user_id)
            beside: dict[str, Any] = {"q": seq, "t": heart_at}
            if asked.list_received is not None and not (snapshot or {}).get("workout"):
                beside |= self._routines(c, user_id, asked)
        return answer(snapshot, watch, asked.v, beside)

    @staticmethod
    def _begun(c: Any, user_id: str, begin: dict[str, Any]) -> None:
        """Keeps the workout that this one was made from: the page that takes it may not have it."""
        c.execute(
            "INSERT OR IGNORE INTO garmin_begun (user_id, workout_id, at, prepared) "
            "VALUES (?, ?, ?, (SELECT body FROM garmin_prepared WHERE user_id = ? AND id = ?))",
            (user_id, begin["workout"], now_iso(), user_id, begin["from"]),
        )

    @staticmethod
    def _routines(c: Any, user_id: str, asked: Asked) -> dict[str, Any]:
        row = c.execute("SELECT listed, texts FROM garmin_routines WHERE user_id = ?", (user_id,)).fetchone()
        if row is None:
            return {}
        listed = json.loads(row["listed"])
        found: dict[str, Any] = {}
        if listed["m"] != asked.list_received:
            found["r"] = listed
        text = json.loads(row["texts"]).get(str(asked.missing))
        if text is not None:
            found["g"] = [asked.missing, json.loads(text)]
        return found

    def give(self, user_id: str, raw: bytes) -> None:
        """The routines a page has prepared: the latest list goes to the watch."""
        listed, texts, workouts = read_routines(raw)
        with self._db.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            before = c.execute("SELECT made FROM garmin_routines WHERE user_id = ?", (user_id,)).fetchone()
            if before is not None and before["made"] >= int(listed["m"]):
                return
            c.execute(
                "INSERT INTO garmin_routines (user_id, made, listed, texts) VALUES (?, ?, ?, ?) "
                "ON CONFLICT (user_id) DO UPDATE SET made = excluded.made, listed = excluded.listed, "
                "texts = excluded.texts",
                (user_id, int(listed["m"]), _compact(listed), _compact(texts)),
            )
            c.executemany(
                "INSERT OR REPLACE INTO garmin_prepared (user_id, id, made, body) VALUES (?, ?, ?, ?)",
                [(user_id, id_, int(listed["m"]), _compact(w)) for id_, w in workouts.items()],
            )
            # The watch may still start from a list before this one, without the phone.
            c.execute(
                "DELETE FROM garmin_prepared WHERE user_id = ?1 AND made NOT IN "
                "(SELECT DISTINCT made FROM garmin_prepared WHERE user_id = ?1 ORDER BY made DESC LIMIT ?2) "
                "AND made NOT IN (SELECT made FROM garmin_lists_used WHERE user_id = ?1)",
                (user_id, LISTS_KEPT),
            )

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

    def publish(self, user_id: str, workout_id: str, snapshot: dict[str, Any], begun: bool) -> None:
        with self._db.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            c.execute("DELETE FROM garmin_messages WHERE at < ?", (_ago(MESSAGES_KEPT),))
            c.execute("DELETE FROM garmin_begun WHERE at < ?", (_ago(MESSAGES_KEPT),))
            for name, kind in (("acks", "event"), ("heart_acks", "heart")):
                c.executemany(
                    f"DELETE FROM garmin_messages WHERE {MINE} AND watch = ?4 AND kind = ?5 AND n <= ?6",  # noqa: S608
                    [
                        (user_id, workout_id, begun, watch, kind, ack)
                        for watch, ack in (snapshot.get(name) or {}).items()
                    ],
                )
            now = c.execute(
                "SELECT workout_id, snapshot FROM garmin_snapshots WHERE user_id = ?", (user_id,)
            ).fetchone()
            if now is not None:
                stored = json.loads(now["snapshot"])
                for name in ("acks", "heart_acks"):
                    # Another page may have taken less.
                    acks = dict(stored.get(name) or {})
                    for watch, ack in (snapshot.get(name) or {}).items():
                        acks[watch] = max(ack, acks.get(watch, 0))
                    snapshot[name] = stored[name] = acks
                if snapshot["workout"] is None and stored["workout"] and now["workout_id"] != workout_id:
                    # Another device may have started another workout meanwhile: only its acknowledgements change.
                    c.execute("UPDATE garmin_snapshots SET snapshot = ? WHERE user_id = ?", (_compact(stored), user_id))
                    return
            c.execute(
                "INSERT INTO garmin_snapshots (user_id, workout_id, at, snapshot) VALUES (?, ?, ?, ?) "
                "ON CONFLICT (user_id) DO UPDATE SET workout_id = excluded.workout_id, at = excluded.at, "
                "snapshot = excluded.snapshot",
                (user_id, workout_id, now_iso(), _compact(snapshot)),
            )

    def waiting(self, user_id: str, workout_id: str, begun: bool) -> dict[str, Any]:
        """What the page takes: whether there is a watch, its messages for this workout and, with `begun`, for those
        started on the watch."""
        with self._db.connect() as c:
            connected = c.execute(
                "SELECT 1 FROM tokens WHERE user_id = ? AND actor = 'watch' AND revoked_at IS NULL LIMIT 1", (user_id,)
            ).fetchone()
            rows = c.execute(
                f"SELECT watch, workout_id, kind, n, body FROM garmin_messages WHERE {MINE} "  # noqa: S608
                "ORDER BY watch, kind, n",
                (user_id, workout_id, begun),
            ).fetchall()
            prepared = c.execute(
                "SELECT prepared FROM garmin_begun b WHERE user_id = ? AND ? AND prepared IS NOT NULL AND EXISTS "
                "(SELECT 1 FROM garmin_messages m WHERE m.user_id = b.user_id AND m.workout_id = b.workout_id)",
                (user_id, begun),
            ).fetchall()
            routines = c.execute("SELECT made FROM garmin_routines WHERE user_id = ?", (user_id,)).fetchone()
        events: dict[str, list[Any]] = {}
        heart: dict[tuple[str, str], list[Any]] = {}
        for r in rows:
            if r["kind"] == "event":
                events.setdefault(r["watch"], []).append(json.loads(r["body"]))
            else:
                heart.setdefault((r["watch"], r["workout_id"]), []).append([r["n"], int(r["body"])])
        messages = [{"schema": EVENTS, "watch": watch, "events": found} for watch, found in events.items()]
        messages += [
            {"schema": HEART, "watch": watch, "workout": workout, "samples": found}
            for (watch, workout), found in heart.items()
        ]
        return {
            "connected": connected is not None,
            "messages": messages,
            "routines": None if routines is None else routines["made"],
            "prepared": [json.loads(p["prepared"]) for p in prepared],
        }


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
    def look(workout_id: str, me: Me, begun: bool = False) -> dict[str, Any]:
        return link.waiting(me, workout_id, begun)

    @app.put("/api/v1/watch-workout/{workout_id}")
    async def put(workout_id: str, me: Me, request: Request, begun: bool = False) -> dict[str, Any]:
        try:
            snapshot = read_snapshot(await request.body())
            if snapshot["workout"] is not None and snapshot["workout"]["id"] != workout_id:
                raise ValueError("another workout")
        except ValueError as e:
            raise api_error(400, "invalid_document", "not a snapshot of docs/watch-protocol.md") from e
        link.publish(me, workout_id, snapshot, begun)
        return link.waiting(me, workout_id, begun)

    @app.put("/api/v1/watch-routines", status_code=204)
    async def give(me: Me, request: Request) -> Response:
        try:
            link.give(me, await request.body())
        except ValueError as e:
            raise api_error(400, "invalid_document", "not the routines of docs/garmin.md") from e
        return Response(status_code=204)
