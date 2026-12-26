# SPDX-License-Identifier: AGPL-3.0-or-later
import json
import math

import pytest

from lifttracker_tools.push_samples import FOLDER, expected_of
from lifttracker_tools.push_speed import Push, PushMeter

G = 9.81


def feed(meter: PushMeter, seconds: float, start: float = 0.0, stroke: float = 0.0, turn: float = 0.0) -> float:
    """At rest, or `stroke` metres down and up in `seconds`; `turn` tilts the wrist (rad). Returns the end."""
    n = round(seconds * 50)
    w = 2 * math.pi / seconds
    for i in range(n):
        a = G - stroke / 2 * w * w * math.cos(w * i / 50)
        meter.add(start + i / 50 + 0.01, (a * math.cos(turn), a * math.sin(turn), 0.0))
    return start + n / 50


def lift(strokes: list[float], cycles: list[float], reps: int, setup: float = 0.0) -> list[Push]:
    meter = PushMeter()
    end = feed(meter, 8)
    if setup:
        end = feed(meter, 2.5, end, setup, turn=1.2)
    for stroke, cycle in zip(strokes, cycles, strict=True):
        end = feed(meter, cycle, end, stroke)
    feed(meter, 8, end)
    return meter.pushes(reps)


def test_a_clean_set() -> None:
    found = lift([0.4] * 5, [2.5] * 5, 5)
    assert len(found) == 5
    # The way up is the second half of each cycle.
    assert [p.start_s for p in found] == pytest.approx([9.25 + 2.5 * i for i in range(5)], abs=0.25)
    assert [p.stroke_m for p in found] == pytest.approx([0.4] * 5, abs=0.08)


def test_slower_reps_have_a_lower_speed() -> None:
    found = lift([0.4] * 5, [2.0, 2.0, 2.4, 2.8, 3.2], 5)
    speed = [p.stroke_m / p.duration_s for p in found]
    assert speed[4] < 0.75 * speed[1]


def test_a_setup_with_the_wrist_turned_is_not_a_rep() -> None:
    found = lift([0.4] * 5, [2.5] * 5, 5, setup=0.4)
    assert len(found) == 5
    assert found[0].start_s > 10.5


def test_a_last_push_cut_short_is_still_one() -> None:
    found = lift([0.4] * 7 + [0.16], [2.5] * 7 + [1.6], 8)
    assert len(found) == 8
    assert found[-1].stroke_m < 0.6 * found[3].stroke_m


def test_nothing_when_it_is_not_clear() -> None:
    assert lift([0.4] * 5, [2.5] * 5, 2) == []
    assert lift([0.4] * 5, [2.5] * 5, 6) == []
    assert lift([0.05] * 5, [2.5] * 5, 5) == []
    assert PushMeter().pushes(5) == []


def test_a_long_gap_or_clear_starts_again() -> None:
    meter = PushMeter()
    end = 0.0
    for _ in range(5):
        end = feed(meter, 2.5, end, 0.4)
    feed(meter, 5, end + 1)
    assert meter.pushes(5) == []
    end += 10
    for _ in range(5):
        end = feed(meter, 2.5, end, 0.4)
    feed(meter, 5, end)
    assert len(meter.pushes(5)) == 5
    meter.clear()
    assert meter.pushes(5) == []


def test_recorded_clips() -> None:
    expected = json.loads((FOLDER / "expected.json").read_text())
    got = expected_of()
    assert got.keys() == expected.keys()
    for name, pushes in expected.items():
        assert len(got[name]) == len(pushes), name
        for a, b in zip(got[name], pushes, strict=True):
            assert a == pytest.approx(b, abs=1e-6), name
