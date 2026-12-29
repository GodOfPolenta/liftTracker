# SPDX-License-Identifier: AGPL-3.0-or-later
from datetime import datetime, timedelta

from lifttracker_backend import fitness

FIRST = datetime.fromisoformat("2026-06-01T18:00:00+02:00")


def recorded(bpm, kind: str = "treadmill", minutes: int = 30, **columns) -> dict:
    """One row every 5 s; a column is a number or a function of the time."""
    times = list(range(0, minutes * 60, 5))
    if kind == "treadmill":
        columns = {"speed_mps": 1.6, "incline_percent": 4.0} | columns
    values = {k: [v(t) if callable(v) else v for t in times] for k, v in (columns | {"hr_bpm": bpm}).items()}
    return {"kind": kind, "machine": "M1", "samples": {"t_s": times} | values}


def compare(documents: list, after=(), resting=(60,), days: int = 3) -> dict:
    rows = [
        {
            "session_id": str(i),
            "name": "Cardio",
            "started_at": (FIRST + timedelta(days=days * i)).isoformat(),
            "after_weights": i in after,
            "document": d,
        }
        for i, d in enumerate(documents)
    ]
    return fitness.compare(rows, list(resting))


def test_only_the_warm_part_of_a_session_counts():
    read = fitness.reading(recorded(lambda t: 90 if t < 600 else 140 if t < 2400 else 170, minutes=60))
    assert read["activity"] == "walk" and read["avg_bpm"] == 140
    assert read["measures"]["speed_mps"] == 1.6 and read["measures"]["incline_percent"] == 4


