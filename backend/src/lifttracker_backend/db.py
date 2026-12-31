# SPDX-License-Identifier: AGPL-3.0-or-later
"""SQLite storage. One connection per call; SQLite handles the small concurrency of one household."""

import hashlib
import json
import secrets
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import contextmanager, suppress
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
);
-- People who share something: a gym, a coach. The others of the server never show up (docs/api.md, "Groups").
CREATE TABLE IF NOT EXISTS groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    coach_id TEXT REFERENCES users(id),
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS memberships (
    group_id TEXT NOT NULL REFERENCES groups(id),
    user_id TEXT NOT NULL REFERENCES users(id),
    -- The person shares workouts and routines with who, in this group, does the same.
    friends INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (group_id, user_id)
);
CREATE INDEX IF NOT EXISTS memberships_user ON memberships(user_id);
-- The groups that see a shared gym.
CREATE TABLE IF NOT EXISTS gym_shares (
    gym_id TEXT NOT NULL,
    group_id TEXT NOT NULL REFERENCES groups(id),
    PRIMARY KEY (gym_id, group_id)
);
-- Codes that give a copy of a gym, or with `owner` the gym itself, while they last (docs/api.md, "Gyms").
CREATE TABLE IF NOT EXISTS gym_codes (
    code_hash TEXT PRIMARY KEY,
    gym_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id),
    expires_at TEXT NOT NULL
);
-- Who said yes to a coach: of a group of theirs, or with `invited` one who invited them (docs/api.md, "Groups").
CREATE TABLE IF NOT EXISTS coaching (
    user_id TEXT NOT NULL REFERENCES users(id),
    coach_id TEXT NOT NULL REFERENCES users(id),
    accepted_at TEXT NOT NULL,
    PRIMARY KEY (user_id, coach_id)
);
-- Invitations of `user_id`, who would like to be the coach of whoever accepts one, once.
CREATE TABLE IF NOT EXISTS coach_invitations (
    code_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    expires_at TEXT NOT NULL
);
-- One link or QR code with which people come in: a profile and, if chosen, a gym and a group (docs/api.md,
-- "Invitations"; ADR 0044). `used` is a count of its own: it must not go down when somebody is deleted.
CREATE TABLE IF NOT EXISTS invitations (
    id TEXT PRIMARY KEY,
    secret TEXT NOT NULL UNIQUE,
    created_by TEXT NOT NULL,
    gym_id TEXT,
    group_id TEXT,
    max_people INTEGER NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    closed_at TEXT
);
-- Who came in with which, and what it gave them, to take away only that.
CREATE TABLE IF NOT EXISTS invitation_arrivals (
    invitation_id TEXT NOT NULL REFERENCES invitations(id),
    user_id TEXT NOT NULL REFERENCES users(id),
    arrived_at TEXT NOT NULL,
    gym_added INTEGER NOT NULL,
    group_added INTEGER NOT NULL,
    -- Made by the page of a new person, which can ask for another code with it until a device is connected.
    key_hash TEXT,
    removed_at TEXT,
    PRIMARY KEY (invitation_id, user_id)
);
-- Who sees a gym without being in a group it is shared with.
CREATE TABLE IF NOT EXISTS gym_people (
    gym_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id),
    added_at TEXT NOT NULL,
    PRIMARY KEY (gym_id, user_id)
);
-- Whose data also goes to another server (docs/api.md, "Copy to another server"). The token is a key to the
-- profile there; changes up to done_seq have been sent, and since_seq is where things were at the start.
CREATE TABLE IF NOT EXISTS copies (
    user_id TEXT PRIMARY KEY REFERENCES users(id),
    token TEXT NOT NULL,
    name TEXT NOT NULL,
    since_seq INTEGER NOT NULL,
    done_seq INTEGER NOT NULL,
    copied_at TEXT,
    problem TEXT
);
-- Routines sent by a friend that still wait for an answer (docs/shared-routine.md).
CREATE TABLE IF NOT EXISTS received_routines (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    from_id TEXT NOT NULL REFERENCES users(id),
    name TEXT NOT NULL,
    document TEXT NOT NULL,
    sent_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tokens (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    label TEXT NOT NULL,
    created_at TEXT NOT NULL,
    revoked_at TEXT
);
-- Programs that asked to connect by themselves (docs/mcp.md, "Connecting with a sign-in").
CREATE TABLE IF NOT EXISTS oauth_clients (
    id TEXT PRIMARY KEY,
    document TEXT NOT NULL,
    created_at TEXT NOT NULL,
    used_at TEXT
);
-- Short-lived tokens of a connection, which is a row of `tokens`: ending that one ends them all.
CREATE TABLE IF NOT EXISTS oauth_tokens (
    token_hash TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    connection TEXT NOT NULL,
    user_id TEXT NOT NULL,
    client_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    replaced_at TEXT
);
-- Codes that connect a device, used once (docs/api.md, "Access"). Expired and used ones are deleted.
CREATE TABLE IF NOT EXISTS pairings (
    code_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS workouts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    name TEXT NOT NULL,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    updated_at TEXT NOT NULL,
    exercise_count INTEGER NOT NULL,
    set_count INTEGER NOT NULL,
    recording_count INTEGER NOT NULL,
    document TEXT NOT NULL,
    received_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS workouts_user_updated ON workouts(user_id, updated_at);
-- A deleted workout stays as a document, for the other devices; readers of the history use this view.
CREATE VIEW IF NOT EXISTS live_workouts AS
    SELECT * FROM workouts WHERE json_extract(document, '$.deleted_at') IS NULL;
CREATE TABLE IF NOT EXISTS recordings (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    workout_id TEXT,
    sha256 TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    uploaded_at TEXT NOT NULL,
    path TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS recordings_user_workout ON recordings(user_id, workout_id);
CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value INTEGER NOT NULL
);
-- Synced documents other than workouts (docs/data-model.md, "Sync").
CREATE TABLE IF NOT EXISTS docs (
    kind TEXT NOT NULL,
    id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id),
    shared INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    document TEXT NOT NULL,
    seq INTEGER NOT NULL,
    PRIMARY KEY (kind, id)
);
CREATE INDEX IF NOT EXISTS docs_user_seq ON docs(user_id, seq);
-- Gyms of others a person sees: shared with a group of theirs, or given by an invitation.
CREATE VIEW IF NOT EXISTS seen_gyms AS
    SELECT s.gym_id, m.user_id FROM gym_shares s JOIN memberships m ON m.group_id = s.group_id
    JOIN docs d ON d.kind = 'gym' AND d.id = s.gym_id AND d.shared = 1
    UNION SELECT gym_id, user_id FROM gym_people;
CREATE TABLE IF NOT EXISTS routine_revisions (
    routine_id TEXT NOT NULL,
    number INTEGER NOT NULL,
    author TEXT NOT NULL,
    comment TEXT,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (routine_id, number)
);
CREATE TABLE IF NOT EXISTS health_records (
    user_id TEXT NOT NULL REFERENCES users(id),
    id TEXT NOT NULL,
    type TEXT NOT NULL,
    start_at TEXT NOT NULL,
    source TEXT,
    document TEXT NOT NULL,
    received_at TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS health_records_by_time ON health_records (user_id, type, start_at);

CREATE TABLE IF NOT EXISTS change_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id),
    at TEXT NOT NULL,
    actor TEXT NOT NULL,
    tool TEXT NOT NULL,
    kind TEXT NOT NULL,
    doc_id TEXT NOT NULL,
    note TEXT,
    before TEXT
);

