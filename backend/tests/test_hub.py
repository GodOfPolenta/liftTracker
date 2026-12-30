# SPDX-License-Identifier: AGPL-3.0-or-later
import copy
import itertools
import json
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from test_api import workout
from test_mcp import PROTOCOL, call, ok

from lifttracker_backend import loads
from lifttracker_backend.admin import main as admin_main
from lifttracker_backend.app import create_app
from lifttracker_backend.catalog import builtin
from lifttracker_backend.config import Settings

GYM = "0192f3a4-0000-7000-8000-0000000000a1"
ROUTINE = "0192f3a4-0000-7000-8000-0000000000b1"
BENCH = str(uuid.uuid5(uuid.NAMESPACE_URL, "lifttracker:exercise:free-exercise-db:Barbell_Bench_Press_-_Medium_Grip"))
CURL = str(uuid.uuid5(uuid.NAMESPACE_URL, "lifttracker:exercise:free-exercise-db:Dumbbell_Bicep_Curl"))
T1, T2, T3 = "2026-12-22T10:00:00Z", "2026-12-22T11:00:00Z", "2026-12-22T12:00:00Z"


def gym(shared: bool = True, updated_at: str = T1) -> dict:
    return {
        "id": GYM,
        "name": "Home",
        "shared": shared,
        "stations": [],
        "equipment": [
            {"id": "b", "kind": "barbell", "name": "Bar", "quantity": 1, "attributes": {"bar_kg": 20}},
            {"id": "p20", "kind": "plate", "name": "20", "quantity": 4, "attributes": {"mass_kg": 20}},
            {"id": "p5", "kind": "plate", "name": "5", "quantity": 2, "attributes": {"mass_kg": 5}},
            {"id": "p1", "kind": "plate", "name": "1.25", "quantity": 1, "attributes": {"mass_kg": 1.25}},
            {
                "id": "d",
                "kind": "adjustable_dumbbell",
                "name": "Dumbbells",
                "quantity": 2,
                "attributes": {"min_kg": 2, "max_kg": 30, "increment_kg": 2},
            },
        ],
        "updated_at": updated_at,
    }


def content(load: float = 70, hand: float = 12) -> dict:
    return {
        "notes": "",
        "exercises": [
            {
                "key": "e1",
                "exercise_id": BENCH,
                "rest_s": 150,
                "sets": [{"set_type": "normal", "reps_min": 5, "reps_max": 5, "load_kg": load, "load_mode": "total"}],
            },
            {
                "key": "e2",
                "exercise_id": CURL,
                "sets": [
                    {"set_type": "normal", "reps_min": 10, "reps_max": 12, "load_kg": hand, "load_mode": "per_hand"}
                ],
            },
        ],
    }


def routine(updated_at: str = T1, **changes) -> dict:
    return {
        "id": ROUTINE,
        "name": "Upper A",
        "folder_id": None,
        "position": 1,
        "content": content(),
        "updated_at": updated_at,
    } | changes


@pytest.fixture
def env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]):
    monkeypatch.setenv("LIFTTRACKER_DATA_DIR", str(tmp_path))
    tokens = {}
    for name in ("alice", "bob"):
        assert admin_main(["create-user", name]) == 0
        tokens[name] = capsys.readouterr().out.strip().splitlines()[-1]
    assert admin_main(["create-token", "alice", "--label", "coach", "--ai"]) == 0
    tokens["coach"] = capsys.readouterr().out.strip().splitlines()[-1]
    assert admin_main(["create-token", "alice", "--label", "viewer", "--read-only"]) == 0
    tokens["viewer"] = capsys.readouterr().out.strip().splitlines()[-1]
    headers = {n: {"Authorization": f"Bearer {t}"} for n, t in tokens.items()}
    settings = Settings(data_dir=tmp_path, max_recording_bytes=1 << 20, animations_dir=tmp_path / "animations")
    with TestClient(create_app(settings)) as client:
        yield client, headers, tmp_path


def test_achievable_loads():
    g = gym()
    assert loads.barbell_totals(g) == [20, 30, 60, 70, 100, 110]  # the single 1.25 kg plate has no pair
    assert loads.dumbbell_loads(g)[:3] == [2, 4, 6]
    assert loads.dumbbell_loads(g)[-1] == 30
    assert loads.nearest(loads.barbell_totals(g), 72.5) == [60, 70]


def test_hub_endpoints_need_a_token(env):
    client, _, _ = env
    for path in ("changes", "me", "exercises", "gyms", "routines", "folders", "proposals", "media/x", "measurements"):
        assert client.get(f"/api/v1/{path}").status_code == 401, path
    assert client.put(f"/api/v1/routines/{ROUTINE}", json=routine()).status_code == 401
    assert client.post(f"/api/v1/proposals/{ROUTINE}/decision", json={"decision": "approve"}).status_code == 401


