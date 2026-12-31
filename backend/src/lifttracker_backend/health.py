# SPDX-License-Identifier: AGPL-3.0-or-later
"""Health records copied from the phone's health store (docs/api.md, "Health data")."""

import json
import re
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Query, Request

from . import health_summary, stats
from .db import Database, Principal, now_iso
from .store import Store

ID_RE = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")
MAX_RECORDS = 1000
MAX_BYTES = 2 * 1024 * 1024
NUMBER_FIELDS = {
    "body_mass": ("kg",),
    "lean_mass": ("kg",),
    "bone_mass": ("kg",),
    "body_water_mass": ("kg",),
    "body_fat": ("percent",),
    "height": ("m",),
    "resting_heart_rate": ("bpm",),
    "hrv_rmssd": ("ms",),
    "vo2_max": ("ml_per_kg_min",),
    "steps": ("count",),
    "active_energy": ("kcal",),
    "total_energy": ("kcal",),
}
TYPES = (*NUMBER_FIELDS, "heart_rate", "sleep", "exercise")
STAGES = {"awake", "light", "deep", "rem", "sleeping", "out_of_bed", "unknown"}


class Invalid(ValueError):
    pass


def instant(value: Any, what: str) -> datetime:
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError as e:
        raise Invalid(f"{what} is not an ISO 8601 instant") from e
    if parsed.tzinfo is None:
        raise Invalid(f"{what} needs a UTC offset")
    return parsed


def _number(value: Any, what: str) -> float:
    if isinstance(value, bool) or not isinstance(value, int | float) or value < 0:
        raise Invalid(f"{what} must be a number, zero or more")
    return float(value)


def check(record: Any) -> dict[str, Any]:
    """Validates one record and returns it in stored form (instants as given, plus sort keys)."""
    if not isinstance(record, dict):
        raise Invalid("a record is a JSON object")
    record_id, kind, data = record.get("id"), record.get("type"), record.get("data")
    if not isinstance(record_id, str) or not ID_RE.match(record_id):
        raise Invalid("id must be 1 to 128 characters of A-Z a-z 0-9 . _ : -")
    if kind not in TYPES:
        raise Invalid(f"unknown type {kind!r}")
    if not isinstance(data, dict):
        raise Invalid("data must be an object")
    start = instant(record.get("start_at"), "start_at")
    end = instant(record["end_at"], "end_at") if record.get("end_at") is not None else None
    if end is not None and end < start:
        raise Invalid("end_at is before start_at")
    source = record.get("source")
    if source is not None and (not isinstance(source, str) or len(source) > 200):
        raise Invalid("source must be a string of at most 200 characters")
    for field in NUMBER_FIELDS.get(kind, ()):
        _number(data.get(field), f"data.{field}")
    if kind == "heart_rate":
        samples = data.get("samples")
        if not isinstance(samples, list) or not samples:
            raise Invalid("data.samples must be a non-empty list")
        for sample in samples:
            if not isinstance(sample, dict):
                raise Invalid("a sample is an object")
            instant(sample.get("at"), "sample.at")
            if not 20 <= _number(sample.get("bpm"), "sample.bpm") <= 260:
                raise Invalid("sample.bpm must be between 20 and 260")
    if kind == "sleep":
        stages = data.get("stages", [])
        if not isinstance(stages, list):
            raise Invalid("data.stages must be a list")
        for stage in stages:
            if not isinstance(stage, dict) or stage.get("stage") not in STAGES:
                raise Invalid("unknown sleep stage")
            instant(stage.get("start_at"), "stage.start_at")
            instant(stage.get("end_at"), "stage.end_at")
    if kind == "exercise":
        name = data.get("exercise_type")
        if not isinstance(name, str) or not re.fullmatch(r"[a-z0-9_]{1,64}", name):
            raise Invalid("data.exercise_type must be a lower case name")
        for field in ("distance_m", "active_kcal", "total_kcal", "elevation_gain_m", "max_speed_mps", "steps"):
            if data.get(field) is not None:
                _number(data[field], f"data.{field}")
    return {
        "id": record_id,
        "type": kind,
        "start_at": record["start_at"],
        "end_at": record.get("end_at"),
        "source": source,
        "data": data,
        "_start": start.astimezone(UTC).isoformat(),
    }