CREATE TABLE IF NOT EXISTS proposals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    routine_id TEXT,
    base_revision INTEGER,
    name TEXT NOT NULL,
    content TEXT NOT NULL,
    rationale TEXT,
    validation TEXT NOT NULL,
    status TEXT NOT NULL,
    author TEXT NOT NULL,
    created_at TEXT NOT NULL,
    decided_at TEXT,
    idempotency_key TEXT,
    seq INTEGER NOT NULL,
    -- {id, name, message, gym_id}: for a friend, sent by the app when the person approves it.
    send_to TEXT
);
CREATE INDEX IF NOT EXISTS proposals_user ON proposals(user_id, status);

-- The assistant inside the app (docs/assistant.md). No row or no `enabled`: on for the administrator only.
CREATE TABLE IF NOT EXISTS assistant_people (
    user_id TEXT PRIMARY KEY REFERENCES users(id),
    enabled INTEGER,
    agreed_at TEXT,
    health INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS assistant_messages (
    n INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id),
    id TEXT NOT NULL,
    at TEXT NOT NULL,
    role TEXT NOT NULL,
    text TEXT NOT NULL,
    done TEXT NOT NULL DEFAULT '[]',
    problem TEXT,
    -- Whether it is still part of what the model gets; `api` is its exact form there, NULL for the plain text.
    sent INTEGER NOT NULL,
    api TEXT,
    tokens INTEGER NOT NULL DEFAULT 0,
    -- Which model, instructions and tools the answer was written with.
    key TEXT,
    pictures INTEGER NOT NULL DEFAULT 0,
    -- The gym a question is about.
    gym_id TEXT,
    UNIQUE (user_id, id)
);
-- Only while the model may still need them (docs/assistant.md, "Pictures").
CREATE TABLE IF NOT EXISTS assistant_pictures (
    user_id TEXT NOT NULL REFERENCES users(id),
    message_id TEXT NOT NULL,
    n INTEGER NOT NULL,
    at TEXT NOT NULL,
    jpeg BLOB NOT NULL,
    PRIMARY KEY (user_id, message_id, n)
);
CREATE TABLE IF NOT EXISTS feedback (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    at TEXT NOT NULL,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    version TEXT NOT NULL,
    status TEXT NOT NULL
);
-- Changes to a gym written in the chat; `gym_id` is empty for a new one until it is approved.
CREATE TABLE IF NOT EXISTS gym_changes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    at TEXT NOT NULL,
    gym_id TEXT,
    change TEXT NOT NULL,
    status TEXT NOT NULL
);
-- Changes to a workout written in the chat; the app applies them, and the server keeps what was chosen.
CREATE TABLE IF NOT EXISTS workout_changes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    at TEXT NOT NULL,
    workout_id TEXT NOT NULL,
    change TEXT NOT NULL,
    status TEXT NOT NULL
);
-- The workout in progress of a person who connected an assistant, as the app last sent it (docs/api.md).
CREATE TABLE IF NOT EXISTS workouts_in_progress (
    user_id TEXT PRIMARY KEY REFERENCES users(id),
    at TEXT NOT NULL,
    workout TEXT NOT NULL
);
-- The workout in progress for a Garmin watch, and what the watch sent and no page has taken (docs/garmin.md).
CREATE TABLE IF NOT EXISTS garmin_watches (
    watch TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    seq INTEGER NOT NULL DEFAULT 0,
    heart_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS garmin_snapshots (
    user_id TEXT PRIMARY KEY REFERENCES users(id),
    workout_id TEXT NOT NULL,
    at TEXT NOT NULL,
    snapshot TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS garmin_messages (
    user_id TEXT NOT NULL REFERENCES users(id),
    watch TEXT NOT NULL,
    workout_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    n INTEGER NOT NULL,
    at TEXT NOT NULL,
    body TEXT NOT NULL,
    PRIMARY KEY (watch, kind, n)
);
-- The routines a Garmin watch can start: the latest list, the workouts prepared for the last lists, and those begun.
CREATE TABLE IF NOT EXISTS garmin_routines (
    user_id TEXT PRIMARY KEY REFERENCES users(id),
    made INTEGER NOT NULL,
    listed TEXT NOT NULL,
    texts TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS garmin_prepared (
    user_id TEXT NOT NULL REFERENCES users(id),
    id TEXT NOT NULL,
    made INTEGER NOT NULL,
    body TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS garmin_lists_used (
    watch TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    made INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS garmin_begun (
    user_id TEXT NOT NULL REFERENCES users(id),
    workout_id TEXT NOT NULL,
    at TEXT NOT NULL,
    prepared TEXT,
    PRIMARY KEY (user_id, workout_id)
);
-- Millionths of USD. The total has its own table: it must not shrink when a person is deleted.
CREATE TABLE IF NOT EXISTS assistant_usage (
    user_id TEXT NOT NULL REFERENCES users(id),
    month TEXT NOT NULL,
    micro_usd INTEGER NOT NULL,
    PRIMARY KEY (user_id, month)
);
CREATE TABLE IF NOT EXISTS assistant_spending (
    month TEXT PRIMARY KEY,
    micro_usd INTEGER NOT NULL
);
"""

# Columns added after the first release: (table, column, definition).
MIGRATIONS = (
    ("tokens", "scope", "TEXT NOT NULL DEFAULT 'read_write'"),
    ("tokens", "actor", "TEXT NOT NULL DEFAULT 'user'"),
    ("workouts", "seq", "INTEGER NOT NULL DEFAULT 0"),
    ("tokens", "last_used_at", "TEXT"),
    ("users", "role", "TEXT NOT NULL DEFAULT 'member'"),
    ("tokens", "health", "INTEGER NOT NULL DEFAULT 1"),
    ("assistant_messages", "pictures", "INTEGER NOT NULL DEFAULT 0"),
    ("assistant_messages", "gym_id", "TEXT"),
    ("assistant_messages", "workout", "TEXT"),
    ("gym_codes", "owner", "INTEGER NOT NULL DEFAULT 0"),
    ("workout_changes", "outside", "INTEGER NOT NULL DEFAULT 0"),
    ("coaching", "invited", "INTEGER NOT NULL DEFAULT 0"),
    # What friends see besides workouts and routines (docs/api.md, "Groups").
    ("users", "friends_heart_rate", "INTEGER NOT NULL DEFAULT 1"),
    ("users", "friends_routine_notes", "INTEGER NOT NULL DEFAULT 1"),
    ("users", "friends_session_notes", "INTEGER NOT NULL DEFAULT 0"),
    ("proposals", "send_to", "TEXT"),
    ("tokens", "coached", "INTEGER NOT NULL DEFAULT 0"),
)

TOKEN_PREFIX = "lt_"  # noqa: S105 (a prefix, not a secret)
#: Of a connection made with a sign-in: good for /mcp only, never for the rest of the API.
ACCESS_PREFIX = "lto_"
DEVICE_ID_LENGTH = 16
#: The start of the hash of a watch's key names it in what it sends (docs/garmin.md).
WATCH_ID_LENGTH = 12


OWN, COACH, FRIEND = "own", "coach", "friend"


@dataclass(frozen=True)
class Principal:
    user_id: str
    user_name: str
    scope: str  # read | read_write
    actor: str  # user | ai | coach | friend | watch
    #: Who is asking: the user (or their assistant), a coach or a friend (docs/api.md, "Seeing someone else").
    level: str = OWN
    #: An assistant the person did not allow to read health data: heart rate, sleep, body mass (docs/mcp.md).
    health: bool = True
    #: An assistant that may work, one at a time, for all the people its owner coaches (docs/mcp.md, "For a coach").
    coached: bool = False
    #: What a friend sees besides workouts and routines, of `coaching.CHOICES`.
    sees: frozenset[str] = frozenset()
    #: False for the assistant inside the app and for that of a coach: what they write always waits (docs/assistant.md).
    direct: bool = True

    @property
    def can_write(self) -> bool:
        return self.scope == "read_write"


#: How precise "last used" is: a token in use is written once in this time, not at every request.
LAST_USED_STEP = timedelta(hours=1)


def _iso(value: datetime) -> str:
    return value.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def now_iso() -> str:
    return _iso(datetime.now(UTC))


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class Database:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as c:
            c.executescript(SCHEMA)
            for table, column, definition in MIGRATIONS:
                if column not in {r["name"] for r in c.execute(f"PRAGMA table_info({table})")}:
                    c.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")
                    if (table, column) == ("tokens", "coached"):
                        # Keys made before could be used for the people of a coach with `X-Person`; sign-ins could not.
                        c.execute(
                            "UPDATE tokens SET coached = 1 WHERE actor = 'ai' "
                            "AND token_hash NOT IN (SELECT connection FROM oauth_tokens)"
                        )
            # A server older than the roles: who was created first installed it.
            c.execute(
                "UPDATE users SET role = 'admin' WHERE NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin') "
                "AND id = (SELECT id FROM users ORDER BY created_at, rowid LIMIT 1)"
            )
            # A server older than the groups: everybody goes on seeing the same gyms.
            if c.execute("SELECT (SELECT COUNT(*) FROM groups) = 0 AND EXISTS (SELECT 1 FROM users)").fetchone()[0]:
                group_id = _main_group(c)
                c.execute("INSERT INTO memberships (group_id, user_id) SELECT ?, id FROM users", (group_id,))
                for gym in c.execute("SELECT id, document FROM docs WHERE kind = 'gym' AND shared = 1").fetchall():
                    doc = {**json.loads(gym["document"]), "group_ids": [group_id]}
                    c.execute("INSERT INTO gym_shares (gym_id, group_id) VALUES (?, ?)", (gym["id"], group_id))
                    c.execute(
                        "UPDATE docs SET document = ?, seq = ? WHERE kind = 'gym' AND id = ?",
                        (json.dumps(doc, ensure_ascii=False), next_seq(c), gym["id"]),
                    )
            # Shared when everyone could still change a shared gym: it stays so until its owner says otherwise.
            for gym in c.execute("SELECT id, document FROM docs WHERE kind = 'gym' AND shared = 1").fetchall():
                doc = json.loads(gym["document"])
                if "others_can_edit" not in doc:
                    c.execute(
                        "UPDATE docs SET document = ?, seq = ? WHERE kind = 'gym' AND id = ?",
                        (json.dumps(doc | {"others_can_edit": True}, ensure_ascii=False), next_seq(c), gym["id"]),
                    )

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.path)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    # Users and tokens (admin command line and access.py).

    def create_user(self, name: str, group_id: str | None = None) -> str:
        """A new person, in the first group of the server unless another one is given."""
        user_id = str(uuid.uuid4())
        with self.connect() as c:
            c.execute(
                "INSERT INTO users (id, name, created_at, role) VALUES (?, ?, ?, "
                "CASE WHEN EXISTS (SELECT 1 FROM users) THEN 'member' ELSE 'admin' END)",
                (user_id, name, now_iso()),
            )
            _join(c, group_id or _main_group(c), user_id)
            _first_profile(c, user_id)
        return user_id

    def create_first_user(self, name: str) -> str | None:
        """The administrator of a new server; None when someone is already there. One statement, so two can not win."""
        user_id = str(uuid.uuid4())
        with self.connect() as c:
            made = c.execute(
                "INSERT INTO users (id, name, created_at, role) "
                "SELECT ?, ?, ?, 'admin' WHERE NOT EXISTS (SELECT 1 FROM users)",
                (user_id, name, now_iso()),
            ).rowcount
            if made:
                _join(c, _main_group(c), user_id)
                _first_profile(c, user_id)
        return user_id if made else None

    def has_users(self) -> bool:
        with self.connect() as c:
            return c.execute("SELECT 1 FROM users LIMIT 1").fetchone() is not None

    def role(self, user_id: str) -> str | None:
        with self.connect() as c:
            row = c.execute("SELECT role FROM users WHERE id = ?", (user_id,)).fetchone()
        return row["role"] if row else None

    def has_group(self, group_id: Any) -> bool:
        with self.connect() as c:
            return c.execute("SELECT 1 FROM groups WHERE id = ?", (str(group_id),)).fetchone() is not None

    def user_name(self, user_id: str) -> str | None:
        with self.connect() as c:
            row = c.execute("SELECT name FROM users WHERE id = ?", (user_id,)).fetchone()
        return row["name"] if row else None

    def people(self) -> list[dict[str, Any]]:
        with self.connect() as c:
            rows = c.execute(
                "SELECT u.id, u.name, u.role, u.created_at, "
                "(SELECT COUNT(*) FROM tokens t WHERE t.user_id = u.id AND t.revoked_at IS NULL AND t.actor = 'user') "
                "AS devices FROM users u ORDER BY u.created_at, u.rowid"
            ).fetchall()
            groups: dict[str, list[str]] = {r["id"]: [] for r in rows}
            for m in c.execute("SELECT group_id, user_id FROM memberships ORDER BY rowid"):
                groups[m["user_id"]].append(m["group_id"])
        return [{**dict(r), "group_ids": groups[r["id"]]} for r in rows]

    def create_pairing(self, user_id: str, code: str, life: timedelta) -> str:
        """Keeps a code, in the place of any other the person had. Returns when it expires."""
        now = datetime.now(UTC)
        expires = _iso(now + life)
        with self.connect() as c:
            c.execute("DELETE FROM pairings WHERE user_id = ? OR expires_at <= ?", (user_id, _iso(now)))
            c.execute(
                "INSERT INTO pairings (code_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (hash_token(code), user_id, expires),
            )
        return expires

    def claim_pairing(self, code: str, label: str, actor: str = "user") -> tuple[str, str, str] | None:
        """Uses a code up: token, user id and name, or None. Deleting the row is what makes it work once."""
        with self.connect() as c:
            row = c.execute(
                "DELETE FROM pairings WHERE code_hash = ? AND expires_at > ? RETURNING user_id",
                (hash_token(code), now_iso()),
            ).fetchone()
            if row is None:
                return None
            name = c.execute("SELECT name FROM users WHERE id = ?", (row["user_id"],)).fetchone()["name"]
            token = self.insert_token(c, row["user_id"], label, "read_write", actor)
        return token, row["user_id"], name

    def devices(self, user_id: str, current: str) -> list[dict[str, Any]]:
        """Tokens in use by a person. The start of the hash names one without giving anything away."""
        with self.connect() as c:
            rows = c.execute(
                "SELECT token_hash, label, scope, actor, created_at, last_used_at FROM tokens "
                "WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at, rowid",
                (user_id,),
            ).fetchall()
        mine = hash_token(current)
        return [
            {
                "id": r["token_hash"][:DEVICE_ID_LENGTH],
                **{k: r[k] for k in ("label", "scope", "actor", "created_at", "last_used_at")},
                "current": r["token_hash"] == mine,
            }
            for r in rows
        ]

    def revoke_device(self, user_id: str, device_id: str) -> bool:
        with self.connect() as c:
            return (
                c.execute(
                    "UPDATE tokens SET revoked_at = ? WHERE user_id = ? AND substr(token_hash, 1, ?) = ? "
                    "AND revoked_at IS NULL",
                    (now_iso(), user_id, DEVICE_ID_LENGTH, device_id),
                ).rowcount
                > 0
            )

    def find_user(self, name: str) -> str | None:
        with self.connect() as c:
            row = c.execute("SELECT id FROM users WHERE name = ?", (name,)).fetchone()
        return row["id"] if row else None

    def list_users(self) -> list[sqlite3.Row]:
        with self.connect() as c:
            return c.execute(
                "SELECT u.name, u.created_at, "
                "(SELECT COUNT(*) FROM tokens t WHERE t.user_id = u.id AND t.revoked_at IS NULL) AS tokens "
                "FROM users u ORDER BY u.name"
            ).fetchall()

    def create_token(
        self,
        user_id: str,
        label: str,
        scope: str = "read_write",
        actor: str = "user",
        health: bool = True,
        coached: bool = False,
    ) -> str:
        with self.connect() as c:
            return self.insert_token(c, user_id, label, scope, actor, health, coached)

    @staticmethod
    def insert_token(
        c: sqlite3.Connection,
        user_id: str,
        label: str,
        scope: str,
        actor: str,
        health: bool = True,
        coached: bool = False,
    ) -> str:
        token = TOKEN_PREFIX + secrets.token_urlsafe(32)
        c.execute(
            "INSERT INTO tokens (token_hash, user_id, label, created_at, scope, actor, health, coached) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (hash_token(token), user_id, label, now_iso(), scope, actor, int(health), int(coached)),
        )
        return token

    def list_tokens(self, user_id: str) -> list[sqlite3.Row]:
        with self.connect() as c:
            return c.execute(
                "SELECT label, scope, actor, created_at, last_used_at FROM tokens "
                "WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at",
                (user_id,),
            ).fetchall()

    def revoke_tokens(self, user_id: str, label: str | None) -> int:
        query = "UPDATE tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL"
        args: list[str] = [now_iso(), user_id]
        if label is not None:
            query += " AND label = ?"
            args.append(label)
        with self.connect() as c:
            return c.execute(query, args).rowcount

    def principal_for_token(self, token: str, mcp: bool = False, watch: bool = False) -> Principal | None:
        """Who a token belongs to. The key of a watch counts only where one is expected, and there nothing else does."""
        with self.connect() as c:
            key = hash_token(token)
            if token.startswith(ACCESS_PREFIX):
                found = c.execute(
                    "SELECT connection FROM oauth_tokens WHERE token_hash = ? AND kind = 'access' AND expires_at > ?",
                    (key, now_iso()),
                ).fetchone()
                if found is None or not mcp:
                    return None
                key = found["connection"]
            row = c.execute(
                "SELECT t.user_id, t.scope, t.actor, t.health, t.coached, u.name "
                "FROM tokens t JOIN users u ON u.id = t.user_id "
                "WHERE t.token_hash = ? AND t.revoked_at IS NULL",
                (key,),
            ).fetchone()
            if row is not None and (row["actor"] == "watch") != watch:
                return None
            if row is not None:
                self._mark_used(c, key)
        if row is None:
            return None
        may = {"health": bool(row["health"]), "coached": bool(row["coached"])}
        return Principal(row["user_id"], row["name"], row["scope"], row["actor"], **may)

    @staticmethod
    def _mark_used(c: sqlite3.Connection, key: str) -> None:
        now = datetime.now(UTC)
        used = c.execute("SELECT last_used_at FROM tokens WHERE token_hash = ?", (key,)).fetchone()["last_used_at"]
        if used is not None and used > _iso(now - LAST_USED_STEP):
            return
        # A busy database must not turn a valid token away.
        with suppress(sqlite3.OperationalError):
            c.execute("UPDATE tokens SET last_used_at = ? WHERE token_hash = ?", (_iso(now), key))

    def log_change(self, principal: Principal, tool: str, kind: str, doc_id: str, note: str | None, before: Any) -> int:
        """Keeps the document as it was before a direct write (docs/mcp.md, `list_changes`)."""
        with self.connect() as c:
            cursor = c.execute(
                "INSERT INTO change_log (user_id, at, actor, tool, kind, doc_id, note, before) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    principal.user_id,
                    now_iso(),
                    principal.actor,
                    tool,
                    kind,
                    doc_id,
                    note,
                    None if before is None else json.dumps(before, ensure_ascii=False),
                ),
            )
            return int(cursor.lastrowid or 0)

    def user_for_token(self, token: str) -> str | None:
        principal = self.principal_for_token(token)
        return principal.user_id if principal else None


def _main_group(c: sqlite3.Connection) -> str:
    """The first group of the server; made, without a name, when there is none."""
    row = c.execute("SELECT id FROM groups ORDER BY created_at, rowid LIMIT 1").fetchone()
    if row is not None:
        return row["id"]
    group_id = str(uuid.uuid4())
    c.execute("INSERT INTO groups (id, name, created_at) VALUES (?, '', ?)", (group_id, now_iso()))
    return group_id


def _join(c: sqlite3.Connection, group_id: str, user_id: str) -> None:
    c.execute("INSERT OR IGNORE INTO memberships (group_id, user_id) VALUES (?, ?)", (group_id, user_id))


def new_person(c: sqlite3.Connection, name: str, gym_id: str | None) -> tuple[str, str]:
    """Someone who comes in by invitation, in no group. A name already taken gets a number, which only they read."""
    user_id, free, number = str(uuid.uuid4()), name, 1
    while c.execute("SELECT 1 FROM users WHERE name = ?", (free,)).fetchone():
        number += 1
        free = f"{name} {number}"
    c.execute("INSERT INTO users (id, name, created_at) VALUES (?, ?, ?)", (user_id, free, now_iso()))
    _first_profile(c, user_id, gym_id)
    return user_id, free


def _first_profile(c: sqlite3.Connection, user_id: str, gym_id: str | None = None) -> None:
    """New people see the machines of a gym and are left out of the trial of the speed on the watch; profiles older
    than these choices keep the home equipment and the speed. As NEW_PROFILE in web/src/lib/store.ts.

    Dated 1970, so that whatever a device sends replaces it."""
    doc = {"id": user_id, "animation_gear": "gym", "push_speed": False, "updated_at": "1970-01-01T00:00:00Z"}
    if gym_id:
        doc["default_gym_id"] = gym_id
    c.execute(
        "INSERT INTO docs (kind, id, user_id, updated_at, document, seq) VALUES ('profile', ?, ?, ?, ?, ?)",
        (user_id, user_id, doc["updated_at"], json.dumps(doc), next_seq(c)),
    )


def next_seq(c: sqlite3.Connection) -> int:
    """Next change number; call inside the transaction that stores the change."""
    c.execute("INSERT INTO meta (key, value) VALUES ('seq', 1) ON CONFLICT(key) DO UPDATE SET value = value + 1")
    return c.execute("SELECT value FROM meta WHERE key = 'seq'").fetchone()["value"]
