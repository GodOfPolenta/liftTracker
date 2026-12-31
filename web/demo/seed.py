# SPDX-License-Identifier: AGPL-3.0-or-later
"""Invented training data for the demo: fills a throwaway backend and saves its answers.

Run from backend/: uv run python ../web/demo/seed.py <it|en> <folder of the animations> <folder of the built demo>.
Writes data.<language>.json and slugs.json, and copies the animations it uses. Nothing here comes from a real person."""

import contextlib
import io
import json
import math
import os
import random
import shutil
import sys
import tempfile
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

tmp = tempfile.mkdtemp()
os.environ["LIFTTRACKER_DATA_DIR"] = tmp
from fastapi.testclient import TestClient

from lifttracker_backend.admin import main as admin
from lifttracker_backend.app import create_app
from lifttracker_backend.config import Settings

LANG, ANIMATIONS, OUT = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])


def say(it, en):
    return it if LANG == "it" else en


rnd = random.Random(7)
ZONE = ZoneInfo("Europe/Rome")
today = datetime.now(ZONE).replace(hour=0, minute=0, second=0, microsecond=0)


def uid():
    return str(uuid.UUID(int=rnd.getrandbits(128), version=4))


def iso(d):
    return d.isoformat(timespec="seconds")


def at(days_ago, h, m=0):
    return today - timedelta(days=days_ago) + timedelta(hours=h, minutes=m)


buf = io.StringIO()
with contextlib.redirect_stdout(buf):
    assert admin(["create-user", "Alex"]) == 0
token = buf.getvalue().strip().splitlines()[-1]
api = TestClient(create_app(Settings(data_dir=Path(tmp), max_recording_bytes=1024)))
H = {"Authorization": f"Bearer {token}"}


def put(path, doc):
    r = api.put(path, json=doc, headers=H)
    assert r.is_success, (path, r.text)


def get(path):
    r = api.get(path, headers=H)
    assert r.is_success, (path, r.text)
    return r.json()


catalog = get("/api/v1/exercises")["exercises"]
NAMES = {"Seated_Dumbbell_Press": "Shoulder press con manubri", "Dumbbell_Incline_Row": "Rematore con petto appoggiato"}
for e in catalog:
    if e["source_ref"] in NAMES:
        e["name_it"] = NAMES[e["source_ref"]]
by_ref = {e["source_ref"]: e for e in catalog}

PUSH, PULL, LEGS = say("Spinta", "Push"), say("Tirata", "Pull"), say("Gambe", "Legs")
FULL = say("Tutto il corpo in 30 minuti", "Full body in 30 minutes")
# Reference, start load, gain per week, sets, rep range, rest, warm-ups.
PLAN = {
    PUSH: [
        ("Barbell_Bench_Press_-_Medium_Grip", 57.5, 1.25, 4, (6, 8), 150, 2),
        ("Seated_Dumbbell_Press", 16, 0.4, 3, (8, 10), 120, 0),
        ("Dips_-_Triceps_Version", None, 0, 3, (8, 12), 120, 0),
        ("Side_Lateral_Raise", 8, 0.17, 3, (12, 15), 75, 0),
        ("Triceps_Pushdown_-_Rope_Attachment", 20, 0.5, 3, (10, 12), 75, 0),
    ],
    PULL: [
        ("Pullups", None, 0, 4, (5, 8), 150, 0),
        ("Seated_Cable_Rows", 45, 1, 4, (8, 10), 120, 1),
        ("Wide-Grip_Lat_Pulldown", 45, 0.8, 3, (10, 12), 105, 0),
        ("Lying_Rear_Delt_Raise", 6, 0.17, 3, (12, 15), 75, 0),
        ("Preacher_Curl", 22.5, 0.4, 3, (8, 10), 90, 0),
        ("Hammer_Curls", 12, 0.17, 2, (10, 12), 75, 0),
    ],
    LEGS: [
        ("Barbell_Squat", 70, 2, 4, (5, 8), 180, 2),
        ("Romanian_Deadlift", 65, 1.8, 3, (8, 10), 150, 1),
        ("Barbell_Hip_Thrust", 80, 2.2, 3, (8, 10), 120, 0),
        ("Lying_Leg_Curls", 25, 0.6, 3, (10, 12), 90, 0),
        ("Leg_Extensions", 35, 0.8, 2, (12, 15), 90, 0),
        ("Standing_Dumbbell_Calf_Raise", 18, 0.35, 3, (12, 15), 60, 0),
    ],
    FULL: [
        ("Dumbbell_Rear_Lunge", 12, 0.2, 3, (8, 10), 75, 0),
        ("Dumbbell_Incline_Row", 16, 0.2, 3, (8, 12), 75, 0),
        ("Seated_Dumbbell_Press", 14, 0.2, 2, (8, 10), 75, 0),
        ("Hanging_Leg_Raise", None, 0, 3, (8, 12), 60, 0),
        ("Dead_Bug", None, 0, 2, (10, 12), 45, 0),
    ],
}
STEP = {"per_hand": 2, "total": 2.5}