def summarize_heart_rate(record: dict[str, Any]) -> dict[str, Any]:
    values = [s["bpm"] for s in record["data"].get("samples", [])]
    data = {"count": len(values)}
    if values:
        data |= {"min_bpm": min(values), "avg_bpm": round(sum(values) / len(values), 1), "max_bpm": max(values)}
    return {**record, "data": data}


class HealthStore:
    def __init__(self, db: Database) -> None:
        self.db = db

    def write(self, user_id: str, records: list[dict[str, Any]], deleted_ids: list[str]) -> dict[str, int]:
        now = now_iso()
        with self.db.connect() as c:
            for r in records:
                start = r.pop("_start")
                c.execute(
                    "INSERT INTO health_records (user_id, id, type, start_at, source, document, received_at) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, id) DO UPDATE SET type = excluded.type, "
                    "start_at = excluded.start_at, source = excluded.source, document = excluded.document, "
                    "received_at = excluded.received_at",
                    (user_id, r["id"], r["type"], start, r["source"], json.dumps(r, ensure_ascii=False), now),
                )
            deleted = 0
            for record_id in deleted_ids:
                deleted += c.execute(
                    "DELETE FROM health_records WHERE user_id = ? AND id = ?", (user_id, record_id)
                ).rowcount
        return {"stored": len(records), "deleted": deleted}

    def read(
        self,
        user_id: str,
        types: list[str] | None = None,
        start: datetime | None = None,
        end: datetime | None = None,
        limit: int = 200,
        samples: bool = False,
    ) -> dict[str, Any]:
        query, args = "SELECT start_at, document FROM health_records WHERE user_id = ?", [user_id]
        if types:
            query += f" AND type IN ({','.join('?' * len(types))})"
            args += types
        if start is not None:
            query += " AND start_at >= ?"
            args.append(start.astimezone(UTC).isoformat())
        if end is not None:
            query += " AND start_at < ?"
            args.append(end.astimezone(UTC).isoformat())
        with self.db.connect() as c:
            rows = c.execute(query + " ORDER BY start_at DESC, id LIMIT ?", (*args, limit + 1)).fetchall()
        records = [json.loads(r["document"]) for r in rows[:limit]]
        if not samples:
            records = [summarize_heart_rate(r) if r["type"] == "heart_rate" else r for r in records]
        result: dict[str, Any] = {"records": records}
        if len(rows) > limit:
            result["next_before"] = rows[limit - 1]["start_at"]
        return result

    def status(self, user_id: str) -> dict[str, Any]:
        with self.db.connect() as c:
            rows = c.execute(
                "SELECT type, COUNT(*) AS n, MIN(start_at) AS first_at, MAX(start_at) AS last_at, "
                "GROUP_CONCAT(DISTINCT source) AS sources FROM health_records WHERE user_id = ? GROUP BY type",
                (user_id,),
            ).fetchall()
        return {
            "types": {
                r["type"]: {
                    "count": r["n"],
                    "first_at": r["first_at"],
                    "last_at": r["last_at"],
                    "sources": sorted(filter(None, (r["sources"] or "").split(","))),
                }
                for r in rows
            }
        }

    def exercises(self, user_id: str) -> list[dict[str, Any]]:
        """Every activity the phone knows, oldest first."""
        query = "SELECT document FROM health_records WHERE user_id = ? AND type = 'exercise' ORDER BY start_at"
        with self.db.connect() as c:
            return [json.loads(r["document"]) for r in c.execute(query, (user_id,))]

    def summary(self, user_id: str, days: int, now: datetime | None = None) -> dict[str, Any]:
        """docs/health-summary.md: days, trends and heart rate per workout for the last `days` days."""
        now = now or datetime.now(UTC)
        since = (now - timedelta(days=max(days, health_summary.HISTORY_DAYS) + 2)).isoformat()
        kinds = health_summary.USED_TYPES
        with self.db.connect() as c:
            rows = c.execute(
                f"SELECT document FROM health_records WHERE user_id = ? AND start_at >= ? "  # noqa: S608
                f"AND type IN ({','.join('?' * len(kinds))}) ORDER BY start_at",
                (user_id, since, *kinds),
            ).fetchall()
            logged = c.execute("SELECT document FROM live_workouts WHERE user_id = ?", (user_id,)).fetchall()
        records = [json.loads(r["document"]) for r in rows]
        store = Store(self.db)
        typed = {"body_mass": ("body_mass", "kg", 1), "body_fat_ratio": ("body_fat", "percent", 100)}
        for m in store.all("measurement", user_id):
            value = m.get("value")
            if m.get("kind") in typed and m.get("measured_at") and isinstance(value, int | float):
                kind, field, factor = typed[m["kind"]]
                records.append({"type": kind, "start_at": m["measured_at"], "data": {field: value * factor}})
        workouts, cardio = [json.loads(r["document"]) for r in logged], store.all("cardio", user_id)
        separate = {c["id"] for c in stats.separate_sessions(workouts, cardio, store.exercises(user_id))}
        sessions = [w | {"kind": "workout"} for w in workouts]
        sessions += [c | {"kind": "cardio", "in_workout": c["id"] not in separate} for c in cardio]
        return health_summary.summarize(records, sessions, self.status(user_id)["types"], now, days)


