# SPDX-License-Identifier: AGPL-3.0-or-later
"""Taking away everything the server holds of a person, and deleting it (docs/api.md, "Leaving")."""

import csv
import io
import json
import shutil
import sqlite3
import tempfile
import zipfile
from collections import defaultdict
from collections.abc import Iterator
from contextlib import suppress
from typing import IO, Any

from .config import Settings
from .db import Database, next_seq, now_iso

SCHEMA = "lifttracker.export/1"
SET_FIELDS = ("set_type", "load_kg", "load_mode", "reps", "reps_left", "reps_right", "duration_s", "distance_m", "rpe")
SET_FIELDS += ("duration_left_s", "duration_right_s")
CHUNK = 1024 * 1024


def _rows(c: sqlite3.Connection, query: str, user_id: str) -> list[dict[str, Any]]:
    return [dict(r) for r in c.execute(query, (user_id,))]


def _json(text: str | None) -> Any:
    return None if text is None else json.loads(text)


def _data(c: sqlite3.Connection, user_id: str) -> dict[str, Any]:
    """Every row of the person, as the API writes it. Hashes of tokens and codes stay on the server."""
    documents: dict[str, list[Any]] = defaultdict(list)
    for r in c.execute("SELECT kind, document FROM docs WHERE user_id = ? ORDER BY kind, updated_at", (user_id,)):
        documents[r["kind"]].append(json.loads(r["document"]))
    revisions = _rows(
        c,
        "SELECT r.* FROM routine_revisions r JOIN docs d ON d.kind = 'routine' AND d.id = r.routine_id "
        "WHERE d.user_id = ? ORDER BY r.routine_id, r.number",
        user_id,
    )
    proposals = _rows(c, "SELECT * FROM proposals WHERE user_id = ? ORDER BY created_at", user_id)
    coaching = _rows(
        c,
        "SELECT u.name AS coach, k.accepted_at FROM coaching k JOIN users u ON u.id = k.coach_id WHERE k.user_id = ?",
        user_id,
    )
    changes = _rows(c, "SELECT * FROM change_log WHERE user_id = ? ORDER BY id", user_id)
    for row in (*revisions, *proposals):
        row["content"] = _json(row["content"])
    for row in proposals:
        row["validation"] = _json(row["validation"])
    for row in changes:
        row["before"] = _json(row["before"])
    workouts = c.execute("SELECT document FROM workouts WHERE user_id = ? ORDER BY started_at", (user_id,))
    health = c.execute("SELECT document FROM health_records WHERE user_id = ? ORDER BY start_at", (user_id,))
    return {
        "schema": SCHEMA,
        "exported_at": now_iso(),
        "user": _rows(c, "SELECT id, name, role, created_at FROM users WHERE id = ?", user_id)[0],
        "devices": _rows(
            c,
            "SELECT label, scope, actor, created_at, last_used_at, revoked_at FROM tokens "
            "WHERE user_id = ? ORDER BY created_at",
            user_id,
        ),
        "coaching": coaching,
        "invitations": _rows(
            c, "SELECT arrived_at, removed_at FROM invitation_arrivals WHERE user_id = ? ORDER BY arrived_at", user_id
        ),
        "copies": _rows(c, "SELECT name, copied_at FROM copies WHERE user_id = ?", user_id),
        "received_routines": [
            {"from": r["sender"], "sent_at": r["sent_at"], "routine": json.loads(r["document"])}
            for r in _rows(
                c,
                "SELECT u.name AS sender, r.sent_at, r.document FROM received_routines r "
                "JOIN users u ON u.id = r.from_id WHERE r.user_id = ? ORDER BY r.sent_at",
                user_id,
            )
        ],
        "workouts": [json.loads(r["document"]) for r in workouts],
        "documents": documents,
        "routine_revisions": revisions,
        "proposals": proposals,
        "changes": changes,
        "assistant": [
            {**r, "done": _json(r["done"])}
            for r in _rows(
                c,
                "SELECT at, role, text, pictures, gym_id, done, problem FROM assistant_messages "
                "WHERE user_id = ? ORDER BY n",
                user_id,
            )
        ],
        "feedback": _rows(
            c, "SELECT at, kind, text, version, status FROM feedback WHERE user_id = ? ORDER BY at", user_id
        ),
        "health_records": [json.loads(r["document"]) for r in health],
        "recordings": _rows(
            c,
            "SELECT id, workout_id, sha256, size_bytes, uploaded_at FROM recordings WHERE user_id = ? "
            "ORDER BY uploaded_at",
            user_id,
        ),
    }


def _plain(value: Any) -> Any:
    """A spreadsheet runs a text that starts like a formula: an apostrophe keeps it a text."""
    return f"'{value}" if isinstance(value, str) and value.startswith(("=", "+", "-", "@", "\t", "\r")) else value