def load_on(row, week):
    ref, base, gain, *_ = row
    if base is None:
        return None
    step = STEP[by_ref[ref]["default_load_mode"]]
    return round((base + gain * week) / step) * step


routines = {}
for i, (name, rows) in enumerate(PLAN.items()):
    routines[name] = {
        "id": uid(),
        "name": name,
        "folder_id": None,
        "position": i + 1,
        "updated_at": iso(at(40, 12)),
        "content": {
            "notes": "",
            "exercises": [
                {
                    "key": f"e{j + 1}",
                    "exercise_id": by_ref[r[0]]["id"],
                    "rest_s": r[5],
                    "sets": [
                        {
                            "set_type": "warmup",
                            "reps_min": 6,
                            "reps_max": 6,
                            "load_kg": round(load_on(r, 11) * f / 2.5) * 2.5,
                            "load_mode": by_ref[r[0]]["default_load_mode"],
                            "rest_s": 60,
                        }
                        for f in (0.5, 0.75)[: r[6]]
                    ]
                    + [
                        {
                            "set_type": "normal",
                            "reps_min": r[4][0],
                            "reps_max": r[4][1],
                            "load_kg": load_on(r, 12),
                            "load_mode": by_ref[r[0]]["default_load_mode"],
                            "rest_s": r[5],
                        }
                        for _ in range(r[3])
                    ],
                }
                for j, r in enumerate(rows)
            ],
        },
    }
    put(f"/api/v1/routines/{routines[name]['id']}", routines[name])

GYM = {
    "id": uid(),
    "name": "Garage",
    "shared": False,
    "notes": None,
    "updated_at": iso(at(80, 10)),
    "stations": [],
    "equipment": [
        {
            "id": uid(),
            "kind": "barbell",
            "name": say("Bilanciere olimpico", "Olympic bar"),
            "quantity": 1,
            "attributes": {"bar_kg": 20},
        },
        *[
            {
                "id": uid(),
                "kind": "plate",
                "name": say(f"Disco {str(k).replace('.', ',')} kg", f"Plate {k} kg"),
                "quantity": q,
                "attributes": {"mass_kg": k},
            }
            for k, q in ((20, 4), (10, 2), (5, 2), (2.5, 2), (1.25, 2))
        ],
        {
            "id": uid(),
            "kind": "adjustable_dumbbell",
            "name": say("Manubri regolabili", "Adjustable dumbbells"),
            "quantity": 2,
            "attributes": {"min_kg": 2, "max_kg": 32, "increment_kg": 2},
        },
        {
            "id": uid(),
            "kind": "cable_stack",
            "name": say("Torre dei cavi", "Cable tower"),
            "quantity": 1,
            "attributes": {"min_kg": 5, "max_kg": 90, "increment_kg": 2.5},
        },
        {
            "id": uid(),
            "kind": "bench",
            "name": say("Panca regolabile", "Adjustable bench"),
            "quantity": 1,
            "attributes": {},
        },
        {
            "id": uid(),
            "kind": "cardio",
            "name": say("Tapis roulant", "Treadmill"),
            "quantity": 1,
            "attributes": {"type": "treadmill"},
        },
    ],
}
put(f"/api/v1/gyms/{GYM['id']}", GYM)
put(
    "/api/v1/me/profile",
    {"default_gym_id": GYM["id"], "default_rest_s": 120, "animation_style": "3d", "updated_at": iso(at(80, 10))},
)


