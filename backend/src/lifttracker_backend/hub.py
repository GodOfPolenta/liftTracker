# SPDX-License-Identifier: AGPL-3.0-or-later
"""REST endpoints of docs/api.md 0.3: sync feed, profile, catalog, media, gyms, routines, proposals."""

import json
import re
from collections.abc import Callable
from datetime import datetime
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Query, Request, Response
from fastapi.responses import FileResponse, JSONResponse

from . import activity, cardio, catalog, importer, lifts, loads, progress, stats
from .coach import CoachStore
from .coaching import shown_cardio, shown_heart, shown_profile, shown_routine
from .config import Settings
from .db import FRIEND, Database, Principal, now_iso
from .guard import MAX_IMPORT
from .health import HealthStore
from .heart import HeartReader
from .store import Store, StoreError, parse_time

UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
MEDIA_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
# Folder of each style inside the animations folder.
ANIMATION_STYLES = {"drawn": "", "3d": "3d"}
# The same for the woman, who exists in one style only.
WOMAN_STYLES = {"3d": "3d-woman"}
MEDIA_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "video/mp4": ".mp4",
    "video/webm": ".webm",
}
MAX_USER_MEDIA = 50 * 1024 * 1024
STATUS = {
    "forbidden": 403,
    "not_found": 404,
    "stale_document": 409,
    "conflict": 409,
    "invalid_document": 400,
    "id_mismatch": 400,
    "validation_failed": 400,
}


