# SPDX-License-Identifier: AGPL-3.0-or-later
"""Groups, friends and coaches: who may see whom (docs/api.md, "Groups" and "Seeing someone else"; ADR 0025)."""

import json
import re
import sqlite3
import uuid
from collections import defaultdict
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Request

from .codes import Attempts, clean_code, new_code
from .db import COACH, FRIEND, Database, Principal, _iso, hash_token, next_seq, now_iso
from .stats import counted, is_cardio, separate_sessions
from .store import Store, of_deleted_workouts, parse_time

PERSON_HEADER = "x-person"
_ID = r"[^/]+"

#: What may be asked for in the place of someone else. Whatever is not here is refused, a new route too.
FRIEND_ROUTES = (
    ("GET", re.compile(r"/api/v1/(changes|me|exercises|gyms|routines|folders|workouts|cardio)")),
    ("GET", re.compile(rf"/api/v1/(media|gyms|routines|workouts|cardio)/{_ID}")),
    ("GET", re.compile(rf"/api/v1/stats/((workouts|exercises)/{_ID}|periods|progress|lifts|activity)")),
)
COACH_ROUTES = (
    *FRIEND_ROUTES,
    ("GET", re.compile(rf"/api/v1/(gyms/{_ID}/loads|routines/{_ID}/revisions(/{_ID})?|proposals(/{_ID})?)")),
    ("GET", re.compile(r"/api/v1/(measurements|stats/heart|coach/(notes|comments)|health/(records|status|summary))")),
    ("PUT", re.compile(rf"/api/v1/(routines|folders|exercises|coach/comments)/{_ID}")),
    ("POST", re.compile(rf"/api/v1/proposals/{_ID}/decision")),
)

#: The tools the assistant of a coach may use for someone else (docs/mcp.md, "For a coach").
COACH_TOOLS = frozenset(
    {
        "list_workouts",
        "get_workout",
        "get_exercise_history",
        "get_stats",
        "get_health_overview",
        "get_health_summary",
        "list_health_records",
        "list_cardio_sessions",
        "get_cardio_session",
        "search_exercises",
        "get_equipment",
        "list_routines",
        "get_routine",
        "get_routine_guide",
        "validate_routine",
        "propose_routine",
        "propose_routine_patch",
        "list_proposals",
        "withdraw_proposal",
        "get_coach_context",
        "get_progression",
        "compare_with_plan",
        "save_coach_note",
        "delete_coach_note",
        "add_coach_comment",
        "list_coach_comments",
    }
)

#: The only part of a profile a friend gets: what the app needs to show the pages.
FRIEND_PROFILE = frozenset(
    {
        "id",
        "updated_at",
        "default_gym_id",
        "default_rest_s",
        "animation_style",
        "animation_gear",
        "animation_gears",
        "figure_style",
    }
)


def allowed(method: str, path: str, level: str) -> bool:
    rules = COACH_ROUTES if level == COACH else FRIEND_ROUTES
    return any(method == m and pattern.fullmatch(path) for m, pattern in rules)


#: What each person lets their friends see or not (docs/api.md, "Groups"); each is a column of `users`.
HEART, ROUTINE_NOTES, SESSION_NOTES = CHOICES = ("heart_rate", "routine_notes", "session_notes")


def friends_see(c: sqlite3.Connection, user_id: str) -> dict[str, bool]:
    columns = ", ".join(f"friends_{k} AS {k}" for k in CHOICES)
    row = c.execute(f"SELECT {columns} FROM users WHERE id = ?", (user_id,)).fetchone()  # noqa: S608 (constants)
    return {k: bool(row[k]) for k in CHOICES}


def _hidden(who: Principal, what: str) -> bool:
    return who.level == FRIEND and what not in who.sees


def _without(doc: dict[str, Any], *keys: str) -> dict[str, Any]:
    return {k: v for k, v in doc.items() if k not in keys}