def _sets_table(workouts: list[dict[str, Any]]) -> str:
    """One row per set done, for a spreadsheet."""
    out = io.StringIO()
    table = csv.writer(out)
    table.writerow(("started_at", "workout", "exercise", "set", *SET_FIELDS))
    for w in workouts:
        if w.get("deleted_at"):
            continue
        for e in w.get("exercises", []):
            for number, s in enumerate((s for s in e.get("sets", []) if s.get("completed")), 1):
                name = (e.get("exercise") or {}).get("name")
                row = (w.get("started_at"), w.get("name"), name, number, *(s.get(f) for f in SET_FIELDS))
                table.writerow([_plain(v) for v in row])
    return out.getvalue()


def export(db: Database, settings: Settings, user_id: str) -> tuple[IO[bytes], int]:
    """A ZIP file of everything, in a file without a name: it is gone as soon as it is closed."""
    with db.connect() as c:
        data = _data(c, user_id)
        files = _rows(c, "SELECT id, path FROM recordings WHERE user_id = ?", user_id)
    # Beside the data and not in /tmp, which is memory in the container.
    out = tempfile.TemporaryFile(dir=settings.data_dir)  # noqa: SIM115 (closed by whoever sends it)
    try:
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("data.json", json.dumps(data, ensure_ascii=False, indent=1))
            z.writestr("sets.csv", "\ufeff" + _sets_table(data["workouts"]))
            for f in files:
                path = settings.data_dir / f["path"]
                if path.is_file():
                    z.write(path, f"recordings/{path.name}", zipfile.ZIP_STORED)
            folder = settings.user_media_dir / user_id
            for path in sorted(folder.iterdir()) if folder.is_dir() else ():
                if path.suffix != ".part":
                    z.write(path, f"media/{path.name}", zipfile.ZIP_STORED)
        size = out.tell()
        out.seek(0)
    except BaseException:
        out.close()
        raise
    return out, size


def chunks(file: IO[bytes]) -> Iterator[bytes]:
    with file:
        while part := file.read(CHUNK):
            yield part


def delete(db: Database, settings: Settings, user_id: str) -> None:
    """Deletes a person and all that is theirs. A gym they shared stays with someone else of the group."""
    with db.connect() as c:
        c.execute("BEGIN IMMEDIATE")
        shared = c.execute(
            "SELECT id, document FROM docs WHERE user_id = ? AND kind = 'gym' AND shared = 1 AND deleted = 0",
            (user_id,),
        ).fetchall()
        for gym in shared:
            heir = c.execute(
                "SELECT u.id FROM gym_shares s JOIN memberships m ON m.group_id = s.group_id "
                "JOIN users u ON u.id = m.user_id WHERE s.gym_id = ? AND u.id <> ? "
                "ORDER BY u.created_at, u.rowid LIMIT 1",
                (gym["id"], user_id),
            ).fetchone()
            if heir is None:
                c.execute("DELETE FROM gym_shares WHERE gym_id = ?", (gym["id"],))
                continue
            doc = {**json.loads(gym["document"]), "owner_user_id": heir["id"]}
            c.execute(
                "UPDATE docs SET user_id = ?, document = ?, seq = ? WHERE kind = 'gym' AND id = ?",
                (heir["id"], json.dumps(doc, ensure_ascii=False), next_seq(c), gym["id"]),
            )
        c.execute(
            "DELETE FROM routine_revisions WHERE routine_id IN "
            "(SELECT id FROM docs WHERE kind = 'routine' AND user_id = ?)",
            (user_id,),
        )
        c.execute(
            "DELETE FROM gym_people WHERE gym_id IN (SELECT id FROM docs WHERE kind = 'gym' AND user_id = ?)",
            (user_id,),
        )
        c.execute("UPDATE groups SET coach_id = NULL WHERE coach_id = ?", (user_id,))
        c.execute("DELETE FROM coaching WHERE coach_id = ?", (user_id,))
        c.execute("DELETE FROM received_routines WHERE from_id = ?", (user_id,))
        # Every table that names a person, so that one added later is not forgotten.
        tables = [r["name"] for r in c.execute("SELECT name FROM sqlite_master WHERE type = 'table'")]
        for table in tables:
            if "user_id" in {r["name"] for r in c.execute(f"PRAGMA table_info({table})")}:
                c.execute(f"DELETE FROM {table} WHERE user_id = ?", (user_id,))  # noqa: S608 (names from the schema)
        c.execute("DELETE FROM users WHERE id = ?", (user_id,))
    # The file is written again without the deleted rows, whose bytes would stay in it until reused.
    with suppress(sqlite3.OperationalError), db.connect() as c:  # no room or busy: the rows are gone all the same
        c.execute("VACUUM")
    # Their token no longer works, so nothing can add a file now.
    for folder in (settings.recordings_dir / user_id, settings.user_media_dir / user_id):
        if folder.is_dir():
            shutil.rmtree(folder)
