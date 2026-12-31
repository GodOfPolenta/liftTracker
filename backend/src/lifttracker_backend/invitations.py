# SPDX-License-Identifier: AGPL-3.0-or-later
"""One link or QR code that gives a profile and, if chosen, a gym and a group (docs/api.md, "Invitations"; ADR 0044)."""

import json
import secrets
import sqlite3
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Request

from .coaching import join_group, leave_group
from .codes import clean_code, new_code
from .config import Settings
from .db import Database, Principal, _iso, hash_token, new_person, next_seq, now_iso
from .gymcodes import GIVEN

#: For one person, sent by message; and for many, on a sign.
ONE_LIFE, MANY_LIFE = timedelta(days=7), timedelta(days=90)
MANY_PEOPLE = 100
MOST_PEOPLE, MOST_DAYS = 1000, 365
#: New people in 24 hours with one invitation: a sign that ended up in the wrong hands does not fill the server at once.
PER_DAY = 100
#: The page makes this key; a shorter one could be guessed.
MIN_KEY = 20


def add_invitation_routes(
    app: FastAPI,
    db: Database,
    settings: Settings,
    own: Any,
    admin: Any,
    body: Callable[[Request], Awaitable[dict[str, Any]]],
    text: Callable[[dict[str, Any], str], str],
    api_error: type[Exception],
    code_life: timedelta,
) -> None:
    Own = Annotated[Principal, Depends(own)]
    Admin = Annotated[Principal, Depends(admin)]

    def not_valid() -> Exception:
        return api_error(404, "not_valid", "the invitation has expired, was closed or is already used")

    def gym_of(c: sqlite3.Connection, gym_id: str | None) -> dict[str, Any] | None:
        row = (
            gym_id
            and c.execute(
                "SELECT document FROM docs WHERE kind = 'gym' AND id = ? AND deleted = 0", (gym_id,)
            ).fetchone()
        )
        return json.loads(row["document"]) if row else None

    def given_gym(c: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any] | None:
        """None once it has passed to another owner, who has not invited anybody."""
        gym = gym_of(c, row["gym_id"])
        return gym if gym and gym.get("owner_user_id") == row["created_by"] else None

    def group_of(c: sqlite3.Connection, group_id: str | None) -> sqlite3.Row | None:
        return c.execute("SELECT id, name, coach_id FROM groups WHERE id = ?", (group_id,)).fetchone()

    def chosen(doc: dict[str, Any], field: str, default: int, most: int) -> int:
        value = doc.get(field, default)
        if type(value) is not int or not 1 <= value <= most:
            raise api_error(400, "invalid_document", f"{field} must be 1 to {most}")
        return value

    def flag(doc: dict[str, Any], field: str) -> bool:
        if not isinstance(doc.get(field, False), bool):
            raise api_error(400, "invalid_document", f"{field} must be true or false")
        return doc.get(field, False)

    def managed(c: sqlite3.Connection, invitation_id: str, _: Principal) -> sqlite3.Row:
        """The one place that says who looks after an invitation: today the administrator, later a gym's owner."""
        row = c.execute("SELECT * FROM invitations WHERE id = ?", (invitation_id,)).fetchone()
        if row is None:
            raise api_error(404, "not_found", "invitation not found")
        return row

    def shown(c: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
        gym, group = given_gym(c, row), group_of(c, row["group_id"])
        people = c.execute(
            "SELECT u.id, u.name, a.arrived_at FROM invitation_arrivals a JOIN users u ON u.id = a.user_id "
            "WHERE a.invitation_id = ? AND a.removed_at IS NULL ORDER BY a.arrived_at DESC, u.name",
            (row["id"],),
        ).fetchall()
        return {
            **{k: row[k] for k in ("id", "secret", "max_people", "used", "created_at", "expires_at")},
            "open": is_open(row),
            "gym": gym and {"id": gym["id"], "name": gym["name"]},
            "group": group and {"id": group["id"], "name": group["name"]},
            "people": [dict(p) for p in people],
        }

    def is_open(row: sqlite3.Row) -> bool:
        return row["closed_at"] is None and row["expires_at"] > now_iso() and row["used"] < row["max_people"]

    # Whoever invites.

    @app.get("/api/v1/invitations")
    def invitations(_: Admin) -> dict[str, Any]:
        with db.connect() as c:
            rows = c.execute("SELECT * FROM invitations ORDER BY created_at DESC, rowid DESC").fetchall()
            # One that is over stays as long as there is somebody to take the gym or the group from.
            return {"invitations": [doc for r in rows if (doc := shown(c, r))["open"] or doc["people"]]}

    @app.post("/api/v1/invitations")
    async def invite(request: Request, who: Admin) -> dict[str, Any]:
        doc = await body(request)
        many, gym_id, group_id = flag(doc, "many"), doc.get("gym_id"), doc.get("group_id")
        now = datetime.now(UTC)
        with db.connect() as c:
            if gym_id is not None:
                gym = gym_of(c, str(gym_id).lower())
                if gym is None or gym.get("owner_user_id") != who.user_id:
                    raise api_error(404, "not_found", "gym not found among those of this person")
                gym_id = gym["id"]
            if group_id is not None and group_of(c, str(group_id)) is None:
                raise api_error(404, "not_found", "group not found")
            made = (
                str(uuid.uuid4()),
                secrets.token_urlsafe(16),
                who.user_id,
                gym_id,
                group_id,
                MANY_PEOPLE if many else 1,
                _iso(now),
                _iso(now + (MANY_LIFE if many else ONE_LIFE)),
            )
            c.execute(
                "INSERT INTO invitations (id, secret, created_by, gym_id, group_id, max_people, created_at, expires_at)"
                " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                made,
            )
            return shown(c, managed(c, made[0], who))

    @app.get("/api/v1/invitations/{invitation_id}")
    def invitation(invitation_id: str, who: Admin) -> dict[str, Any]:
        with db.connect() as c:
            return shown(c, managed(c, invitation_id, who))

    @app.patch("/api/v1/invitations/{invitation_id}")
    async def change(invitation_id: str, request: Request, who: Admin) -> dict[str, Any]:
        """How long, from today, and for how many: what is printed stays good."""
        doc = await body(request)
        with db.connect() as c:
            row = managed(c, invitation_id, who)
            if row["max_people"] == 1 or row["closed_at"] is not None:
                raise api_error(409, "not_changeable", "only an invitation for more people, not closed, can change")
            if "max_people" in doc:
                most = max(2, chosen(doc, "max_people", MANY_PEOPLE, MOST_PEOPLE))
                c.execute("UPDATE invitations SET max_people = ? WHERE id = ?", (most, row["id"]))
            if "days" in doc:
                until = _iso(datetime.now(UTC) + timedelta(days=chosen(doc, "days", 90, MOST_DAYS)))
                c.execute("UPDATE invitations SET expires_at = ? WHERE id = ?", (until, row["id"]))
            return shown(c, managed(c, row["id"], who))

    @app.delete("/api/v1/invitations/{invitation_id}")
    def close(invitation_id: str, who: Admin) -> dict[str, str]:
        with db.connect() as c:
            row = managed(c, invitation_id, who)
            c.execute("UPDATE invitations SET closed_at = ? WHERE id = ? AND closed_at IS NULL", (now_iso(), row["id"]))
        return {"id": invitation_id}

    @app.delete("/api/v1/invitations/{invitation_id}/people/{user_id}")
    def take_away(invitation_id: str, user_id: str, who: Admin) -> dict[str, str]:
        """Only what the invitation gave. The profile and its workouts stay; that invitation does not work again."""
        with db.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            row = managed(c, invitation_id, who)
            came = c.execute(
                "SELECT * FROM invitation_arrivals WHERE invitation_id = ? AND user_id = ? AND removed_at IS NULL",
                (row["id"], user_id),
            ).fetchone()
            if came is None:
                raise api_error(404, "not_found", "nobody like this came in with this invitation")
            if came["gym_added"]:
                c.execute("DELETE FROM gym_people WHERE gym_id = ? AND user_id = ?", (row["gym_id"], user_id))
            if came["group_added"]:
                leave_group(c, row["group_id"], user_id)
            c.execute(
                "UPDATE invitation_arrivals SET removed_at = ? WHERE invitation_id = ? AND user_id = ?",
                (now_iso(), row["id"], user_id),
            )
        return {"id": user_id}

    # Whoever is invited. A secret has 128 bits: there is nothing to guess, so no wrong attempts to count.

    def by_secret(c: sqlite3.Connection, doc: dict[str, Any]) -> sqlite3.Row:
        secret = doc.get("secret")
        row = isinstance(secret, str) and c.execute("SELECT * FROM invitations WHERE secret = ?", (secret,)).fetchone()
        if not row:
            raise not_valid()
        return row

    def gives(c: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
        gym, group = given_gym(c, row), group_of(c, row["group_id"])
        inviter = c.execute("SELECT name FROM users WHERE id = ?", (row["created_by"],)).fetchone()
        return {
            "from": gym["name"] if gym and row["max_people"] > 1 else inviter["name"] if inviter else None,
            "many": row["max_people"] > 1,
            "gym": gym and gym["name"],
            "group": group and {"name": group["name"], "coach": group["coach_id"] is not None},
        }

    def give(c: sqlite3.Connection, row: sqlite3.Row, user_id: str, group: bool, key_hash: str | None) -> str | None:
        """The gym and the group, and who came. Returns the gym."""
        gym = given_gym(c, row)
        gym_added = group_added = False
        if gym and gym.get("owner_user_id") != user_id:
            came = (gym["id"], user_id, now_iso())
            gym_added = bool(c.execute("INSERT OR IGNORE INTO gym_people VALUES (?, ?, ?)", came).rowcount)
            # It is older than what the devices of this person have already read.
            c.execute("UPDATE docs SET seq = ? WHERE kind = 'gym' AND id = ?", (next_seq(c), gym["id"]))
        if group and group_of(c, row["group_id"]):
            group_added = join_group(c, row["group_id"], user_id)
        c.execute(
            "INSERT INTO invitation_arrivals (invitation_id, user_id, arrived_at, gym_added, group_added, key_hash) "
            "VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (invitation_id, user_id) DO UPDATE SET "
            "gym_added = max(gym_added, excluded.gym_added), group_added = max(group_added, excluded.group_added)",
            (row["id"], user_id, now_iso(), gym_added, group_added, key_hash),
        )
        return gym["id"] if gym else None

    @app.post("/api/v1/invitations/read")
    async def read(request: Request) -> dict[str, Any]:
        doc = await body(request)
        with db.connect() as c:
            row = by_secret(c, doc)
            if not is_open(row):
                raise not_valid()
            return gives(c, row)

    @app.post("/api/v1/invitations/gym")
    async def contents(request: Request) -> dict[str, Any]:
        """What is in the gym, for who keeps their workouts elsewhere and takes a copy."""
        doc = await body(request)
        with db.connect() as c:
            row = by_secret(c, doc)
            gym = given_gym(c, row) if is_open(row) else None
            if gym is None:
                raise not_valid()
            return {"gym": {k: gym[k] for k in GIVEN if k in gym}}

    @app.post("/api/v1/invitations/accept")
    async def accept(request: Request) -> dict[str, Any]:
        """A new person: a profile, and a code that connects their first device as any other (`/pairings/claim`)."""
        doc = await body(request)
        key, group = doc.get("key"), flag(doc, "group")
        if not isinstance(key, str) or len(key) < MIN_KEY:
            raise api_error(400, "invalid_document", f"key must be at least {MIN_KEY} characters")
        with db.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            row = by_secret(c, doc)
            # The same page again: it lost the answer, or its code has expired.
            came = c.execute(
                "SELECT u.id, u.name, a.removed_at, "
                "EXISTS (SELECT 1 FROM tokens t WHERE t.user_id = u.id) AS connected "
                "FROM invitation_arrivals a JOIN users u ON u.id = a.user_id "
                "WHERE a.invitation_id = ? AND a.key_hash = ?",
                (row["id"], hash_token(key)),
            ).fetchone()
            if came is not None:
                if came["connected"] or came["removed_at"]:
                    raise api_error(409, "already_in", "this person already has a device connected")
                user_id, name = came["id"], came["name"]
            else:
                if flag(doc, "again"):
                    # Its profile was deleted, or never made: nobody comes in just by opening the page.
                    raise api_error(404, "unknown_key", "nobody came in from this page")
                name = text(doc, "name")
                if not is_open(row):
                    raise not_valid()
                since = _iso(datetime.now(UTC) - timedelta(days=1))
                today = c.execute(
                    "SELECT COUNT(*) FROM invitation_arrivals WHERE invitation_id = ? AND arrived_at > ?",
                    (row["id"], since),
                ).fetchone()[0]
                if today >= PER_DAY:
                    raise api_error(429, "too_many_today", "too many people came in today, try again tomorrow")
                gym = given_gym(c, row)
                user_id, name = new_person(c, name, gym["id"] if gym else None)
                give(c, row, user_id, group, hash_token(key))
                c.execute("UPDATE invitations SET used = used + 1 WHERE id = ?", (row["id"],))
        code = new_code()
        expires = db.create_pairing(user_id, clean_code(code), code_life)
        return {
            "code": code,
            "expires_at": expires,
            "user": {"id": user_id, "name": name},
            "iphone_app": settings.iphone_app,
        }

    @app.post("/api/v1/me/invitations")
    async def read_as(request: Request, who: Own) -> dict[str, Any]:
        """The same, for someone with a profile here, with what they have already."""
        doc = await body(request)
        with db.connect() as c:
            row = by_secret(c, doc)
            came, offer = arrival(c, row, who), gives(c, row)
            gym = given_gym(c, row)
            has_gym = gym is not None and sees(c, gym, who.user_id)
            has_group = _member(c, row["group_id"], who.user_id)
            if came and came["group_added"] and not has_group:
                # Somebody took them out of it: the same invitation is no way back.
                offer["group"] = None
            missing = (offer["gym"] and not has_gym) or (offer["group"] and not has_group)
            if not is_open(row) and (came is None or missing):
                raise not_valid()
            return {**offer, "has_gym": has_gym, "has_group": has_group}

    @app.post("/api/v1/me/invitations/accept")
    async def accept_as(request: Request, who: Own) -> dict[str, Any]:
        doc = await body(request)
        group = flag(doc, "group")
        with db.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            row = by_secret(c, doc)
            came = arrival(c, row, who)
            if not is_open(row):
                raise not_valid()
            if came is None:
                c.execute("UPDATE invitations SET used = used + 1 WHERE id = ?", (row["id"],))
            elif came["group_added"]:
                group = False
            return {"gym_id": give(c, row, who.user_id, group, None)}

    def arrival(c: sqlite3.Connection, row: sqlite3.Row, who: Principal) -> sqlite3.Row | None:
        came = c.execute(
            "SELECT * FROM invitation_arrivals WHERE invitation_id = ? AND user_id = ?", (row["id"], who.user_id)
        ).fetchone()
        if came is not None and came["removed_at"]:
            raise not_valid()
        return came


def sees(c: sqlite3.Connection, gym: dict[str, Any], user_id: str) -> bool:
    query = "SELECT 1 FROM seen_gyms WHERE gym_id = ? AND user_id = ?"
    return gym.get("owner_user_id") == user_id or c.execute(query, (gym["id"], user_id)).fetchone() is not None


def _member(c: sqlite3.Connection, group_id: str | None, user_id: str) -> bool:
    query = "SELECT 1 FROM memberships WHERE group_id = ? AND user_id = ?"
    return c.execute(query, (group_id, user_id)).fetchone() is not None