def test_read_only_token_cannot_write(env):
    client, h, _ = env
    assert client.get("/api/v1/me", headers=h["viewer"]).json()["token"] == {"scope": "read", "actor": "user"}
    for method, path, body in (
        ("put", f"routines/{ROUTINE}", routine()),
        ("put", f"gyms/{GYM}", gym()),
        ("put", "me/profile", {"updated_at": T1}),
        ("put", f"workouts/{workout()['id']}", workout()),
    ):
        r = getattr(client, method)(f"/api/v1/{path}", json=body, headers=h["viewer"])
        assert (r.status_code, r.json()["error"]) == (403, "forbidden"), path


def test_catalog_with_etag_and_custom_exercise(env):
    client, h, _ = env
    r = client.get("/api/v1/exercises", headers=h["alice"])
    items = r.json()["exercises"]
    assert len(items) > 800 and any(e["id"] == BENCH for e in items)
    assert client.get("/api/v1/exercises", headers=h["alice"] | {"If-None-Match": r.headers["etag"]}).status_code == 304
    custom = {"id": ROUTINE, "name_en": "Jammer press", "equipment_kinds": ["rack"], "updated_at": T1}
    assert client.put(f"/api/v1/exercises/{ROUTINE}", json=custom, headers=h["alice"]).is_success
    assert client.put(f"/api/v1/exercises/{BENCH}", json=custom | {"id": BENCH}, headers=h["alice"]).status_code == 403
    mine = client.get("/api/v1/exercises", headers=h["alice"] | {"If-None-Match": r.headers["etag"]})
    assert mine.status_code == 200 and mine.json()["exercises"][-1]["source"] == "custom"
    assert len(client.get("/api/v1/exercises", headers=h["bob"]).json()["exercises"]) == len(items)


def test_shared_gym_is_visible_to_others_and_changed_only_by_whom_the_owner_lets(env):
    client, h, _ = env
    assert client.put(f"/api/v1/gyms/{GYM}", json=gym(shared=False), headers=h["alice"]).is_success
    assert client.get(f"/api/v1/gyms/{GYM}", headers=h["bob"]).status_code == 404
    assert client.put(f"/api/v1/gyms/{GYM}", json=gym(updated_at=T2), headers=h["bob"]).status_code == 404
    assert client.put(f"/api/v1/gyms/{GYM}", json=gym(updated_at=T2), headers=h["alice"]).is_success
    assert [g["name"] for g in client.get("/api/v1/gyms", headers=h["bob"]).json()["gyms"]] == ["Home"]
    edited = gym(updated_at=T3) | {"name": "Home gym"}
    for attempt in (edited, edited | {"others_can_edit": True}, edited | {"deleted_at": T3}):
        r = client.put(f"/api/v1/gyms/{GYM}", json=attempt, headers=h["bob"])
        assert (r.status_code, r.json()["error"]) == (403, "forbidden")
    assert client.get(f"/api/v1/gyms/{GYM}", headers=h["bob"]).json()["others_can_edit"] is False
    allow = gym(updated_at=T2) | {"others_can_edit": True}
    assert client.put(f"/api/v1/gyms/{GYM}", json=allow, headers=h["alice"]).is_success
    assert client.put(f"/api/v1/gyms/{GYM}", json=edited, headers=h["bob"]).is_success
    # Who may change what is in it does not decide who else may.
    assert client.put(f"/api/v1/gyms/{GYM}", json=edited | {"others_can_edit": False}, headers=h["bob"]).is_success
    assert client.get(f"/api/v1/gyms/{GYM}", headers=h["alice"]).json()["others_can_edit"] is True
    assert client.get(f"/api/v1/gyms/{GYM}", headers=h["alice"]).json()["name"] == "Home gym"
    unshare = gym(shared=False, updated_at="2026-12-22T13:00:00Z")
    assert client.put(f"/api/v1/gyms/{GYM}", json=unshare, headers=h["bob"]).status_code == 403
    r = client.get(f"/api/v1/gyms/{GYM}/loads?kind=barbell", headers=h["bob"])
    assert r.json() == {"loads_kg": [20, 30, 60, 70, 100, 110], "load_mode": "total"}


