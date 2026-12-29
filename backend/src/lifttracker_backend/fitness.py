# SPDX-License-Identifier: AGPL-3.0-or-later
"""One comparison for all the cardio: the heartbeats that the same effort costs ("Cardio fitness", docs/stats.md)."""

from collections.abc import Callable, Sequence
from datetime import timedelta
from math import sqrt
from statistics import fmean, median
from typing import Any

from .stats import _instant, _r

WATCH_MIN, FROM_MIN, TO_MIN, LEAST_MIN = 5, 10, 20, 8
SHARE = 0.8
STEADY_BAND, ALIKE_BAND, ALIKE_CADENCE, UNCHANGED = 0.2, 0.25, 0.1, 0.1
JUMP_BPM, JUMP_MIN, ODD_BPM = 15, 3, 20
MIN_SPEED_MPS, RUN_FROM_MPS = 0.5, 2.0
ALIKE_SPEED_MPS = {"walk": 0.1, "run": 0.2}
DEFAULT_REST_BPM, REST_DAYS = 60, 30
COMPARED, NEEDED = 4, 8
CHANGE_BPM, SHIFT_BPM = 5, 20
USUAL_SD_BPM, USUAL_WEIGHT = 3.5, 4
DAYS, LEFT_OUT = 180, 10
# What the body spends on moving the legs or the seat, as watts at the handle or at the pedals.
EMPTY_W = {"bike": 25, "elliptical": 25, "rower": 65}
MEASURES = ("speed_mps", "incline_percent", "power_w", "cadence_per_min", "resistance")

Minute = dict[str, float]


def _still(row: dict[str, float]) -> bool:
    if "power_w" in row or "cadence_per_min" in row:
        return row.get("power_w", 0) <= 0 and row.get("cadence_per_min", 0) <= 0
    return row.get("speed_mps", MIN_SPEED_MPS) < MIN_SPEED_MPS