def shown_workout(who: Principal, doc: dict[str, Any]) -> dict[str, Any]:
    """How the person felt, pain included, is not for friends; heart rate and notes only if the person says so."""
    if who.level != FRIEND:
        return doc
    session, routine = _hidden(who, SESSION_NOTES), _hidden(who, ROUTINE_NOTES)

    def shown_exercise(entry: dict[str, Any]) -> dict[str, Any]:
        # The note of an exercise that comes from no routine was written that day.
        from_routine = bool(entry.get("planned_key"))
        if session:
            entry = {
                **_without(entry, "session_notes"),
                "sets": [_without(s, "notes") for s in entry.get("sets") or []],
            }
        return _without(entry, "notes") if (routine if from_routine else session) else entry

    doc = _without(doc, "feedback", *(["heart_rate"] if _hidden(who, HEART) else []), *(["notes"] if session else []))
    return {**doc, "exercises": [shown_exercise(e) for e in doc.get("exercises") or []]}


def shown_routine(who: Principal, doc: dict[str, Any]) -> dict[str, Any]:
    if who.level == FRIEND:
        # Who gave a routine to this person is between the two of them.
        doc = _without(doc, "received")
    content = doc.get("content")
    if not _hidden(who, ROUTINE_NOTES) or not isinstance(content, dict):
        return doc
    exercises = [_without(e, "notes") for e in content.get("exercises") or []]
    return {**doc, "content": {**_without(content, "notes"), "exercises": exercises}}


def shown_cardio(who: Principal, doc: dict[str, Any]) -> dict[str, Any]:
    if _hidden(who, SESSION_NOTES):
        doc = _without(doc, "notes")
    if not _hidden(who, HEART):
        return doc
    doc = _without(doc, "hr_source", "hr_target")
    # `samples` is missing from the list of the sessions.
    parts = {"summary": ("avg_hr_bpm", "max_hr_bpm"), "samples": ("hr_bpm",)}
    return doc | {k: _without(doc[k], *keys) for k, keys in parts.items() if isinstance(doc.get(k), dict)}


def shown_heart(who: Principal, heart: Any) -> Any:
    return None if _hidden(who, HEART) else heart


def shown_profile(who: Principal, profile: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in profile.items() if k in FRIEND_PROFILE} if who.level == FRIEND else profile


#: Coach of a group and its members, consent or not.
COACHED = (
    "(SELECT DISTINCT m.user_id AS user_id, g.coach_id AS coach_id FROM groups g "
    "JOIN memberships m ON m.group_id = g.id WHERE g.coach_id IS NOT NULL AND g.coach_id <> m.user_id)"
)

#: The same, with the coaches a person accepted by invitation, who need no group.
COACHES = f"({COACHED[1:-1]} UNION SELECT user_id, coach_id FROM coaching WHERE invited = 1)"  # noqa: S608 (a constant)

#: How long an invitation to be coached can be accepted: a link may be opened days after it was sent.
INVITATION_LIFE = timedelta(days=7)
#: Open invitations of one person; one more takes the place of the oldest.
MAX_INVITATIONS = 20


def _names(rows: list[sqlite3.Row]) -> list[dict[str, Any]]:
    return [
        {
            "id": r["id"],
            "name": r["name"],
            "accepted": r["accepted_at"] is not None,
            "accepted_at": r["accepted_at"],
            "invited": bool(r["invited"]),
        }
        for r in rows
    ]


def coaches(c: sqlite3.Connection, user_id: str) -> list[dict[str, Any]]:
    """The coaches of a person: of their groups, with the answer to each, and those accepted by invitation."""
    query = (
        f"SELECT u.id, u.name, k.accepted_at, k.invited FROM {COACHES} p JOIN users u ON u.id = p.coach_id "  # noqa: S608
        "LEFT JOIN coaching k ON k.user_id = p.user_id AND k.coach_id = p.coach_id WHERE p.user_id = ? ORDER BY u.name"
    )
    return _names(c.execute(query, (user_id,)).fetchall())


def athletes(c: sqlite3.Connection, coach_id: str) -> list[dict[str, Any]]:
    query = (
        f"SELECT u.id, u.name, k.accepted_at, k.invited FROM {COACHES} p JOIN users u ON u.id = p.user_id "  # noqa: S608
        "LEFT JOIN coaching k ON k.user_id = p.user_id AND k.coach_id = p.coach_id WHERE p.coach_id = ? ORDER BY u.name"
    )
    return _names(c.execute(query, (coach_id,)).fetchall())


