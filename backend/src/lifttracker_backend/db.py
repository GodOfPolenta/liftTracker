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
CREATE TABLE IF NOT EXISTS tokens (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    label TEXT NOT NULL,
    created_at TEXT NOT NULL,
    revoked_at TEXT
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
    seq INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS proposals_user ON proposals(user_id, status);
"""

# Columns added after the first release: (table, column, definition).
MIGRATIONS = (
    ("tokens", "scope", "TEXT NOT NULL DEFAULT 'read_write'"),
    ("tokens", "actor", "TEXT NOT NULL DEFAULT 'user'"),
    ("workouts", "seq", "INTEGER NOT NULL DEFAULT 0"),
    ("tokens", "last_used_at", "TEXT"),
)

TOKEN_PREFIX = "lt_"  # noqa: S105 (a prefix, not a secret)


@dataclass(frozen=True)
class Principal:
    user_id: str
    user_name: str
    scope: str  # read | read_write
    actor: str  # user | ai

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

    # Users and tokens (admin command line only).

    def create_user(self, name: str) -> str:
        user_id = str(uuid.uuid4())
        with self.connect() as c:
            c.execute("INSERT INTO users (id, name, created_at) VALUES (?, ?, ?)", (user_id, name, now_iso()))
        return user_id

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

    def create_token(self, user_id: str, label: str, scope: str = "read_write", actor: str = "user") -> str:
        token = TOKEN_PREFIX + secrets.token_urlsafe(32)
        with self.connect() as c:
            c.execute(
                "INSERT INTO tokens (token_hash, user_id, label, created_at, scope, actor) VALUES (?, ?, ?, ?, ?, ?)",
                (hash_token(token), user_id, label, now_iso(), scope, actor),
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

    def principal_for_token(self, token: str) -> Principal | None:
        with self.connect() as c:
            row = c.execute(
                "SELECT t.user_id, t.scope, t.actor, u.name FROM tokens t JOIN users u ON u.id = t.user_id "
                "WHERE t.token_hash = ? AND t.revoked_at IS NULL",
                (hash_token(token),),
            ).fetchone()
            if row is not None:
                self._mark_used(c, token)
        return Principal(row["user_id"], row["name"], row["scope"], row["actor"]) if row else None

    @staticmethod
    def _mark_used(c: sqlite3.Connection, token: str) -> None:
        now = datetime.now(UTC)
        key = hash_token(token)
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


def next_seq(c: sqlite3.Connection) -> int:
    """Next change number; call inside the transaction that stores the change."""
    c.execute("INSERT INTO meta (key, value) VALUES ('seq', 1) ON CONFLICT(key) DO UPDATE SET value = value + 1")
    return c.execute("SELECT value FROM meta WHERE key = 'seq'").fetchone()["value"]
