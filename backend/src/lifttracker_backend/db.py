# SPDX-License-Identifier: AGPL-3.0-or-later
"""SQLite storage. One connection per call; SQLite handles the small concurrency of one household."""

import hashlib
import secrets
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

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
"""

TOKEN_PREFIX = "lt_"  # noqa: S105 (a prefix, not a secret)


def now_iso() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class Database:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as c:
            c.executescript(SCHEMA)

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

    def create_token(self, user_id: str, label: str) -> str:
        token = TOKEN_PREFIX + secrets.token_urlsafe(32)
        with self.connect() as c:
            c.execute(
                "INSERT INTO tokens (token_hash, user_id, label, created_at) VALUES (?, ?, ?, ?)",
                (hash_token(token), user_id, label, now_iso()),
            )
        return token

    def revoke_tokens(self, user_id: str, label: str | None) -> int:
        query = "UPDATE tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL"
        args: list[str] = [now_iso(), user_id]
        if label is not None:
            query += " AND label = ?"
            args.append(label)
        with self.connect() as c:
            return c.execute(query, args).rowcount

    def user_for_token(self, token: str) -> str | None:
        with self.connect() as c:
            row = c.execute(
                "SELECT user_id FROM tokens WHERE token_hash = ? AND revoked_at IS NULL", (hash_token(token),)
            ).fetchone()
        return row["user_id"] if row else None