def test_routine_revisions_stale_write_and_isolation(env):
    client, h, _ = env
    r = client.put(f"/api/v1/routines/{ROUTINE}", json=routine(), headers=h["alice"])
    assert r.json() == {"id": ROUTINE, "updated_at": T1, "revision": 1}
    renamed = routine(T2, name="Upper A1")
    assert client.put(f"/api/v1/routines/{ROUTINE}", json=renamed, headers=h["alice"]).json()["revision"] == 1
    changed = routine(T3, content=content(load=100), comment="heavier")
    assert client.put(f"/api/v1/routines/{ROUTINE}", json=changed, headers=h["coach"]).status_code == 403
    client.put("/api/v1/me/profile", json={"ai_can_apply": True, "updated_at": T1}, headers=h["alice"])
    assert client.put(f"/api/v1/routines/{ROUTINE}", json=changed, headers=h["coach"]).json()["revision"] == 2
    stale = client.put(f"/api/v1/routines/{ROUTINE}", json=routine(T2), headers=h["alice"])
    assert (stale.status_code, stale.json()["error"], stale.json()["updated_at"]) == (409, "stale_document", T3)
    revs = client.get(f"/api/v1/routines/{ROUTINE}/revisions", headers=h["alice"]).json()["revisions"]
    assert [(v["number"], v["author"], v["comment"]) for v in revs] == [(1, "user", None), (2, "ai", "heavier")]
    first = client.get(f"/api/v1/routines/{ROUTINE}/revisions/1", headers=h["alice"]).json()
    assert first["content"]["exercises"][0]["sets"][0]["load_kg"] == 70
    assert client.get(f"/api/v1/routines/{ROUTINE}", headers=h["bob"]).status_code == 404
    assert client.get(f"/api/v1/routines/{ROUTINE}/revisions", headers=h["bob"]).status_code == 404
    assert client.put(f"/api/v1/routines/{ROUTINE}", json=routine(T3), headers=h["bob"]).status_code == 404
    assert client.get("/api/v1/routines", headers=h["bob"]).json() == {"routines": []}


def test_changes_feed_is_per_user_and_includes_deletes(env):
    client, h, _ = env
    client.put(f"/api/v1/gyms/{GYM}", json=gym(), headers=h["alice"])
    client.put(f"/api/v1/routines/{ROUTINE}", json=routine(), headers=h["alice"])
    client.put(f"/api/v1/workouts/{workout()['id']}", json=workout(), headers=h["alice"])
    feed = client.get("/api/v1/changes", headers=h["alice"]).json()
    assert [c["kind"] for c in feed["changes"]] == ["profile", "gym", "routine", "workout"]
    assert feed["more"] is False
    assert [c["kind"] for c in client.get("/api/v1/changes", headers=h["bob"]).json()["changes"]] == ["profile", "gym"]
    gone = routine(T2, deleted_at=T2)
    assert client.put(f"/api/v1/routines/{ROUTINE}", json=gone, headers=h["alice"]).is_success
    later = client.get(f"/api/v1/changes?since={feed['next']}", headers=h["alice"]).json()
    assert [(c["kind"], c["deleted"]) for c in later["changes"]] == [("routine", True)]
    assert client.get("/api/v1/routines", headers=h["alice"]).json() == {"routines": []}
    page = client.get("/api/v1/changes?limit=1", headers=h["alice"]).json()
    assert len(page["changes"]) == 1 and page["more"] is True


def test_media_from_installed_set_and_own_upload(env):
    client, h, data = env
    (data / "media").mkdir()
    (data / "media" / "bench.webp").write_bytes(b"webp")
    (data / "media" / "media.json").write_text(f'{{"{BENCH}": "bench.webp"}}')
    assert client.get(f"/api/v1/media/{BENCH}", headers=h["alice"]).content == b"webp"
    assert client.get("/api/v1/media/bench.webp", headers=h["bob"]).content == b"webp"
    assert client.get("/api/v1/media/media.json", headers=h["alice"]).status_code == 404
    assert client.get("/api/v1/media/..%2Flifttracker.sqlite3", headers=h["alice"]).status_code == 404
    up = client.put(
        f"/api/v1/exercises/{BENCH}/media", content=b"mine", headers=h["alice"] | {"Content-Type": "video/mp4"}
    )
    assert up.json()["size_bytes"] == 4
    assert client.get(f"/api/v1/media/{BENCH}", headers=h["alice"]).content == b"mine"
    assert client.get(f"/api/v1/media/{BENCH}", headers=h["bob"]).content == b"webp"
    bad = client.put(
        f"/api/v1/exercises/{BENCH}/media", content=b"x", headers=h["alice"] | {"Content-Type": "text/html"}
    )
    assert bad.status_code == 415


def test_assistant_adds_finished_workouts_once_and_logs_them(env):
    client, h, _ = env
    args = {"csv": CSV, "note": "from another app", "time_zone": "Europe/Rome"}
    assert call(client, h["viewer"], "import_workouts", **args)["isError"] is True
    plan = ok(client, h["coach"], "import_workouts", **args)
    assert (plan["dry_run"], plan["new"], plan["already_present"], len(plan["workouts"])) == (True, 2, 0, 2)
    assert client.get("/api/v1/workouts", headers=h["alice"]).json()["workouts"] == []
    done = ok(client, h["coach"], "import_workouts", **args, dry_run=False)
    assert (done["new"], len(done["change_ids"])) == (2, 2)
    assert len(client.get("/api/v1/workouts", headers=h["alice"]).json()["workouts"]) == 2
    assert client.get("/api/v1/workouts", headers=h["bob"]).json()["workouts"] == []
    again = ok(client, h["coach"], "import_workouts", **args, dry_run=False)
    assert (again["new"], again["already_present"], again["change_ids"]) == (0, 2, [])
    log = ok(client, h["coach"], "list_changes", with_before=True)["changes"]
    assert [(c["tool"], c["actor"], c["before"]) for c in log] == [("import_workouts", "ai", None)] * 2
    bad = call(client, h["coach"], "import_workouts", csv="a,b\n1,2\n", note="x")
    assert bad["isError"] is True and "unsupported_file" in str(bad)