def add_hub_routes(
    app: FastAPI,
    db: Database,
    settings: Settings,
    current_principal: Callable[..., Principal],
    api_error: type[Exception],
    save_workout: Callable[[str, str, Any], dict[str, str]],
) -> None:
    store = Store(db)
    app.state.store = store
    Who = Annotated[Principal, Depends(current_principal)]

    @app.exception_handler(StoreError)
    async def store_error(_: Request, e: StoreError) -> JSONResponse:
        return JSONResponse({"error": e.code, "message": e.message, **e.extra}, status_code=STATUS.get(e.code, 400))

    def uid(value: str) -> str:
        if not UUID_RE.match(value):
            raise api_error(400, "invalid_id", "ids are UUID strings")
        return value.lower()

    async def body(request: Request) -> Any:
        try:
            return await request.json()
        except ValueError as e:
            raise api_error(400, "invalid_document", "the body is not JSON") from e

    def person(who: Principal, what: str) -> None:
        """Things only the user's own devices may do, so an assistant cannot widen its own rights."""
        if who.actor == "ai":
            raise api_error(403, "forbidden", f"{what} needs a token of the user, not of an assistant")

    def put_logged(kind: str, doc_id: str, who: Principal, doc: Any) -> dict[str, Any]:
        """What an assistant writes here is kept in the change log like its corrections through MCP."""
        if who.actor != "ai":
            return store.put(kind, doc_id, who, doc)
        before = store.get(kind, doc_id, who.user_id)
        saved = store.put(kind, doc_id, who, doc)
        db.log_change(who, "rest", kind, doc_id, None, before)
        return saved

    def found(doc: dict[str, Any] | None, what: str) -> dict[str, Any]:
        if doc is None:
            raise api_error(404, "not_found", f"{what} not found")
        return doc

    def cardio_list(user_id: str, start: datetime | None, end: datetime | None) -> list[dict[str, Any]]:
        sessions = []
        for doc in store.all("cardio", user_id):
            begun = parse_time(doc.get("started_at"))
            if (start is None or begun >= start) and (end is None or begun < end):
                sessions.append(cardio.without_samples(doc))
        return sorted(sessions, key=lambda d: parse_time(d["started_at"]), reverse=True)

    app.state.cardio_list = cardio_list

    @app.get("/api/v1/changes")
    def changes(
        who: Who,
        since: Annotated[int, Query(ge=0)] = 0,
        limit: Annotated[int, Query(ge=1, le=1000)] = 500,
    ) -> dict[str, Any]:
        return store.changes(who.user_id, since, limit)

    @app.get("/api/v1/me")
    def me(who: Who) -> dict[str, Any]:
        return {
            "id": who.user_id,
            "name": who.user_name,
            "role": db.role(who.user_id),
            "token": {"scope": who.scope, "actor": who.actor},
            "profile": shown_profile(who, store.profile(who.user_id)),
            "animation_styles": animation_styles(),
        }

    @app.put("/api/v1/me/profile")
    async def put_profile(request: Request, who: Who) -> dict[str, Any]:
        person(who, "changing the profile")
        doc = await body(request)
        if isinstance(doc, dict):
            doc = {**doc, "id": who.user_id}
        return store.put("profile", who.user_id, who, doc)

    # Catalog and media.

    @app.get("/api/v1/exercises")
    def exercises(request: Request, who: Who) -> Response:
        custom = store.all("exercise", who.user_id, include_deleted=True)
        stamp = max((d.get("updated_at", "") for d in custom), default="")
        version = catalog.builtin()[1]
        etag = f'"{version}-{len(custom)}-{stamp}"'
        if request.headers.get("if-none-match") == etag:
            return Response(status_code=304, headers={"ETag": etag})
        items = [*catalog.builtin()[0].values(), *({**d, "source": "custom"} for d in custom)]
        return JSONResponse({"catalog_version": version, "exercises": items}, headers={"ETag": etag})

    @app.put("/api/v1/exercises/{exercise_id}")
    async def put_exercise(exercise_id: str, request: Request, who: Who) -> dict[str, Any]:
        exercise_id = uid(exercise_id)
        if catalog.is_builtin(exercise_id):
            raise api_error(403, "forbidden", "built-in exercises cannot be changed")
        doc = await body(request)
        if isinstance(doc, dict) and not (isinstance(doc.get("name_en"), str) and doc["name_en"].strip()):
            raise api_error(400, "invalid_document", "an exercise needs name_en")
        return put_logged("exercise", exercise_id, who, doc)

    def media_index() -> dict[str, str]:
        try:
            data = json.loads((settings.media_dir / "media.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
        return {str(k).lower(): str(v) for k, v in data.items()} if isinstance(data, dict) else {}

    def user_media(user_id: str, exercise_id: str) -> Any:
        folder = settings.user_media_dir / user_id
        return next(iter(sorted(folder.glob(f"{exercise_id}.*"))), None) if folder.is_dir() else None

    def animations() -> dict[str, dict[str, Any]]:
        folder = settings.animations_dir
        try:
            data = json.loads((folder / "index.json").read_text(encoding="utf-8")) if folder else {}
        except (OSError, ValueError):
            return {}
        return data if isinstance(data, dict) else {}

    def animation_styles() -> list[str]:
        """Styles with at least one shipped file; `drawn` is the default one."""
        folder = settings.animations_files_dir
        if folder is None:
            return []
        return [style for style, sub in ANIMATION_STYLES.items() if next((folder / sub).glob("*.webp"), None)]

    def animation(
        user_id: str,
        exercise_id: str,
        view: str | None,
        style: str | None,
        gear: str | None,
        model: str | None,
    ) -> FileResponse | None:
        """The shipped animation of an exercise: by catalog id, or by the name of a custom exercise.

        An exercise that lacks the style asked for is shown in the one it has, and one that exists on a
        single kind of equipment is shown on that. The woman is sent where she exists, the man elsewhere."""
        folder = settings.animations_files_dir
        if folder is None:
            return None
        names: set[str] = set()
        builtin = catalog.builtin()[0].get(exercise_id)
        source_ref = builtin["source_ref"] if builtin else None
        if builtin is None:
            doc = store.exercises(user_id).get(exercise_id) or store.exercise_in_workouts(user_id, exercise_id) or {}
            names = {str(doc[k]).strip().lower() for k in ("name_en", "name", "name_it") if doc.get(k)}
        profile = store.profile(user_id)
        chosen = profile.get("animation_gears")
        wanted = gear or (chosen.get(source_ref) if isinstance(chosen, dict) else None)
        wanted = wanted or profile.get("animation_gear") or "home"
        model = model or profile.get("figure_model") or ("woman" if profile.get("sex") == "female" else "man")
        # A stable sort: with the same exercise at home and in a gym, the one for this profile comes first.
        for key, entry in sorted(animations().items(), key=lambda e: e[1].get("gear", "home") != wanted):
            if not (
                key == source_ref
                or exercise_id in entry.get("exercise_ids", [])
                or source_ref in entry.get("free_exercise_db", [])
                or names & set(entry.get("names", []))
            ):
                continue
            # Marked "home", it is not the machine: nothing is better than the wrong equipment. An own exercise
            # named after that equipment means it.
            if wanted == "gym" and source_ref and entry.get("gear") == "home":
                continue
            if not MEDIA_RE.match(key):
                return None
            found = {
                name: [v for v in ("front", "back") if (folder / sub / f"{key}-{v}.webp").is_file()]
                for name, sub in ANIMATION_STYLES.items()
            }
            styles = [name for name, sides in found.items() if sides]
            if not styles:
                return None
            used = style if style in styles else styles[0]
            sub, who_shown = ANIMATION_STYLES[used], "man"
            woman = WOMAN_STYLES.get(used) if model == "woman" else None
            if woman and all((folder / woman / f"{key}-{v}.webp").is_file() for v in found[used]):
                sub, who_shown = woman, "woman"
            views = found[used]
            shown = view if view in views else entry.get("main") if entry.get("main") in views else views[0]
            headers = {
                "Cache-Control": "private, max-age=86400",
                "X-Media-View": shown,
                "X-Media-Views": ",".join(views),
                "X-Media-Style": used,
                "X-Media-Model": who_shown,
            }
            return FileResponse(folder / sub / f"{key}-{shown}.webp", headers=headers)
        return None

    @app.get("/api/v1/media/{media_ref}")
    def get_media(
        media_ref: str,
        who: Who,
        view: str | None = None,
        style: str | None = None,
        gear: str | None = None,
        model: str | None = None,
    ) -> FileResponse:
        """The user's own clip for an exercise id, else the installed file, else the shipped animation."""
        if not MEDIA_RE.match(media_ref):
            raise api_error(404, "not_found", "media not found")
        own = user_media(who.user_id, media_ref.lower()) if UUID_RE.match(media_ref) else None
        if own is not None:
            return FileResponse(own, headers={"Cache-Control": "private, max-age=3600"})
        name = media_index().get(media_ref.lower(), media_ref)
        path = settings.media_dir / name
        if not MEDIA_RE.match(name) or name == "media.json" or not path.is_file():
            shipped = None
            if UUID_RE.match(media_ref):
                shipped = animation(who.user_id, media_ref.lower(), view, style, gear, model)
            if shipped is None:
                raise api_error(404, "not_found", "media not found")
            return shipped
        return FileResponse(path, headers={"Cache-Control": "private, max-age=86400"})

    @app.put("/api/v1/exercises/{exercise_id}/media")
    async def put_media(exercise_id: str, request: Request, who: Who) -> dict[str, Any]:
        exercise_id = uid(exercise_id)
        if not who.can_write:
            raise api_error(403, "forbidden", "this token cannot write")
        if exercise_id not in store.exercises(who.user_id):
            raise api_error(404, "not_found", "exercise not found")
        suffix = MEDIA_TYPES.get(request.headers.get("content-type", "").split(";")[0].strip().lower())
        if suffix is None:
            raise api_error(415, "unsupported_media_type", f"use one of {sorted(MEDIA_TYPES)}")
        folder = settings.user_media_dir / who.user_id
        folder.mkdir(parents=True, exist_ok=True)
        tmp = folder / f"{exercise_id}.part"
        size = 0
        try:
            with tmp.open("wb") as f:
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > MAX_USER_MEDIA:
                        raise api_error(413, "too_large", "the file exceeds 50 MB")
                    f.write(chunk)
            for old in folder.glob(f"{exercise_id}.*"):
                if old != tmp:
                    old.unlink()
            tmp.replace(folder / f"{exercise_id}{suffix}")
        finally:
            tmp.unlink(missing_ok=True)
        return {"exercise_id": exercise_id, "media_ref": exercise_id, "size_bytes": size}

    # Gyms.

    @app.get("/api/v1/gyms")
    def gyms(who: Who) -> dict[str, Any]:
        return {"gyms": store.all("gym", who.user_id)}

    @app.get("/api/v1/gyms/{gym_id}")
    def get_gym(gym_id: str, who: Who) -> dict[str, Any]:
        return found(store.get("gym", uid(gym_id), who.user_id), "gym")

    @app.put("/api/v1/gyms/{gym_id}")
    async def put_gym(gym_id: str, request: Request, who: Who) -> dict[str, Any]:
        doc = await body(request)
        # A shared gym is read by other users too: a malformed one must not reach them.
        items = doc.get("equipment", []) if isinstance(doc, dict) else []
        if not isinstance(items, list) or not all(
            isinstance(i, dict) and isinstance(i.get("attributes") or {}, dict) for i in items
        ):
            raise api_error(400, "invalid_document", "equipment must be a list of objects")
        return put_logged("gym", uid(gym_id), who, doc)

    @app.get("/api/v1/gyms/{gym_id}/loads")
    def gym_loads(
        gym_id: str,
        who: Who,
        kind: Annotated[str, Query(pattern="^(barbell|dumbbell|plates)$")],
        equipment_id: str | None = None,
    ) -> dict[str, Any]:
        gym = found(store.get("gym", uid(gym_id), who.user_id), "gym")
        if kind == "barbell":
            return {"loads_kg": loads.barbell_totals(gym, equipment_id), "load_mode": "total"}
        if kind == "dumbbell":
            return {"loads_kg": loads.dumbbell_loads(gym), "load_mode": "per_hand"}
        return {"loads_kg": loads.plate_side_loads(gym), "load_mode": "per_side"}

    # Routines and folders.

    @app.get("/api/v1/routines")
    def routines(who: Who) -> dict[str, Any]:
        return {"routines": [shown_routine(who, r) for r in store.all("routine", who.user_id)]}

    @app.get("/api/v1/routines/{routine_id}")
    def get_routine(routine_id: str, who: Who) -> dict[str, Any]:
        return shown_routine(who, found(store.get("routine", uid(routine_id), who.user_id), "routine"))

    @app.put("/api/v1/routines/{routine_id}")
    async def put_routine(routine_id: str, request: Request, who: Who) -> dict[str, Any]:
        if not (who.direct and store.profile(who.user_id).get("ai_can_apply")):
            person(who, "changing a routine without a proposal")
        return store.put("routine", uid(routine_id), who, await body(request))

    @app.get("/api/v1/routines/{routine_id}/revisions")
    def routine_revisions(routine_id: str, who: Who) -> dict[str, Any]:
        return {"revisions": store.revisions(uid(routine_id), who.user_id)}

    @app.get("/api/v1/routines/{routine_id}/revisions/{number}")
    def routine_revision(routine_id: str, number: int, who: Who) -> dict[str, Any]:
        return store.revision(uid(routine_id), number, who.user_id)

    @app.get("/api/v1/folders")
    def folders(who: Who) -> dict[str, Any]:
        return {"folders": store.all("folder", who.user_id)}

    @app.put("/api/v1/folders/{folder_id}")
    async def put_folder(folder_id: str, request: Request, who: Who) -> dict[str, Any]:
        return put_logged("folder", uid(folder_id), who, await body(request))

    @app.get("/api/v1/measurements")
    def measurements(who: Who) -> dict[str, Any]:
        return {"measurements": store.all("measurement", who.user_id)}

    @app.put("/api/v1/measurements/{measurement_id}")
    async def put_measurement(measurement_id: str, request: Request, who: Who) -> dict[str, Any]:
        return put_logged("measurement", uid(measurement_id), who, await body(request))

    # Proposals.

    def when(value: str | None, what: str) -> datetime | None:
        try:
            return parse_time(value) if value else None
        except (StoreError, ValueError) as e:
            raise api_error(400, "invalid_instant", f"{what} is not an instant") from e

    @app.get("/api/v1/cardio")
    def cardio_sessions(
        who: Who,
        from_: Annotated[str | None, Query(alias="from")] = None,
        to: Annotated[str | None, Query()] = None,
    ) -> dict[str, Any]:
        sessions = cardio_list(who.user_id, when(from_, "from"), when(to, "to"))
        return {"sessions": [shown_cardio(who, s) for s in sessions]}

    @app.get("/api/v1/cardio/{session_id}")
    def cardio_session(session_id: str, who: Who) -> dict[str, Any]:
        return shown_cardio(who, found(store.get("cardio", uid(session_id), who.user_id), "cardio session"))

    @app.put("/api/v1/cardio/{session_id}")
    async def put_cardio_session(session_id: str, request: Request, who: Who) -> dict[str, Any]:
        doc = await body(request)
        cardio.check(doc)
        return put_logged("cardio", uid(session_id), who, doc)

    @app.post("/api/v1/import/workouts-csv")
    async def import_workouts_csv(
        request: Request,
        who: Who,
        time_zone: Annotated[str, Query()] = "UTC",
        dry_run: Annotated[bool, Query()] = False,
    ) -> dict[str, Any]:
        person(who, "importing a history")
        if not who.can_write:
            raise api_error(403, "forbidden", "this token cannot write")
        raw = await request.body()
        if len(raw) > MAX_IMPORT:
            raise api_error(413, "too_large", "the file is larger than 20 MB")
        try:
            text = raw.decode("utf-8-sig")
            now = now_iso()
            with db.connect() as c:
                rows = c.execute("SELECT started_at FROM workouts WHERE user_id = ?", (who.user_id,)).fetchall()
            new, customs, report = importer.plan(
                text, time_zone, who.user_id, store.exercises(who.user_id), now, [r["started_at"] for r in rows]
            )
        except UnicodeDecodeError as e:
            raise api_error(400, "unsupported_file", "the file is not UTF-8 text") from e
        except importer.ImportFailed as e:
            raise api_error(400, e.code, e.message) from e
        report |= {"dry_run": dry_run}
        if not dry_run:
            for exercise in customs:
                store.put("exercise", exercise["id"], who, exercise)
            for document in new:
                save_workout(who.user_id, document["id"], document)
        return report

    def history(user_id: str) -> list[dict[str, Any]]:
        with db.connect() as c:
            rows = c.execute("SELECT document FROM live_workouts WHERE user_id = ?", (user_id,)).fetchall()
        return [json.loads(r["document"]) for r in rows]

    @app.get("/api/v1/stats/workouts/{workout_id}")
    def workout_stats(workout_id: str, who: Who) -> dict[str, Any]:
        workouts = history(who.user_id)
        result = found(stats.workout_stats(workouts, uid(workout_id), store.exercises(who.user_id)), "workout")
        document = next(w for w in workouts if str(w.get("id", "")).lower() == uid(workout_id))
        return result | {"heart": shown_heart(who, HeartReader(db, who.user_id).workout(document))}

    @app.get("/api/v1/stats/heart")
    def heart_stats(who: Who) -> dict[str, Any]:
        everything, exercises = history(who.user_id), store.exercises(who.user_id)
        return HeartReader(db, who.user_id).trend(everything, store.all("cardio", who.user_id), exercises)

    @app.get("/api/v1/stats/exercises/{exercise_id}")
    def exercise_stats(exercise_id: str, who: Who) -> dict[str, Any]:
        exercise_id = uid(exercise_id)
        workouts = history(who.user_id)
        best, events = stats.records(workouts)
        return {
            "exercise_id": exercise_id,
            "sessions": stats.exercise_sessions(workouts, exercise_id),
            "records": best.get(exercise_id, {}).get("records", {}),
            "record_history": [e for e in events if e["exercise_id"] == exercise_id and e["kind"] != "reps_at_load"],
        }

    @app.get("/api/v1/stats/periods")
    def period_stats(
        who: Who,
        group: Annotated[str, Query(pattern="^(day|week|month)$")] = "week",
        time_zone: Annotated[str, Query()] = "UTC",
    ) -> dict[str, Any]:
        cardio = store.all("cardio", who.user_id)
        periods = stats.periods(history(who.user_id), store.exercises(who.user_id), group, time_zone, cardio)
        return {"group": group, "periods": periods}

    @app.get("/api/v1/stats/progress")
    def progress_stats(
        who: Who,
        weeks: Annotated[int, Query(ge=0, le=260)] = 12,
        time_zone: Annotated[str, Query()] = "UTC",
    ) -> dict[str, Any]:
        everything, exercises = history(who.user_id), store.exercises(who.user_id)
        return progress.overview(everything, store.all("cardio", who.user_id), exercises, weeks, time_zone)

    @app.get("/api/v1/stats/lifts")
    def lift_stats(who: Who, time_zone: Annotated[str, Query()] = "UTC") -> dict[str, Any]:
        return lifts.lifts(history(who.user_id), store.exercises(who.user_id), time_zone)

    @app.get("/api/v1/stats/activity")
    def activity_stats(who: Who, time_zone: Annotated[str, Query()] = "UTC") -> dict[str, Any]:
        recorded = store.all("cardio", who.user_id)
        records = HealthStore(db).exercises(who.user_id) if who.level != FRIEND else []
        exercises = store.exercises(who.user_id)
        return activity.activity(history(who.user_id), recorded, records, exercises, time_zone)

    # Coach notes and comments: the assistant writes them through MCP, the person here.

    coach = CoachStore(db)

    @app.get("/api/v1/coach/notes")
    def coach_notes(who: Who) -> dict[str, Any]:
        return {"notes": coach.notes(who.user_id)}

    @app.put("/api/v1/coach/notes/{note_id}")
    async def put_coach_note(note_id: str, request: Request, who: Who) -> dict[str, Any]:
        person(who, "editing the notes here")
        return coach.put_note(who, uid(note_id), await body(request))

    @app.get("/api/v1/coach/comments")
    def coach_comments(who: Who, target_id: Annotated[str | None, Query()] = None) -> dict[str, Any]:
        return {"comments": coach.comments(who.user_id, target_id)}

    @app.put("/api/v1/coach/comments/{comment_id}")
    async def put_coach_comment(comment_id: str, request: Request, who: Who) -> dict[str, Any]:
        person(who, "editing the comments here")
        return coach.put_comment(who, uid(comment_id), await body(request))

    @app.get("/api/v1/proposals")
    def proposals(who: Who, status: Annotated[str | None, Query()] = None) -> dict[str, Any]:
        return {"proposals": store.proposals(who, status)}

    @app.get("/api/v1/proposals/{proposal_id}")
    def get_proposal(proposal_id: str, who: Who) -> dict[str, Any]:
        return store.proposal(uid(proposal_id), who)

    @app.post("/api/v1/proposals/{proposal_id}/decision")
    async def decide(proposal_id: str, request: Request, who: Who) -> dict[str, Any]:
        person(who, "deciding a proposal")
        doc = await body(request)
        decision = doc.get("decision") if isinstance(doc, dict) else None
        if decision not in ("approve", "reject"):
            raise api_error(400, "validation_failed", "decision must be approve or reject")
        return store.decide(who, uid(proposal_id), decision)