def curve(length, ends, fit):
    """Beats every 5 s: a rise during each set and a fall after it."""
    beats, level = [], 92.0
    for t in range(0, length, 5):
        nxt = next(((s, e, hard) for s, e, hard in ends if s <= t < e + 8), None)
        goal = (118 + 38 * nxt[2]) if nxt else 98 - fit + 14 * min(1, t / 1800)
        level += (goal - level) * (0.17 if nxt else 0.1 + fit / 300)
        beats.append(round(level + rnd.uniform(-1.6, 1.6)))
    return beats


def log(name, days_ago, h, m):
    # The last push day went well, so that the demo has loads to propose for the next one.
    ready = name == PUSH and days_ago < 7
    week = 12 if ready else 12 - days_ago / 7
    now, start = at(days_ago, h, m), at(days_ago, h, m)
    items, efforts = [], []
    now += timedelta(seconds=150)
    for pos, row in enumerate(PLAN[name]):
        ref, base, gain, n, (lo, hi), rest, warm = row
        e, load, sets = by_ref[ref], load_on(row, week), []
        exact = (base + gain * week) - load if base else 0
        plan = routines[name]["content"]["exercises"][pos]["sets"]
        planned = load
        if ready and pos == len(PLAN[name]) - 1:
            load += STEP["total"]
        kinds = [("warmup", f) for f in (0.5, 0.75)[:warm]] + [("normal", 1)] * n
        for k, (kind, f) in enumerate(kinds):
            tired = max(0, k - warm)
            reps = (
                6
                if kind == "warmup"
                else max(
                    lo - 1,
                    min(
                        hi,
                        round(
                            (lo + hi) / 2
                            + 0.8
                            + exact * 0.8
                            + (week / 6 if base is None else 0)
                            - tired * 0.6
                            + rnd.uniform(-0.7, 0.7)
                        ),
                    ),
                )
            )
            if ready and pos < 2 and kind == "normal":
                reps = hi
            s0 = now
            now += timedelta(seconds=round(reps * 3.4 + rnd.uniform(4, 9)))
            sets.append(
                {
                    "id": uid(),
                    "position": k + 1,
                    "set_type": kind,
                    "load_kg": None if load is None else (load if f == 1 else round(load * f / 2.5) * 2.5),
                    "load_mode": None if load is None else e["default_load_mode"],
                    "reps": reps,
                    "rir": max(1, 3 - tired) if kind == "normal" and k == len(kinds) - 1 else None,
                    "completed": True,
                    "started_at": iso(s0),
                    "ended_at": iso(now),
                    "origin": "manual",
                    "rest_planned_s": 60 if kind == "warmup" else rest,
                    "planned": plan[k] if kind == "warmup" else {**plan[k], "load_kg": planned},
                }
            )
            efforts.append(
                (
                    (s0 - start).seconds,
                    (now - start).seconds,
                    0.35 if kind == "warmup" else min(1, 0.6 + 0.12 * tired + (0.15 if pos == 0 else 0)),
                )
            )
            now += timedelta(seconds=round((60 if kind == "warmup" else rest) * rnd.uniform(0.9, 1.22)))
        now += timedelta(seconds=rnd.randint(30, 110))
        items.append(
            {
                "id": uid(),
                "position": pos + 1,
                "exercise": {
                    "id": e["id"],
                    "name": e["name_en"],
                    "name_it": e["name_it"],
                    "source": "builtin",
                    "source_ref": ref,
                },
                "planned_key": f"e{pos + 1}",
                "superset_group": None,
                "notes": None,
                "sets": sets,
            }
        )
    length = (now - start).seconds
    doc = {
        "schema": "lifttracker.workout/1",
        "id": uid(),
        "name": name,
        "started_at": iso(start),
        "ended_at": iso(now),
        "time_zone": "Europe/Rome",
        "notes": None,
        "source": "app",
        "app_version": "demo",
        "routine_id": routines[name]["id"],
        "routine_revision": 1,
        "exercises": items,
        "recordings": [],
        "updated_at": iso(now),
        "feedback": {"energy": rnd.choice([3, 4, 4, 5]), "pain": 0},
    }
    if days_ago < 45:
        beats = curve(length, efforts, week * 0.9)
        doc["heart_rate"] = {
            "source": "watch",
            "started_at": iso(start),
            "t_s": list(range(0, length, 5)),
            "bpm": beats,
        }
    put(f"/api/v1/workouts/{doc['id']}", doc)
    return doc