def test_shipped_animation_by_catalog_id_and_by_custom_name(env):
    client, h, data = env
    own = "0195f000-0000-7000-8000-00000000c021"
    assert client.get(f"/api/v1/media/{BENCH}", headers=h["alice"]).status_code == 404
    folder = data / "animations"
    folder.mkdir()
    for name in ("bench-press-front", "bench-press-back", "curl-21-front"):
        (folder / f"{name}.webp").write_bytes(name.encode())
    index = {
        "bench-press": {"main": "back", "exercise_ids": [BENCH], "names": []},
        "curl-21": {"main": "front", "exercise_ids": [], "names": ["curl 21"]},
    }
    (folder / "index.json").write_text(json.dumps(index))
    main = client.get(f"/api/v1/media/{BENCH}", headers=h["alice"])
    assert (main.content, main.headers["x-media-view"], main.headers["x-media-views"]) == (
        b"bench-press-back",
        "back",
        "front,back",
    )
    assert client.get(f"/api/v1/media/{BENCH}?view=front", headers=h["alice"]).content == b"bench-press-front"
    assert client.get(f"/api/v1/media/{BENCH}").status_code == 401
    made = client.put(
        f"/api/v1/exercises/{own}", json={"id": own, "name_en": "Curl 21", "updated_at": T1}, headers=h["alice"]
    )
    assert made.status_code == 200
    mine = client.get(f"/api/v1/media/{own}?view=back", headers=h["alice"])
    assert (mine.content, mine.headers["x-media-views"]) == (b"curl-21-front", "front")
    assert client.get(f"/api/v1/media/{own}", headers=h["bob"]).status_code == 404
    # An imported exercise known only inside a workout is found by the name written there.
    only_there = "0195f000-0000-7000-8000-00000000c022"
    past = workout()
    past["exercises"][0]["exercise"] = {"id": only_there, "name": "Curl 21", "source": "custom", "source_ref": None}
    assert client.get(f"/api/v1/media/{only_there}", headers=h["alice"]).status_code == 404
    client.put(f"/api/v1/workouts/{past['id']}", json=past, headers=h["alice"])
    assert client.get(f"/api/v1/media/{only_there}", headers=h["alice"]).content == b"curl-21-front"
    assert client.get(f"/api/v1/media/{only_there}", headers=h["bob"]).status_code == 404
    # The library names catalog exercises by their free-exercise-db id instead of ours.
    index["bench-press"] = {"main": "back", "free_exercise_db": [builtin()[0][BENCH]["source_ref"]], "names": []}
    (folder / "index.json").write_text(json.dumps(index))
    assert client.get(f"/api/v1/media/{BENCH}", headers=h["alice"]).content == b"bench-press-back"
    # An exercise of the project's own is named after its animation.
    (folder / "kettlebell-swing-front.webp").write_bytes(b"swing")
    (folder / "index.json").write_text(json.dumps(index | {"kettlebell-swing": {"main": "front", "names": []}}))
    swing = next(e["id"] for e in builtin()[0].values() if e["source_ref"] == "kettlebell-swing")
    assert client.get(f"/api/v1/media/{swing}", headers=h["alice"]).content == b"swing"
    (folder / "index.json").write_text(json.dumps(index))
    # A second style: used when asked for, and each exercise falls back to the style it has.
    assert client.get("/api/v1/me", headers=h["alice"]).json()["animation_styles"] == ["drawn"]
    (folder / "3d").mkdir()
    (folder / "3d" / "bench-press-front.webp").write_bytes(b"3d-front")
    assert client.get("/api/v1/me", headers=h["alice"]).json()["animation_styles"] == ["drawn", "3d"]
    solid = client.get(f"/api/v1/media/{BENCH}?style=3d", headers=h["alice"])
    assert (solid.content, solid.headers["x-media-style"], solid.headers["x-media-views"]) == (
        b"3d-front",
        "3d",
        "front",
    )
    assert client.get(f"/api/v1/media/{BENCH}", headers=h["alice"]).content == b"bench-press-back"
    assert client.get(f"/api/v1/media/{own}?style=3d", headers=h["alice"]).headers["x-media-style"] == "drawn"
    # The woman of the 3D style: by the sex in the profile, by its choice, or by a query parameter.
    (folder / "3d-woman").mkdir()
    (folder / "3d-woman" / "bench-press-front.webp").write_bytes(b"woman")

    def figure(query: str, **profile: str) -> tuple[bytes, str]:
        client.put("/api/v1/me/profile", json={"locale": "it", "updated_at": T1, **profile}, headers=h["bob"])
        sent = client.get(f"/api/v1/media/{BENCH}?{query}", headers=h["bob"])
        return sent.content, sent.headers["x-media-model"]

    assert figure("style=3d") == (b"3d-front", "man")
    assert figure("style=3d", sex="female") == (b"woman", "woman")
    assert figure("style=3d", sex="female", figure_model="man") == (b"3d-front", "man")
    assert figure("style=3d&model=woman") == (b"woman", "woman")
    assert figure("style=drawn", figure_model="woman")[1] == "man"  # drawn only as a man
    (folder / "3d-woman" / "bench-press-front.webp").unlink()
    assert figure("style=3d", figure_model="woman") == (b"3d-front", "man")
    # The same exercise at home and on a gym machine: the profile decides, a query parameter wins.
    index["bench-machine"] = {**index["bench-press"], "main": "front", "gear": "gym"}
    (folder / "index.json").write_text(json.dumps(index))
    (folder / "bench-machine-front.webp").write_bytes(b"machine")
    someone_new = client.get("/api/v1/me", headers=h["alice"]).json()["profile"]
    assert (someone_new["animation_gear"], someone_new["push_speed"]) == ("gym", False)
    assert client.get(f"/api/v1/media/{BENCH}", headers=h["alice"]).content == b"machine"
    assert client.get(f"/api/v1/media/{BENCH}?gear=home", headers=h["alice"]).content == b"bench-press-back"
    client.put("/api/v1/me/profile", json={"locale": "it", "updated_at": T1}, headers=h["alice"])
    assert client.get(f"/api/v1/media/{BENCH}", headers=h["alice"]).content == b"bench-press-back"
    assert client.get(f"/api/v1/media/{BENCH}?gear=gym", headers=h["alice"]).content == b"machine"
    # Chosen for this exercise only, it wins over the profile.
    only_here = {"animation_gears": {"Barbell_Bench_Press_-_Medium_Grip": "gym"}, "updated_at": T2}
    client.put("/api/v1/me/profile", json=only_here, headers=h["alice"])
    assert client.get(f"/api/v1/media/{BENCH}", headers=h["alice"]).content == b"machine"
    client.put("/api/v1/me/profile", json={"locale": "it", "updated_at": T3}, headers=h["alice"])
    # Marked "home", it is not sent to whoever asks for the machine.
    marked = {**index, "bench-press": {**index["bench-press"], "gear": "home"}}
    del marked["bench-machine"]
    (folder / "index.json").write_text(json.dumps(marked))
    assert client.get(f"/api/v1/media/{BENCH}?gear=gym", headers=h["alice"]).status_code == 404
    assert client.get(f"/api/v1/media/{BENCH}?gear=home", headers=h["alice"]).content == b"bench-press-back"
    (folder / "index.json").write_text(json.dumps(index))
    assert client.get(f"/api/v1/media/{own}?gear=gym", headers=h["alice"]).content == b"curl-21-front"
    # A set installed on the instance still wins over the shipped animation.
    (data / "media").mkdir()
    (data / "media" / "bench.webp").write_bytes(b"installed")
    (data / "media" / "media.json").write_text(f'{{"{BENCH}": "bench.webp"}}')
    assert client.get(f"/api/v1/media/{BENCH}", headers=h["alice"]).content == b"installed"