def test_a_session_that_cannot_be_compared_says_why():
    assert fitness.reading(recorded(140, minutes=15)) == "short"
    assert fitness.reading(recorded(None)) == "no_heart_rate"
    assert fitness.reading(recorded(lambda t: 140 if t < 1000 else None)) == "gaps"
    # The pulse falls by 40 while belt and incline stay the same: the watch lost it.
    assert fitness.reading(recorded(lambda t: 140 if t < 900 else 100)) == "lost"
    assert fitness.reading(recorded(140, speed_mps=lambda t: 1.2 if t // 120 % 2 else 2.8)) == "uneven"
    assert fitness.reading(recorded(140, "bike", cadence_per_min=80)) == "no_effort"
    assert fitness.reading({"kind": "treadmill"}) == "short"
    out = compare([None, recorded(140)])
    assert [(r["session_id"], r["reason"]) for r in out["left_out"]] == [("0", "not_recorded")]


def test_a_stop_or_an_incline_that_moves_a_little_does_not_spoil_a_session():
    stop = recorded(lambda t: 115 if 1200 <= t < 1260 else 140, speed_mps=lambda t: 0 if 1200 <= t < 1260 else 1.6)
    assert fitness.reading(stop)["avg_bpm"] == 140
    held = fitness.reading(recorded(130, incline_percent=lambda t: 3 + t // 300 % 3))
    assert held["avg_bpm"] == 130


def test_two_sessions_give_a_first_comparison_and_eight_a_sure_one():
    one = compare([recorded(145)])
    assert (one["compared"], one["change_bpm"], one["changed"]) == (0, None, None) and len(one["groups"]) == 1
    two = compare([recorded(145), recorded(138)])
    assert (two["compared"], two["change_bpm"], two["changed"]) == (2, -7, None)
    fitter = compare([recorded(b) for b in [145] * 4 + [139] * 4])
    assert (fitter["compared"], fitter["change_bpm"], fitter["changed"]) == (8, -6, True)
    assert compare([recorded(b) for b in [143] * 4 + [140] * 4])["changed"] is False


def test_every_activity_counts_in_the_same_result_each_compared_with_itself():
    walks, rides = ([recorded(140), recorded(140), recorded(134), recorded(134)] for _ in range(2))
    rides = [recorded(b, "bike", power_w=120.0) for b in (125, 125, 119, 119)]
    both = compare([d for pair in zip(walks, rides, strict=True) for d in pair])
    assert (both["compared"], both["change_bpm"], both["changed"]) == (8, -6, True)
    assert [(g["activity"], g["change_bpm"]) for g in both["groups"]] == [("bike", -6), ("walk", -6)]


def test_a_harder_session_is_brought_back_to_the_effort_of_the_last_one():
    # 80 beats above rest at 4 %; a fifth more effort costs a fifth more of them, with the same fitness.
    harder = 0.1 + 1.8 * 0.04
    incline = (harder * 1.2 - 0.1) / 1.8 * 100
    same = compare([recorded(156, incline_percent=incline), recorded(140)])
    rows = same["groups"][0]["sessions"]
    assert same["change_bpm"] == 0 and [r["same_effort_bpm"] for r in rows] == [140, 140] and rows[0]["avg_bpm"] == 156
    # Different efforts leave more doubt: 6 beats are not enough here.
    unsure = compare([recorded(156 + 7, incline_percent=incline)] * 4 + [recorded(140)] * 4)
    assert unsure["change_bpm"] < -5 and unsure["changed"] is False
    assert len(compare([recorded(120, incline_percent=0), recorded(140)])["groups"]) == 2


def test_walks_runs_and_sessions_after_weights_are_not_mixed():
    mixed = compare([recorded(140), recorded(150, speed_mps=2.8), recorded(128)], after={2})
    assert [(g["activity"], g["after_weights"]) for g in mixed["groups"]] == [
        ("walk", True),
        ("run", False),
        ("walk", False),
    ]
    assert mixed["compared"] == 0


def test_the_effort_of_the_other_machines():
    rower = fitness.reading(recorded(140, "rower", speed_mps=4.0, cadence_per_min=24))
    assert round(rower["effort"]) == round(2.8 * 64 + 65)
    assert fitness.reading(recorded(140, "climber", cadence_per_min=60))["effort"] == 60
    level = [recorded(140, "bike", cadence_per_min=80, resistance=r) for r in (8, 8, 9)]
    assert [len(g["sessions"]) for g in compare(level)["groups"]] == [1, 2]
    elsewhere = recorded(140, "bike", cadence_per_min=80, resistance=8) | {"machine": "M2"}
    assert len(compare([level[0], elsewhere])["groups"]) == 2


def test_old_sessions_do_not_count_and_nothing_is_fine():
    assert len(compare([recorded(150), recorded(140)], days=200)["groups"][0]["sessions"]) == 1
    empty = compare([])
    assert empty["groups"] == [] and empty["left_out"] == [] and empty["changed"] is None


def test_a_wrong_pulse_never_looks_like_an_improvement():
    lost = [
        lambda t: 140 if t < 540 else 105,  # before the minutes that count
        lambda t: 100 if t < 900 else 140,  # found again half way
        lambda t: 140 if t < 930 else 112,  # in the middle of a minute
        lambda t: 140 if t < 900 else None if t < 960 else 100,  # after a minute without readings
    ]
    assert [fitness.reading(recorded(bpm)) for bpm in lost] == ["lost"] * 4
    assert fitness.reading(recorded(lambda t: 0 if t % 50 == 0 else 140))["avg_bpm"] == 140
    # Wrong from start to end: only the sessions around it can tell.
    low = compare([recorded(140), recorded(141), recorded(100), recorded(139), recorded(140)])
    assert [(r["session_id"], r["reason"]) for r in low["left_out"]] == [("2", "lost")]


def test_other_minutes_speeds_and_machines_do_not_pass_for_fitness():
    def drifting(t: int) -> float:
        return 130 + 0.5 * max(0, t / 60 - 10)

    assert compare([recorded(drifting, minutes=45), recorded(drifting, minutes=20)])["change_bpm"] == 0
    faster = [recorded(150, speed_mps=1.75, incline_percent=1.0), recorded(130, speed_mps=1.4, incline_percent=3.0)]
    assert compare(faster)["compared"] == 0
    assert compare([recorded(140), recorded(140, incline_percent=5.0) | {"machine": "M2"}])["compared"] == 0


def test_who_swings_more_needs_a_larger_change():
    swinging = [recorded(b) for b in (152, 138, 151, 139, 145, 131, 144, 132)]
    result = compare(swinging)
    assert result["change_bpm"] < -5 and result["changed"] is False