# Three workouts of weights a week, with some weeks lighter.
workouts, order, k = [], [LEGS, PUSH, PULL], 0
for week in range(11, -1, -1):
    for off in (6, 4, 1) if week != 5 else (6,):
        if week == 8 and off == 4:
            continue
        workouts.append(log(order[k % 3], week * 7 + off, 18, rnd.randint(5, 50)))
        k += 1
    if week in (9, 4):
        workouts.append(log(FULL, week * 7 + 2, 7, 20))

cardio = []
for i, days in enumerate((79, 72, 66, 58, 51, 44, 37, 30, 22, 16, 9, 3)):
    n, start = 2400 + 60 * (i % 4), at(days, 7, 10 + i)
    ts = list(range(0, n, 10))
    hr, inc, spd, lvl = [], [], [], 88.0
    for t in ts:
        incline = 2 if t < 300 or t > n - 240 else 6 + 0.22 * i + 2.0 * math.sin(t / 260)
        speed = 1.25 if t < 180 or t > n - 180 else 1.53
        lvl += ((128 + 1.7 * math.sin(t / 260 - 0.8) if 300 <= t <= n - 240 else 104) - lvl) * 0.06
        hr.append(round(lvl + rnd.uniform(-1.2, 1.2)))
        inc.append(round(incline * 2) / 2)
        spd.append(speed)
    dist = sum(s * 10 for s in spd)
    doc = {
        "id": uid(),
        "schema": "lifttracker.cardio/1",
        "kind": "treadmill",
        "name": say("Tapis roulant", "Treadmill"),
        "started_at": iso(start),
        "ended_at": iso(start + timedelta(seconds=n)),
        "time_zone": "Europe/Rome",
        "hr_source": "strap",
        "hr_target": {"low_bpm": 124, "high_bpm": 132, "max_incline_percent": 12},
        "summary": {
            "duration_s": n,
            "distance_m": round(dist),
            "avg_speed_mps": round(dist / n, 3),
            "avg_incline_percent": round(sum(inc) / len(inc), 1),
            "elevation_gain_m": round(sum(s * 10 * p / 100 for s, p in zip(spd, inc))),
            "avg_hr_bpm": round(sum(hr) / len(hr)),
            "max_hr_bpm": max(hr),
            "energy_kcal": round(n / 60 * 7.4),
        },
        "samples": {"t_s": ts, "speed_mps": spd, "incline_percent": inc, "hr_bpm": hr},
        "updated_at": iso(start + timedelta(seconds=n)),
    }
    put(f"/api/v1/cardio/{doc['id']}", doc)
    cardio.append(doc)

records = []


def rec(kind, start, data, end=None):
    records.append(
        {
            "id": f"{kind}:demo:{iso(start)[:19]}",
            "type": kind,
            "start_at": iso(start),
            "end_at": iso(end) if end else None,
            "source": "demo",
            "data": data,
        }
    )


for d in range(60, -1, -1):
    steps = round(rnd.gauss(8300, 1900) + (2500 if d in (5, 12) else 0))
    hour = 23.9 if d else max(0.5, (datetime.now(ZONE) - today).seconds / 3600)
    rec("steps", at(d, 0), {"count": max(2900, steps) if d else 4100}, at(d, 0) + timedelta(hours=hour))
    asleep = rnd.gauss(7.2, 0.55)
    wake = at(d, 6, 40)
    bed = wake - timedelta(hours=asleep + 0.3)
    rec(
        "sleep",
        bed,
        {
            "stages": [
                {"stage": "light", "start_at": iso(bed), "end_at": iso(wake - timedelta(minutes=18))},
                {"stage": "awake", "start_at": iso(wake - timedelta(minutes=18)), "end_at": iso(wake)},
            ]
        },
        wake,
    )
    rec("resting_heart_rate", at(d, 6, 45), {"bpm": round(61 - (60 - d) / 14 + rnd.uniform(-1.3, 1.3))})
    rec("hrv_rmssd", at(d, 6, 45), {"ms": round(48 + 4 * math.sin(d / 3))})
    if d % 3 == 0:
        rec("body_mass", at(d, 7), {"kg": round(78.6 - (60 - d) * 0.026 + rnd.uniform(-0.25, 0.25), 1)})
        rec("body_fat", at(d, 7), {"percent": round(18.4 - (60 - d) * 0.02, 1)})
    if d % 20 == 0:
        rec("vo2_max", at(d, 8), {"ml_per_kg_min": round(43 + (60 - d) / 25, 1)})