def test_mcp_propose_validate_approve(env):
    client, h, _ = env
    client.put(f"/api/v1/gyms/{GYM}", json=gym(), headers=h["alice"])
    found = ok(client, h["coach"], "search_exercises", query="bench press medium")["exercises"]
    assert found[0]["id"] == BENCH
    assert ok(client, h["coach"], "search_exercises", equipment_kind="machine")["exercises"] == []
    free = ok(client, h["coach"], "search_exercises", equipment_kind="none", query="push", limit=200)["exercises"]
    assert free and all(e["equipment_kinds"] == [] for e in free)
    row = ok(client, h["coach"], "search_exercises", query="band row", only_available=False)["exercises"]
    assert "Seated Band Row" in [e["name_en"] for e in row]
    for wrong in ({"equipment_kind": "bodyweight"}, {"muscle": "pecs"}):
        answer = call(client, h["coach"], "search_exercises", **wrong)
        assert answer["isError"] and "must be one of" in answer["content"][0]["text"]
    assert ok(client, h["coach"], "get_equipment")["achievable"]["barbell_totals_kg"] == [20, 30, 60, 70, 100, 110]
    bad = ok(client, h["coach"], "propose_routine", name="Upper A", content=content(load=72.5, hand=13))
    assert bad["saved"] is False and [e["code"] for e in bad["validation"]["errors"]] == ["load_not_achievable"] * 2
    assert bad["validation"]["errors"][0]["suggested_load_kg"] == [60, 70]
    assert ok(client, h["coach"], "list_proposals")["proposals"] == []
    good = ok(
        client,
        h["coach"],
        "propose_routine",
        name="Upper A",
        content=content(),
        rationale="start",
        idempotency_key="k1",
    )
    again = ok(client, h["coach"], "propose_routine", name="Upper A", content=content(), idempotency_key="k1")
    assert good["status"] == "pending" and again["id"] == good["id"] and good["author"] == "ai"
    assert client.get("/api/v1/routines", headers=h["alice"]).json() == {"routines": []}
    pending = client.get("/api/v1/proposals?status=pending", headers=h["alice"]).json()["proposals"]
    assert [p["id"] for p in pending] == [good["id"]]
    assert client.get(f"/api/v1/proposals/{good['id']}", headers=h["bob"]).status_code == 404
    done = client.post(f"/api/v1/proposals/{good['id']}/decision", json={"decision": "approve"}, headers=h["alice"])
    assert done.json()["status"] == "approved" and done.json()["revision"] == 1
    twice = client.post(f"/api/v1/proposals/{good['id']}/decision", json={"decision": "reject"}, headers=h["alice"])
    assert twice.status_code == 409
    listed = ok(client, h["coach"], "list_routines")["routines"]
    assert listed[0]["name"] == "Upper A" and listed[0]["exercises"][1] == "Dumbbell Bicep Curl"
    got = ok(client, h["coach"], "get_routine", routine_id=listed[0]["id"])
    assert (got["revision"], got["author"], got["comment"]) == (1, "ai", "start")