def _minutes(samples: dict[str, Any]) -> tuple[dict[int, Minute], set[int], float]:
    """Averages per minute of the rows with movement, the minutes with a stop, and the share of the rows with
    movement that have a heart rate, from FROM_MIN on."""
    groups: dict[int, list[dict[str, float]]] = {}
    stops: set[int] = set()
    moving = read = 0
    for i, t in enumerate(samples.get("t_s") or []):
        minute = int(t // 60)
        if not WATCH_MIN <= minute < TO_MIN:
            continue
        row = {k: c[i] for k in (*MEASURES, "hr_bpm") if (c := samples.get(k)) and c[i] is not None}
        if not row.get("hr_bpm"):
            row.pop("hr_bpm", None)
        if _still(row):
            stops.add(minute)
            continue
        if minute >= FROM_MIN:
            moving += 1
            read += "hr_bpm" in row
        groups.setdefault(minute, []).append(row)
    means = {
        m: {k: fmean(v) for k in (*MEASURES, "hr_bpm") if (v := [r[k] for r in rows if k in r])}
        for m, rows in groups.items()
    }
    return means, stops, read / moving if moving else 0


def _effort(session: dict[str, Any], minutes: list[Minute]) -> tuple[tuple, Callable[[Minute], float | None]] | None:
    """What only like sessions share, and the effort of a minute above rest; None when the machine did not say it."""
    kind, machine = session.get("kind") or "treadmill", session.get("machine")

    def known(name: str) -> list[float]:
        return [m[name] for m in minutes if name in m]

    enough = SHARE * len(minutes)
    if kind == "treadmill":
        speeds = known("speed_mps")
        if len(speeds) < enough:
            return None
        run = median(speeds) >= RUN_FROM_MPS
        flat, climb = (0.2, 0.9) if run else (0.1, 1.8)  # ml/kg/min per m/min

        def belt(m: Minute) -> float | None:
            speed = m.get("speed_mps")
            return speed * 60 * (flat + climb * max(0.0, m.get("incline_percent", 0.0)) / 100) if speed else None

        return ("run" if run else "walk", machine), belt
    if kind in EMPTY_W and len(known("power_w")) >= enough:
        return (kind, machine, "power"), lambda m: m["power_w"] + EMPTY_W[kind] if m.get("power_w") else None
    if kind == "rower" and len(known("speed_mps")) >= enough:
        # The usual relation between pace and power on rowing machines.
        return (
            kind,
            machine,
            "pace",
        ), lambda m: 2.8 * m["speed_mps"] ** 3 + EMPTY_W[kind] if m.get("speed_mps") else None
    if len(known("cadence_per_min")) < enough:
        return None
    levels = known("resistance")
    if len(levels) < enough:
        # Steps have a height of their own, pedals and handles say nothing without the resistance.
        return ((kind, machine, "cadence"), lambda m: m.get("cadence_per_min")) if kind == "climber" else None
    level = round(median(levels))
    return (
        kind,
        machine,
        "cadence",
        level,
    ), lambda m: m.get("cadence_per_min") if round(m.get("resistance", -1)) == level else None


def _jumps(beats: dict[int, float], efforts: dict[int, float], stops: set[int]) -> bool:
    """Whether the heart rate leaps while the work stays the same: the watch lost the pulse or found it again."""
    for m, bpm in beats.items():
        for before in range(m - JUMP_MIN, m):
            if before not in beats:
                continue
            around = range(before - 1, m + 1)
            if any(k in stops or (k in efforts and abs(efforts[k] / efforts[m] - 1) > UNCHANGED) for k in around):
                continue
            # While warming up it may well rise.
            leap = beats[before] - bpm if before < FROM_MIN else abs(beats[before] - bpm)
            if leap > JUMP_BPM:
                return True
    return False


def reading(session: dict[str, Any]) -> dict[str, Any] | str:
    """Effort and mean heart rate of a session once warm, or why it cannot be compared. Always over the same minutes:
    the pulse drifts upwards, so a longer session would look like a worse one."""
    samples = session.get("samples") or {}
    everything, stops, share = _minutes(samples)
    by_minute = {m: row for m, row in everything.items() if m >= FROM_MIN}
    if len(by_minute) < LEAST_MIN or samples["t_s"][-1] < TO_MIN * 60 - 30:
        return "short"
    if share == 0:
        return "no_heart_rate"
    found = _effort(session, list(by_minute.values()))
    if found is None:
        return "no_effort"
    key, effort_of = found
    efforts = {m: e for m, row in everything.items() if (e := effort_of(row))}
    warm = {m: e for m, e in efforts.items() if m >= FROM_MIN}
    if not warm:
        return "uneven"
    middle = median(warm.values())
    kept = {m: e for m, e in warm.items() if abs(e / middle - 1) <= STEADY_BAND}
    if len(kept) < LEAST_MIN:
        return "uneven"
    beats = {m: everything[m]["hr_bpm"] for m in efforts if "hr_bpm" in everything[m]}
    counted = [m for m in kept if m in beats]
    if share < SHARE or len(counted) < SHARE * len(kept):
        return "gaps"
    if _jumps(beats, efforts, stops):
        return "lost"
    means = {k: fmean(v) for k in MEASURES if (v := [by_minute[m][k] for m in counted if k in by_minute[m]])}
    return {
        "key": key,
        "activity": key[0],
        "effort": fmean(efforts[m] for m in counted),
        "avg_bpm": fmean(beats[m] for m in counted),
        "measures": {k: round(means[k], 2 if k == "speed_mps" else 1) if k in means else None for k in MEASURES},
    }


def _alike(a: dict[str, Any], b: dict[str, Any]) -> bool:
    if a["key"] != b["key"] or a["after_weights"] != b["after_weights"]:
        return False
    # The formulas are right about small differences of incline, less so about speed.
    speed = ALIKE_SPEED_MPS.get(a["activity"])
    if speed and abs(a["measures"]["speed_mps"] - b["measures"]["speed_mps"]) > speed + 0.001:
        return False
    return abs(a["effort"] / b["effort"] - 1) <= (ALIKE_CADENCE if "cadence" in a["key"] else ALIKE_BAND)


def _at(s: dict[str, Any], effort: float, rest: float) -> float:
    """The heart rate the session would have had at another effort."""
    return rest + (s["avg_bpm"] - rest) * effort / s["effort"]


def _odd(sessions: list[dict[str, Any]], rest: float) -> list[dict[str, Any]]:
    """Sessions far below those around them: the watch read a wrong pulse from start to end."""
    beats = [_at(s, sessions[-1]["effort"], rest) for s in sessions]
    odd = []
    for i, s in enumerate(sessions):
        near = beats[max(0, i - 2) : i] + beats[i + 1 : i + 3]
        if len(near) > 1 and median(near) - beats[i] > ODD_BPM:
            odd.append(s)
    return odd


def _group(sessions: list[dict[str, Any]], rest: float) -> dict[str, Any]:
    """Sessions of one kind, oldest first, each with the heart rate it would have had at the effort of the last."""
    last = sessions[-1]
    rows = [
        {
            "session_id": s["session_id"],
            "started_at": s["started_at"],
            "avg_bpm": _r(s["avg_bpm"]),
            "same_effort_bpm": _r(_at(s, last["effort"], rest)),
        }
        for s in sessions
    ]
    n = min(COMPARED, len(rows) // 2)
    change, shift, spread = None, 0.0, 0.0
    if n:
        beats, efforts = [r["same_effort_bpm"] for r in rows], [s["effort"] for s in sessions]
        change = median(beats[-n:]) - median(beats[-2 * n : -n])
        spread = sum(sum((b - fmean(half)) ** 2 for b in half) for half in (beats[-n:], beats[-2 * n : -n]))
        shift = abs(median(efforts[-n:]) / median(efforts[-2 * n : -n]) - 1)
    return {
        "activity": last["activity"],
        "after_weights": last["after_weights"],
        **last["measures"],
        "sessions": rows,
        "compared": 2 * n,
        "change_bpm": _r(change),
        "_shift": shift,
        "_spread": spread,
    }


def _change(groups: list[dict[str, Any]], sure_rest: bool) -> tuple[float | None, float]:
    """The changes of the groups put together, and how large it must be to mean something for this person."""
    used = [g for g in groups if g["compared"]]
    if not used:
        return None, 0
    compared = sum(g["compared"] for g in used)
    change = sum(g["change_bpm"] * g["compared"] for g in used) / compared
    shift = sum(g["_shift"] * g["compared"] for g in used) / compared
    # Few sessions say little about how much the person swings: the usual swing counts as some more of them.
    free = sum(g["compared"] - 2 for g in used)
    swing = sqrt(
        (USUAL_WEIGHT * USUAL_SD_BPM**2 + sum(g["_spread"] for g in used)) / (USUAL_WEIGHT + free) * NEEDED / compared
    )
    return change, max(CHANGE_BPM, 2 * swing) + SHIFT_BPM * (1 if sure_rest else 2) * shift


def compare(sessions: Sequence[dict[str, Any]], resting: Sequence[float]) -> dict[str, Any]:
    """`sessions` oldest first, each `{document, session_id, name, started_at, after_weights}`; `document` is None
    for a session no machine recorded. `resting`: the resting heart rate of the days, oldest first."""
    rest = median(resting[-REST_DAYS:]) if resting else DEFAULT_REST_BPM
    dated = [(at, s) for s in sessions if (at := _instant(s["started_at"]))]
    recent = [s for at, s in dated if at >= dated[-1][0] - timedelta(days=DAYS)]
    left, out = [], []

    def leave(s: dict[str, Any], reason: str) -> None:
        out.append({k: s[k] for k in ("session_id", "name", "started_at")} | {"reason": reason})

    for s in recent:
        read = reading(s["document"]) if s["document"] else "not_recorded"
        if isinstance(read, str):
            leave(s, read)
        else:
            left.append(s | read)
    groups = []
    while left:
        last = left[-1]
        group = [s for s in left if _alike(s, last)]
        odd = _odd(group, rest)
        for s in odd:
            leave(s, "lost")
        group = [s for s in group if s not in odd]
        left = [s for s in left if not _alike(s, last)]
        if group:
            groups.append(_group(group, rest))
    change, limit = _change(groups, sure_rest=bool(resting))
    compared = sum(g["compared"] for g in groups)
    out.sort(key=lambda s: _instant(s["started_at"]), reverse=True)
    return {
        "resting_bpm": _r(rest),
        "compared": compared,
        "needed": NEEDED,
        "change_bpm": _r(change),
        "changed": abs(change) >= limit if change is not None and compared >= NEEDED else None,
        "groups": [{k: v for k, v in g.items() if not k.startswith("_")} for g in groups],
        "left_out": out[:LEFT_OUT],
    }