for d, kind, h, mins, km, top, bpm in (
    (5, "running", 18, 42, 7.2, None, 148),
    (12, "biking", 10, 95, 29.5, 13.1, 129),
    (18, "hiking", 10, 165, 9.3, None, 112),
    (25, "biking", 15, 80, 24.6, 12.4, 131),
):
    s, e = at(d, h), at(d, h) + timedelta(minutes=mins)
    data = {"exercise_type": kind, "distance_m": km * 1000}
    if top:
        data["max_speed_mps"] = top
    rec("exercise", s, data, e)
    rec(
        "heart_rate",
        s,
        {
            "samples": [
                {"at": iso(s + timedelta(minutes=k)), "bpm": round(bpm + 20 * math.sin(k / 7) + rnd.uniform(-5, 5))}
                for k in range(0, mins, 2)
            ]
        },
        e,
    )
rec("heart_rate", at(0, 0), {"samples": [{"at": iso(at(0, 0)), "bpm": 58}]}, at(0, 0))
for i in range(0, len(records), 200):
    r = api.post("/api/v1/health/records", json={"records": records[i : i + 200]}, headers=H)
    assert r.is_success, r.text

for cat, title, body, days in (
    (
        "goal",
        say("Panca a 80 kg", "Bench press at 80 kg"),
        say(
            "Arrivare a 80 kg per 5 ripetizioni entro la primavera, senza perdere la tecnica.",
            "Reach 80 kg for 5 reps by spring, without losing technique.",
        ),
        70,
    ),
    (
        "preference",
        say("Un'ora al massimo", "One hour at most"),
        say(
            "Tre allenamenti a settimana, al massimo un'ora ciascuno. Preferisco il tardo pomeriggio.",
            "Three workouts a week, one hour each at most. I prefer the late afternoon.",
        ),
        70,
    ),
    (
        "limitation",
        say("Spalla destra", "Right shoulder"),
        say(
            "Ogni tanto dà fastidio nelle spinte sopra la testa: meglio manubri che bilanciere.",
            "Now and then it bothers me when pressing overhead: dumbbells rather than a barbell.",
        ),
        48,
    ),
    (
        "principle",
        say("Quando aumentare", "When to add load"),
        say(
            "Il peso sale solo quando tutte le serie arrivano in cima all'intervallo di ripetizioni.",
            "The load goes up only when every set reaches the top of the rep range.",
        ),
        62,
    ),
    (
        "decision",
        say("Gambe dopo la corsa", "Legs after a run"),
        say(
            "Il giorno dopo una corsa lunga niente squat pesante.",
            "No heavy squat on the day after a long run.",
        ),
        11,
    ),
):
    i = uid()
    put(
        f"/api/v1/coach/notes/{i}",
        {
            "id": i,
            "category": cat,
            "basis": "coach" if cat in ("principle", "decision") else "person",
            "title": title,
            "body": body,
            "updated_at": iso(at(days, 21)),
        },
    )
last = {n: [w for w in workouts if w["name"] == n][-1] for n in order}
for n, body in (
    (
        PUSH,
        say(
            "Buona seduta: in panca hai tenuto le ripetizioni fino all'ultima serie. La prossima volta puoi salire di poco e ripartire dalle ripetizioni più basse.",
            "Good session: on the bench you kept your reps until the last set. Next time you can go up a little and start again from the fewest reps.",
        ),
    ),
    (
        LEGS,
        say(
            "Lo squat cresce con regolarità: in tre mesi oltre 20 kg in più. Resta su questo peso finché tutte le serie arrivano a 8.",
            "The squat grows steadily: over 20 kg more in three months. Stay at this load until every set reaches 8.",
        ),
    ),
    (
        PULL,
        say(
            "Quattro serie da 8 nelle trazioni, tutte in cima all'intervallo. Ti ho proposto di alzare l'obiettivo.",
            "Four sets of 8 pull-ups, all at the top of the range. I suggested raising the goal.",
        ),
    ),
):
    i = uid()
    put(
        f"/api/v1/coach/comments/{i}",
        {
            "id": i,
            "target_type": "workout",
            "target_id": last[n]["id"],
            "body": body,
            "updated_at": last[n]["ended_at"],
        },
    )