def test_an_assistant_token_cannot_widen_its_own_rights(env):
    client, h, _ = env
    profile = {"ai_can_apply": True, "updated_at": T1}
    assert client.put("/api/v1/me/profile", json=profile, headers=h["coach"]).status_code == 403
    pending = ok(client, h["coach"], "propose_routine", name="Upper A", content=content())
    decision = {"decision": "approve"}
    r = client.post(f"/api/v1/proposals/{pending['id']}/decision", json=decision, headers=h["coach"])
    assert r.status_code == 403
    assert client.put(f"/api/v1/routines/{ROUTINE}", json=routine(), headers=h["coach"]).status_code == 403
    assert client.get("/api/v1/routines", headers=h["alice"]).json() == {"routines": []}


def test_mcp_direct_apply_withdraw_and_read_only(env):
    client, h, _ = env
    client.put(f"/api/v1/gyms/{GYM}", json=gym(), headers=h["alice"])
    result = call(client, h["viewer"], "propose_routine", name="X", content=content())
    assert result["isError"] and "forbidden" in result["content"][0]["text"]
    first = ok(client, h["coach"], "propose_routine", name="Lower", content=content())
    assert ok(client, h["coach"], "withdraw_proposal", proposal_id=first["id"])["status"] == "superseded"
    client.put("/api/v1/me/profile", json={"ai_can_apply": True, "updated_at": T1}, headers=h["alice"])
    applied = ok(client, h["coach"], "propose_routine", name="Lower", content=content())
    assert applied["status"] == "approved" and applied["revision"] == 1
    newer = ok(
        client, h["coach"], "propose_routine", name="Lower", content=content(load=100), routine_id=applied["routine_id"]
    )
    assert newer["revision"] == 2 and newer["base_revision"] == 1
    assert client.post("/mcp", json={}, headers=PROTOCOL).status_code == 401


def test_web_app_files_are_served_without_a_token_and_never_hide_the_api(tmp_path: Path):
    web = tmp_path / "web"
    (web / "assets").mkdir(parents=True)
    (web / "index.html").write_text("<!doctype html><title>app</title>")
    (web / "assets" / "app-abc.js").write_text("console.log(1)")
    (web / "sw.js").write_text("// sw")
    (tmp_path / "secret.txt").write_text("no")
    settings = Settings(data_dir=tmp_path / "data", max_recording_bytes=1024, web_dir=web)
    with TestClient(create_app(settings)) as client:
        home = client.get("/")
        assert home.status_code == 200 and "<title>app</title>" in home.text
        assert "script-src 'self'" in home.headers["content-security-policy"]
        assert home.headers["cache-control"] == "no-cache"
        asset = client.get("/assets/app-abc.js")
        assert asset.text == "console.log(1)" and "immutable" in asset.headers["cache-control"]
        assert client.get("/sw.js").headers["cache-control"] == "no-cache"
        assert client.get("/assets/missing.js").status_code == 404
        assert client.get("/..%2Fsecret.txt").status_code == 404
        assert client.get("/%2e%2e/secret.txt").text != "no"
        assert client.get("/api/v1/nothing").status_code == 404
        assert client.get("/api/v1/workouts").status_code == 401
        assert client.get("/healthz").json() == {"status": "ok"}
        assert client.post("/mcp", json={}).status_code == 401