def add_health_routes(
    app: FastAPI, db: Database, current_principal: Callable[..., Principal], api_error: type[Exception]
) -> None:
    store = HealthStore(db)
    Who = Annotated[Principal, Depends(current_principal)]

    def when(value: str | None, what: str) -> datetime | None:
        try:
            return instant(value, what) if value else None
        except Invalid as e:
            raise api_error(400, "invalid_instant", str(e)) from e

    @app.post("/api/v1/health/records")
    async def post_records(request: Request, who: Who) -> dict[str, int]:
        if who.actor != "user" or not who.can_write:
            raise api_error(403, "forbidden", "health data needs a read-write token of the user")
        raw = await request.body()
        if len(raw) > MAX_BYTES:
            raise api_error(413, "too_large", "at most 2 MB per request")
        try:
            body = json.loads(raw)
        except ValueError as e:
            raise api_error(400, "invalid_document", "the body is not JSON") from e
        records = body.get("records", []) if isinstance(body, dict) else None
        deleted = body.get("deleted_ids", []) if isinstance(body, dict) else None
        if not isinstance(records, list) or not isinstance(deleted, list) or len(records) > MAX_RECORDS:
            raise api_error(400, "invalid_document", "expected records and deleted_ids lists, at most 1000 records")
        if not all(isinstance(i, str) for i in deleted):
            raise api_error(400, "invalid_document", "deleted_ids are strings")
        checked = []
        for index, record in enumerate(records):
            try:
                checked.append(check(record))
            except Invalid as e:
                raise api_error(400, "invalid_document", f"record {index}: {e}", index=index) from e
        return store.write(who.user_id, checked, deleted)

    @app.get("/api/v1/health/records")
    def get_records(
        who: Who,
        type: Annotated[list[str] | None, Query()] = None,
        from_: Annotated[str | None, Query(alias="from")] = None,
        to: Annotated[str | None, Query()] = None,
        limit: Annotated[int, Query(ge=1, le=1000)] = 200,
        samples: Annotated[bool, Query()] = False,
    ) -> dict[str, Any]:
        if type and not set(type) <= set(TYPES):
            raise api_error(400, "invalid_type", f"types are: {', '.join(TYPES)}")
        return store.read(who.user_id, type, when(from_, "from"), when(to, "to"), limit, samples)

    @app.get("/api/v1/health/status")
    def get_status(who: Who) -> dict[str, Any]:
        return store.status(who.user_id)

    @app.get("/api/v1/health/summary")
    def get_summary(who: Who, days: Annotated[int, Query(ge=1, le=90)] = 14) -> dict[str, Any]:
        return store.summary(who.user_id, days)