out = {}
for p in (
    "/api/v1/me",
    "/api/v1/stats/heart",
    "/api/v1/stats/activity",
    "/api/v1/cardio",
    "/api/v1/coach/notes",
    "/api/v1/coach/comments",
    "/api/v1/health/summary?days=28",
):
    out[p] = get(p)
out["/api/v1/me"]["animation_styles"] = ["drawn", "3d"]
for list_ in (out["/api/v1/coach/notes"]["notes"], out["/api/v1/coach/comments"]["comments"]):
    for x in list_:
        if x.get("basis") != "person":
            x["updated_by"] = x["author"] = "ai"  # written through the assistant in the real app
for c in cardio:
    out[f"/api/v1/cardio/{c['id']}"] = get(f"/api/v1/cardio/{c['id']}")
for w in workouts:
    out[f"/api/v1/stats/workouts/{w['id']}"] = get(f"/api/v1/stats/workouts/{w['id']}")
used = {by_ref[r[0]]["id"] for rows in PLAN.values() for r in rows}
for e in sorted(used):
    out[f"/api/v1/stats/exercises/{e}"] = get(f"/api/v1/stats/exercises/{e}")

# A change suggested by the assistant, waiting for a yes.
new = json.loads(json.dumps(routines[PULL]["content"]))
for s in new["exercises"][0]["sets"]:
    s["reps_min"], s["reps_max"] = 6, 10
new["exercises"][4]["sets"].append(dict(new["exercises"][4]["sets"][-1]))
proposal = {
    "id": uid(),
    "routine_id": routines[PULL]["id"],
    "base_revision": 1,
    "name": PULL,
    "content": new,
    "status": "pending",
    "author": "ai",
    "created_at": iso(at(1, 21)),
    "decided_at": None,
    "rationale": say(
        "Nelle trazioni hai fatto 8 ripetizioni in tutte e quattro le serie: alzo l'obiettivo a 6-10. Aggiungo anche una serie di curl alla panca Scott, perché c'è ancora margine sui bicipiti.",
        "You did 8 pull-ups in all four sets: I raise the goal to 6-10. I also add a set of preacher curls, because there is still room on the biceps.",
    ),
    "validation": {"ok": True, "errors": [], "warnings": []},
}
docs = (
    [["workout", get(f"/api/v1/workouts/{w['id']}")] for w in workouts]
    + [["routine", get(f"/api/v1/routines/{r['id']}")] for r in routines.values()]
    + [["gym", get(f"/api/v1/gyms/{GYM['id']}")]]
)
rows = [{"key": "day", "value": today.date().isoformat()}, {"key": "proposals", "value": [proposal]}]
rows += [{"key": "doc", "kind": k, "value": v} for k, v in docs]
rows += [{"key": "answer", "path": p, "value": v} for p, v in out.items()]
keep = (
    "id",
    "source",
    "source_ref",
    "name_en",
    "name_it",
    "equipment_kinds",
    "primary_muscles",
    "secondary_muscles",
    "tracking_type",
    "category",
    "mechanic",
    "force",
    "default_load_mode",
    "unilateral",
    "media_ref",
)
for e in catalog:
    x = {k: e[k] for k in keep if k in e}
    if e["id"] in used:
        x["instructions_en"], x["instructions_it"] = e.get("instructions_en"), e.get("instructions_it")
    rows.append({"key": "exercise", "value": x})
(OUT / f"data.{LANG}.json").write_text(
    "[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n",
    encoding="utf-8",
)

# Every exercise done here moves: its animation in both styles, man and woman, from both sides.
index = json.loads((ANIMATIONS / "index.json").read_text(encoding="utf-8"))
slugs = {}
for e in catalog:
    if e["id"] in used:
        slug = slugs[e["id"]] = next(s for s, v in index.items() if e["source_ref"] in v["free_exercise_db"])
        for style in ("", "3d", "3d-woman"):
            folder = OUT / "animations" / style
            folder.mkdir(parents=True, exist_ok=True)
            for side in ("front", "back"):
                shutil.copy(ANIMATIONS / style / f"{slug}-{side}.webp", folder)
(OUT / "slugs.json").write_text(json.dumps(slugs))