def test_without_a_built_web_app_the_root_is_not_found(env):
    client, _, _ = env
    assert client.get("/").status_code == 404


CSV = (
    '"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes",'
    '"set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"\n'
    '"Upper","1 Dec 2026, 18:30","1 Dec 2026, 19:40","good day\\nreally","Panca Piana (Bilanciere)",,"slow",'
    "0,warmup,40,8,,,\n"
    '"Upper","1 Dec 2026, 18:30","1 Dec 2026, 19:40","good day\\nreally","Panca Piana (Bilanciere)",,"slow",'
    "1,normal,80,5,,,8.5\n"
    '"Upper","1 Dec 2026, 18:30","1 Dec 2026, 19:40","","Bench Press (Barbell, Medium Grip)",,"",0,dropset,0,12,,,\n'
    '"Upper","1 Dec 2026, 18:30","1 Dec 2026, 19:40","","Jammer strano",1,"",0,failure,30,10,,,\n'
    '"Run","3 lug 2026, 07:05","3 lug 2026, 07:35","","Corsa indoor",,"",0,normal,,,4.2,1800,\n'
    '"Broken","not a date","","","Plank",,"",0,normal,,,,60,\n'
)


def test_history_import_from_csv_is_previewed_stored_once_and_private(env):
    client, h, _ = env
    url = "/api/v1/import/workouts-csv?time_zone=Europe/Rome"
    assert client.post(url, content=CSV).status_code == 401
    assert client.post(url, content=CSV, headers=h["coach"]).status_code == 403
    assert client.post(url, content=CSV, headers=h["viewer"]).status_code == 403
    assert client.post(url, content="a,b\n1,2\n", headers=h["alice"]).json()["error"] == "unsupported_file"
    bad_zone = client.post("/api/v1/import/workouts-csv?time_zone=Mars/Base", content=CSV, headers=h["alice"])
    assert bad_zone.json()["error"] == "invalid_time_zone"

    preview = client.post(url + "&dry_run=true", content=CSV, headers=h["alice"]).json()
    assert (preview["workouts"], preview["new"], preview["sets"], preview["skipped_rows"]) == (2, 2, 5, 1)
    assert preview["first_started_at"] == "2026-07-03T07:05:00+02:00"
    matched = {e["title"]: e["matched"] for e in preview["exercises"]}
    assert matched == {
        "Panca Piana (Bilanciere)": True,
        "Bench Press (Barbell, Medium Grip)": True,
        "Jammer strano": False,
        "Corsa indoor": False,
    }
    assert client.get("/api/v1/workouts", headers=h["alice"]).json()["workouts"] == []

    done = client.post(url, content=CSV, headers=h["alice"]).json()
    assert done["new"] == 2 and done["already_present"] == 0
    listed = client.get("/api/v1/workouts", headers=h["alice"]).json()["workouts"]
    upper = client.get(f"/api/v1/workouts/{listed[0]['id']}", headers=h["alice"]).json()
    if upper["name"] != "Upper":
        upper = client.get(f"/api/v1/workouts/{listed[1]['id']}", headers=h["alice"]).json()
    assert upper["started_at"] == "2026-12-01T18:30:00+01:00" and upper["source"] == "import"
    assert upper["notes"] == "good day\nreally"
    bench, bench_again, jammer = upper["exercises"]
    assert bench["exercise"]["id"] == bench_again["exercise"]["id"] == BENCH
    assert [s["set_type"] for s in bench["sets"]] == ["warmup", "normal"] and bench["sets"][1]["rpe"] == 8.5
    assert bench_again["sets"][0]["load_kg"] is None and bench_again["sets"][0]["set_type"] == "drop"
    assert jammer["exercise"]["source"] == "custom" and jammer["superset_group"] == 1
    customs = [
        e for e in client.get("/api/v1/exercises", headers=h["alice"]).json()["exercises"] if e["source"] == "custom"
    ]
    assert {e["name_en"]: e["tracking_type"] for e in customs} == {
        "Jammer strano": "weight_reps",
        "Corsa indoor": "distance",
    }

    again = client.post(url, content=CSV, headers=h["alice"]).json()
    assert again["new"] == 0 and again["already_present"] == 2
    assert len(client.get("/api/v1/workouts", headers=h["alice"]).json()["workouts"]) == 2
    assert client.get("/api/v1/workouts", headers=h["bob"]).json()["workouts"] == []
    assert client.post(url, content=CSV, headers=h["bob"]).json()["new"] == 2