def friends(c: sqlite3.Connection, user_id: str) -> list[dict[str, Any]]:
    """Who shares with a group this person shares with too: friends see each other, or neither sees the other."""
    rows = c.execute(
        "SELECT DISTINCT u.id, u.name FROM memberships me JOIN memberships o ON o.group_id = me.group_id "
        "JOIN users u ON u.id = o.user_id "
        "WHERE me.user_id = ? AND me.friends = 1 AND o.friends = 1 AND o.user_id <> me.user_id ORDER BY u.name",
        (user_id,),
    ).fetchall()
    return [dict(r) for r in rows]


def _picture(workout: dict[str, Any], exercises: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """The muscles of a workout or, with one exercise or no muscles, the exercise its picture is taken from."""
    sets: dict[str, float] = {}
    entries = workout.get("exercises") or []
    for entry in entries:
        known = exercises.get(str((entry.get("exercise") or {}).get("id", "")).lower()) or {}
        done = sum(1 for s in entry.get("sets") or [] if counted(s))
        if done == 0 or is_cardio(entry, exercises):
            continue
        for field, share in (("primary_muscles", 1), ("secondary_muscles", 0.5)):
            for muscle in known.get(field) or []:
                sets[muscle] = sets.get(muscle, 0) + done * share
    first = (entries[0].get("exercise") or {}) if entries and (len(entries) == 1 or not sets) else None
    shown = first and {k: first.get(k) for k in ("name", "name_it", "source_ref")}
    return {"sets_per_muscle": sets, "exercise": shown or None}


def last_done(store: Store, user_id: str) -> dict[str, Any] | None:
    """The last thing a person did, a workout or a cardio session recorded on its own."""
    with store.db.connect() as c:
        gone = of_deleted_workouts(c, user_id)
        workouts, cardio = (
            [json.loads(r["document"]) for r in c.execute(query, (user_id,)).fetchall()]
            for query in (
                "SELECT document FROM live_workouts WHERE user_id = ? AND ended_at IS NOT NULL "
                "ORDER BY julianday(started_at) DESC LIMIT 5",
                "SELECT document FROM docs WHERE kind = 'cardio' AND user_id = ? AND deleted = 0 "
                "ORDER BY julianday(json_extract(document, '$.started_at')) DESC LIMIT 5",
            )
        )
    if not workouts and not cardio:
        return None
    exercises = store.exercises(user_id)
    kept = [d for d in cardio if str(d.get("id", "")).lower() not in gone]
    alone = separate_sessions(workouts, kept, exercises)[:1]
    last = max([*workouts[:1], *alone], key=lambda d: parse_time(d.get("started_at")), default=None)
    if last is None:
        return None
    shown = {"name": last.get("name") or "", "started_at": last["started_at"]}
    if alone and last is alone[0]:
        return {**shown, "kind": last.get("kind"), "sets_per_muscle": {}, "exercise": None}
    return {**shown, "kind": None, **_picture(last, exercises)}


def end_old_answers(c: sqlite3.Connection) -> None:
    """A yes to the coach of a group ends with the last group that has both: later the person is asked again."""
    c.execute(f"DELETE FROM coaching WHERE invited = 0 AND (user_id, coach_id) NOT IN {COACHED}")  # noqa: S608 (a constant)


def join_group(c: sqlite3.Connection, group_id: str, user_id: str) -> bool:
    """False when the person was in it already."""
    row = (group_id, user_id)
    joined = c.execute("INSERT OR IGNORE INTO memberships (group_id, user_id) VALUES (?, ?)", row).rowcount
    # The gyms that come into sight are older than what the devices have already read.
    for gym in c.execute("SELECT gym_id FROM gym_shares WHERE group_id = ?", (group_id,)).fetchall():
        c.execute("UPDATE docs SET seq = ? WHERE kind = 'gym' AND id = ?", (next_seq(c), gym["gym_id"]))
    return bool(joined)


def leave_group(c: sqlite3.Connection, group_id: str, user_id: str) -> None:
    c.execute("DELETE FROM memberships WHERE group_id = ? AND user_id = ?", (group_id, user_id))
    # The gyms the person had shared with this group go with them.
    gyms = c.execute(
        "SELECT d.id, d.document FROM gym_shares s JOIN docs d ON d.kind = 'gym' AND d.id = s.gym_id "
        "WHERE s.group_id = ? AND d.user_id = ?",
        (group_id, user_id),
    ).fetchall()
    for gym in gyms:
        doc = json.loads(gym["document"])
        doc["group_ids"] = [g for g in doc.get("group_ids", []) if g != group_id]
        doc["shared"] = bool(doc["group_ids"])
        c.execute("DELETE FROM gym_shares WHERE gym_id = ? AND group_id = ?", (gym["id"], group_id))
        c.execute(
            "UPDATE docs SET document = ?, shared = ?, seq = ? WHERE kind = 'gym' AND id = ?",
            (json.dumps(doc, ensure_ascii=False), int(doc["shared"]), next_seq(c), gym["id"]),
        )
    end_old_answers(c)


def acting(db: Database, who: Principal, person_id: str) -> Principal | None:
    """This user in the place of another one, as their coach or their friend; None when neither."""
    person_id = person_id.strip().lower()
    if who.actor == "ai" and not who.coached:
        return None
    with db.connect() as c:
        person = c.execute("SELECT id, name FROM users WHERE id = ?", (person_id,)).fetchone()
        if person is None:
            return None
        if any(coach["id"] == who.user_id and coach["accepted"] for coach in coaches(c, person_id)):
            actor = "coach" if who.actor == "user" else who.actor
            # What the assistant of a coach writes always waits for the coach, whatever the person allows their own.
            return Principal(person_id, person["name"], who.scope, actor, COACH, who.health, direct=actor != "ai")
        # An assistant works for a coach, not for a curious friend.
        if who.actor == "user" and person_id in {f["id"] for f in friends(c, who.user_id)}:
            sees = frozenset(k for k, yes in friends_see(c, person_id).items() if yes)
            return Principal(person_id, person["name"], "read", "friend", FRIEND, sees=sees)
    return None


def add_coaching_routes(
    app: FastAPI,
    db: Database,
    own: Any,
    admin: Any,
    body: Callable[[Request], Awaitable[dict[str, Any]]],
    text: Callable[[dict[str, Any], str], str],
    api_error: type[Exception],
) -> None:
    Own = Annotated[Principal, Depends(own)]
    Admin = Annotated[Principal, Depends(admin)]
    store = Store(db)

    def group_row(c: sqlite3.Connection, group_id: str) -> sqlite3.Row:
        row = c.execute("SELECT id, name, coach_id FROM groups WHERE id = ?", (group_id,)).fetchone()
        if row is None:
            raise api_error(404, "not_found", "group not found")
        return row

    def is_person(c: sqlite3.Connection, user_id: Any) -> bool:
        return isinstance(user_id, str) and bool(c.execute("SELECT 1 FROM users WHERE id = ?", (user_id,)).fetchone())

    def yes_or_no(doc: dict[str, Any], field: str) -> bool:
        if not isinstance(doc.get(field), bool):
            raise api_error(400, "invalid_document", f"{field} must be true or false")
        return doc[field]

    @app.get("/api/v1/groups")
    def groups(_: Admin) -> dict[str, Any]:
        with db.connect() as c:
            rows = c.execute("SELECT id, name, coach_id FROM groups ORDER BY created_at, rowid").fetchall()
        return {"groups": [dict(r) for r in rows]}

    @app.post("/api/v1/groups")
    async def add_group(request: Request, _: Admin) -> dict[str, Any]:
        group = {"id": str(uuid.uuid4()), "name": text(await body(request), "name"), "coach_id": None}
        with db.connect() as c:
            c.execute(
                "INSERT INTO groups (id, name, created_at) VALUES (?, ?, ?)", (group["id"], group["name"], now_iso())
            )
        return group

    @app.patch("/api/v1/groups/{group_id}")
    async def change_group(group_id: str, request: Request, _: Admin) -> dict[str, Any]:
        doc = await body(request)
        name = text(doc, "name") if "name" in doc else None
        with db.connect() as c:
            group_row(c, group_id)
            if name is not None:
                c.execute("UPDATE groups SET name = ? WHERE id = ?", (name, group_id))
            if "coach_id" in doc:
                if doc["coach_id"] is not None and not is_person(c, doc["coach_id"]):
                    raise api_error(404, "not_found", "person not found")
                c.execute("UPDATE groups SET coach_id = ? WHERE id = ?", (doc["coach_id"], group_id))
                end_old_answers(c)
            return dict(group_row(c, group_id))

    @app.delete("/api/v1/groups/{group_id}")
    def delete_group(group_id: str, _: Admin) -> dict[str, str]:
        with db.connect() as c:
            group_row(c, group_id)
            if c.execute("SELECT 1 FROM memberships WHERE group_id = ? LIMIT 1", (group_id,)).fetchone():
                raise api_error(409, "not_empty", "there is still someone in this group")
            c.execute("DELETE FROM gym_shares WHERE group_id = ?", (group_id,))
            c.execute("DELETE FROM groups WHERE id = ?", (group_id,))
        return {"id": group_id}

    def check_member(c: sqlite3.Connection, group_id: str, user_id: str) -> None:
        group_row(c, group_id)
        if not is_person(c, user_id):
            raise api_error(404, "not_found", "person not found")

    @app.put("/api/v1/groups/{group_id}/members/{user_id}")
    def add_member(group_id: str, user_id: str, _: Admin) -> dict[str, str]:
        with db.connect() as c:
            check_member(c, group_id, user_id)
            join_group(c, group_id, user_id)
        return {"group_id": group_id, "user_id": user_id}

    @app.delete("/api/v1/groups/{group_id}/members/{user_id}")
    def remove_member(group_id: str, user_id: str, _: Admin) -> dict[str, str]:
        with db.connect() as c:
            check_member(c, group_id, user_id)
            leave_group(c, group_id, user_id)
        return {"group_id": group_id, "user_id": user_id}

    def around(c: sqlite3.Connection, user_id: str) -> dict[str, Any]:
        rows = c.execute(
            "SELECT g.id, g.name, m.friends FROM groups g JOIN memberships m ON m.group_id = g.id "
            "WHERE m.user_id = ? ORDER BY g.created_at, g.rowid",
            (user_id,),
        ).fetchall()
        return {
            "groups": [{**dict(r), "friends": bool(r["friends"])} for r in rows],
            "friends_see": friends_see(c, user_id),
            "friends": friends(c, user_id),
            "coaches": coaches(c, user_id),
            "athletes": athletes(c, user_id),
            "others": bool(c.execute("SELECT 1 FROM users WHERE id <> ? LIMIT 1", (user_id,)).fetchone()),
        }

    def with_last(answer: dict[str, Any]) -> dict[str, Any]:
        """What each person in sight did last; nothing of who has not said yes to their coach."""
        found: dict[str, Any] = {}
        for person in (*answer["friends"], *answer["athletes"]):
            if person.get("accepted", True) and person["id"] not in found:
                found[person["id"]] = last_done(store, person["id"])
            person["last"] = found.get(person["id"]) if person.get("accepted", True) else None
        return answer

    @app.get("/api/v1/me/groups")
    def my_groups(who: Own) -> dict[str, Any]:
        with db.connect() as c:
            answer = around(c, who.user_id)
        return with_last(answer)

    @app.put("/api/v1/me/groups/{group_id}")
    async def share_as_friend(group_id: str, request: Request, who: Own) -> dict[str, Any]:
        sharing = yes_or_no(await body(request), "friends")
        with db.connect() as c:
            changed = c.execute(
                "UPDATE memberships SET friends = ? WHERE group_id = ? AND user_id = ?",
                (int(sharing), group_id, who.user_id),
            ).rowcount
            if not changed:
                raise api_error(404, "not_found", "this is not a group of yours")
            answer = around(c, who.user_id)
        return with_last(answer)

    @app.put("/api/v1/me/friends-see")
    async def choose_what_friends_see(request: Request, who: Own) -> dict[str, Any]:
        doc = await body(request)
        chosen = {k: yes_or_no(doc, k) for k in CHOICES if k in doc}
        with db.connect() as c:
            for k, yes in chosen.items():
                c.execute(f"UPDATE users SET friends_{k} = ? WHERE id = ?", (int(yes), who.user_id))  # noqa: S608
            answer = around(c, who.user_id)
        return with_last(answer)

    @app.put("/api/v1/me/coaches/{coach_id}")
    async def answer_coach(coach_id: str, request: Request, who: Own) -> dict[str, Any]:
        accepted = yes_or_no(await body(request), "accepted")
        with db.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            if coach_id not in {coach["id"] for coach in coaches(c, who.user_id)}:
                raise api_error(404, "not_found", "this is not a coach of yours")
            if accepted:
                c.execute(
                    "INSERT OR IGNORE INTO coaching (user_id, coach_id, accepted_at) VALUES (?, ?, ?)",
                    (who.user_id, coach_id, now_iso()),
                )
            else:
                c.execute("DELETE FROM coaching WHERE user_id = ? AND coach_id = ?", (who.user_id, coach_id))
            answer = around(c, who.user_id)
        return with_last(answer)

    @app.delete("/api/v1/me/athletes/{user_id}")
    def stop_coaching(user_id: str, who: Own) -> dict[str, Any]:
        """Only for who accepted an invitation: the coach of a group is chosen by the administrator."""
        with db.connect() as c:
            ended = c.execute(
                "DELETE FROM coaching WHERE user_id = ? AND coach_id = ? AND invited = 1", (user_id, who.user_id)
            ).rowcount
            if not ended:
                raise api_error(404, "not_found", "this person has not accepted an invitation of yours")
            answer = around(c, who.user_id)
        return with_last(answer)

    # Everybody has signed in: the wrong codes of one person stop nobody else.
    attempts: defaultdict[str, Attempts] = defaultdict(Attempts)

    @app.post("/api/v1/me/coach-invitations")
    def invite(who: Own) -> dict[str, str]:
        code, now = new_code(), datetime.now(UTC)
        expires = _iso(now + INVITATION_LIFE)
        with db.connect() as c:
            c.execute("DELETE FROM coach_invitations WHERE expires_at <= ?", (_iso(now),))
            c.execute(
                "INSERT INTO coach_invitations (code_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (hash_token(clean_code(code)), who.user_id, expires),
            )
            c.execute(
                "DELETE FROM coach_invitations WHERE user_id = ? AND rowid NOT IN "
                "(SELECT rowid FROM coach_invitations WHERE user_id = ? ORDER BY expires_at DESC, rowid DESC LIMIT ?)",
                (who.user_id, who.user_id, MAX_INVITATIONS),
            )
        return {"code": code, "expires_at": expires}

    @app.delete("/api/v1/me/coach-invitations/{code}")
    def cancel_invitation(code: str, who: Own) -> dict[str, bool]:
        with db.connect() as c:
            c.execute(
                "DELETE FROM coach_invitations WHERE code_hash = ? AND user_id = ?",
                (hash_token(clean_code(code)), who.user_id),
            )
        return {"cancelled": True}

    async def invited_by(request: Request, who: Principal) -> tuple[str, str, str]:
        """The hash of the code of a request, with the id and the name of who made the invitation."""
        code = hash_token(clean_code((await body(request)).get("code")))
        if attempts[who.user_id].blocked():
            raise api_error(429, "too_many_attempts", "too many wrong codes, try again in a minute")
        with db.connect() as c:
            row = c.execute(
                "SELECT u.id, u.name FROM coach_invitations i JOIN users u ON u.id = i.user_id "
                "WHERE i.code_hash = ? AND i.expires_at > ?",
                (code, now_iso()),
            ).fetchone()
        if row is None:
            attempts[who.user_id].failed()
            raise api_error(404, "wrong_code", "the code is wrong, already used or expired")
        if row["id"] == who.user_id:
            raise api_error(409, "own_invitation", "nobody can be their own coach")
        return code, row["id"], row["name"]

    @app.post("/api/v1/coach-invitations")
    async def read_invitation(request: Request, who: Own) -> dict[str, Any]:
        _, coach_id, name = await invited_by(request, who)
        return {"coach": {"id": coach_id, "name": name}}

    @app.post("/api/v1/coach-invitations/accept")
    async def accept_invitation(request: Request, who: Own) -> dict[str, Any]:
        code, coach_id, _ = await invited_by(request, who)
        with db.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            # Read again inside the transaction: an invitation works once.
            if not c.execute("DELETE FROM coach_invitations WHERE code_hash = ?", (code,)).rowcount:
                raise api_error(404, "wrong_code", "the code is wrong, already used or expired")
            c.execute(
                "INSERT INTO coaching (user_id, coach_id, accepted_at, invited) VALUES (?, ?, ?, 1) "
                "ON CONFLICT (user_id, coach_id) DO UPDATE SET accepted_at = excluded.accepted_at, invited = 1",
                (who.user_id, coach_id, now_iso()),
            )
            answer = around(c, who.user_id)
        return with_last(answer)