def test_validation_names_what_the_format_does_not_have(env):
    client, h, _ = env
    client.put(f"/api/v1/gyms/{GYM}", json=gym(), headers=h["alice"])
    doc = content()
    doc["exercises"][0]["tempo"] = "3-1-1"
    doc["exercises"][0]["sets"][0] |= {"set_type": "backoff", "reps_min": 8, "reps_max": 6, "reps_per_side": True}
    doc["exercises"][1]["sets"][0] |= {"load_kg": 24, "load_mode": "total"}
    result = ok(client, h["coach"], "validate_routine", content=doc)
    assert result["ok"] is False
    assert sorted(e["code"] for e in result["errors"]) == ["invalid_reps", "invalid_set_type"]
    assert sorted(w["code"] for w in result["warnings"]) == ["load_mode_unusual", "unknown_field", "unknown_field"]
    valid = ok(client, h["coach"], "validate_routine", content=content())
    assert (valid["ok"], valid["errors"], valid["warnings"]) == (True, [], [])


def test_a_goblet_squat_is_done_with_a_dumbbell_as_one_load(env):
    client, h, _ = env
    squat = next(e for e in builtin()[0].values() if e["source_ref"] == "Goblet_Squat")
    adjustable = {"id": "d", "kind": "adjustable_dumbbell", "name": "Dumbbells", "quantity": 2}
    adjustable["attributes"] = {"min_kg": 2, "max_kg": 24, "increment_kg": 2}
    doc = gym() | {"equipment": [adjustable]}
    client.put(f"/api/v1/gyms/{GYM}", json=doc, headers=h["alice"])
    one = {"set_type": "normal", "reps_min": 8, "reps_max": 8, "load_kg": 20, "load_mode": "total"}
    routine = {"exercises": [{"key": "a", "exercise_id": squat["id"], "rest_s": 90, "sets": [one]}]}
    assert ok(client, h["coach"], "validate_routine", content=routine)["warnings"] == []


def test_a_superset_on_one_station_is_a_warning(env):
    client, h, _ = env

    def codes(superset=(1, 1), **bar) -> list[tuple[str, str]]:
        doc = gym(updated_at=f"2026-12-23T00:00:{next(second):02d}.000Z")
        doc["stations"] = [{"id": "s1", "name": "Rack"}, {"id": "s2", "name": "Corner"}]
        doc["equipment"][0] |= {"station_id": "s1"} | bar
        assert client.put(f"/api/v1/gyms/{GYM}", json=doc, headers=h["alice"]).status_code == 200
        routine_content = content()
        second_bar = copy.deepcopy(routine_content["exercises"][0]) | {"key": "e3"}
        routine_content["exercises"].append(second_bar)
        routine_content["exercises"][0]["superset_group"], second_bar["superset_group"] = superset
        result = ok(client, h["coach"], "validate_routine", content=routine_content)
        assert result["ok"] is True
        return [(w["code"], w["exercise_key"]) for w in result["warnings"]]

    second = itertools.count()
    assert codes() == [("same_station", "e3")]
    assert codes(superset=(1, 2)) == []
    assert codes(superset=(None, None)) == []
    assert codes(quantity=2) == []
    assert codes(station_id=None) == []


def test_exercises_with_italian_instructions_have_an_italian_name_too():
    translated = [e for e in builtin()[0].values() if e["instructions_it"]]
    assert len(translated) == 161
    assert all(e["name_it"] and e["instructions_en"] for e in translated)


@pytest.mark.parametrize("lang", ["en", "it"])
def test_the_catalog_holds_the_reviewed_instructions(lang):
    source = Path(__file__).parent.parent / "scripts" / f"instructions_{lang}.json"
    reviewed = json.loads(source.read_text(encoding="utf-8"))
    catalog = {e["source_ref"]: e[f"instructions_{lang}"] for e in builtin()[0].values()}
    assert {ref: catalog[ref] for ref in reviewed} == {ref: "\n".join(steps) for ref, steps in reviewed.items()}


def test_plates_that_never_run_out() -> None:
    def gym(bar: float, masses: list[float], *more: dict) -> dict:
        plates = [{"kind": "plate", "quantity": 8, "attributes": {"mass_kg": m, "unlimited": True}} for m in masses]
        return {"equipment": [{"kind": "barbell", "attributes": {"bar_kg": bar}}, *plates, *more]}

    totals = loads.barbell_totals(gym(20, [20, 15, 10, 5, 2.5, 1.25]))
    assert (totals[:3], totals[-1], len(totals)) == ([20, 22.5, 25], 520, 201)
    assert loads.brief(totals) == [{"from": 20, "to": 520, "step": 2.5}]
    pounds = [round(v * loads.KG_PER_LB, 5) for v in (45, 35, 25, 10, 5, 2.5)]
    totals = loads.barbell_totals(gym(pounds[0], pounds))
    assert len(totals) == 221
    assert [round(v / loads.KG_PER_LB, 2) for v in totals[:4]] == [45, 50, 55, 60]
    counted = {"kind": "plate", "quantity": 2, "attributes": {"mass_kg": 5}}
    # The two units are not put on the same bar; plates that are counted go with both.
    assert loads.barbell_totals(gym(20, [20, pounds[0]], counted))[:5] == [20, 30, 60, 60.82332, 70]
    assert loads.brief([1, 2, 3]) == [1, 2, 3]
