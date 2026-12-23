# SPDX-License-Identifier: AGPL-3.0-or-later
import json
import math

import pytest

from lifttracker_tools.rep_counter import RepCount, RepCounter
from lifttracker_tools.rep_samples import FOLDER, SHORT, count_clip, expected_of, short_of


def feed(counter: RepCounter, seconds: float, start: float = 0.0, reps: int = 0, cycle_s: float = 2.5) -> float:
    """At rest, or the forearm turning by about 70 degrees and back `reps` times. Returns the end."""
    n = round((reps * cycle_s if reps else seconds) * 50)
    for i in range(n):
        t = i / 50
        angle = speed = 0.0
        if reps:
            w = 2 * math.pi / cycle_s
            angle = 0.6 * (1 - math.cos(w * t))
            speed = 0.6 * w * math.sin(w * t)
        counter.add(start + t + 0.01, [9.8 * math.cos(angle), 9.8 * math.sin(angle), 0.0, 0.0, 0.0, speed])
    return start + n / 50


def counted(reps: int, cycle_s: float = 2.5) -> RepCount | None:
    counter = RepCounter()
    end = feed(counter, 0, feed(counter, 5), reps=reps, cycle_s=cycle_s)
    feed(counter, 4, end)
    return counter.count()


@pytest.mark.parametrize("reps", [4, 5, 8, 12, 20])
@pytest.mark.parametrize("cycle_s", [1.2, 2.5, 5.0])
def test_counts_a_clean_set(reps: int, cycle_s: float) -> None:
    found = counted(reps, cycle_s)
    assert found is not None
    assert found.reps == reps
    assert found.start_s == pytest.approx(5, abs=0.2 * cycle_s)
    assert found.end_s == pytest.approx(5 + reps * cycle_s, abs=0.2 * cycle_s)


def test_nothing_at_rest_or_for_one_rep() -> None:
    assert counted(1) is None
    counter = RepCounter()
    assert counter.count() is None
    feed(counter, 30)
    assert counter.count() is None


def test_an_old_set_is_forgotten() -> None:
    counter = RepCounter()
    feed(counter, 35, feed(counter, 0, reps=8))
    assert counter.count() is None


def test_a_long_gap_or_clear_starts_again() -> None:
    counter = RepCounter()
    end = feed(counter, 0, reps=8)
    feed(counter, 3, end + 1)
    assert counter.count() is None
    end = feed(counter, 0, end + 10, reps=8)
    assert counter.count() is not None
    counter.clear()
    assert counter.count() is None


def test_recorded_clips() -> None:
    expected = json.loads((FOLDER / "expected.json").read_text())
    found = expected_of()
    assert found.keys() == expected.keys()
    for name, want in expected.items():
        got = found[name]
        if want is None:
            assert got is None
        else:
            assert got == pytest.approx(want, rel=1e-6)


def test_recorded_clips_match_their_labels() -> None:
    labels = json.loads((FOLDER / "labels.json").read_text())
    for name, got in expected_of().items():
        assert (got["reps"] if got else 0) == labels[name]["reps"]


def test_short_sets_of_a_learned_movement() -> None:
    expected = json.loads((FOLDER / "short.json").read_text())
    found = short_of()
    assert found.keys() == expected.keys()
    for name, reps in SHORT.items():
        assert found[name] == pytest.approx(expected[name], rel=1e-6)
        assert found[name]["reps"] == reps
        # Not found without the movement.
        assert count_clip(FOLDER / f"{name}.csv", expected[name]["until_s"]) is None or reps > 2


def test_a_learned_movement_is_not_found_at_rest_or_in_another_exercise() -> None:
    shape = count_clip(FOLDER / "bench-press.csv").shape
    counter = RepCounter()
    feed(counter, 30)
    assert counter.count([shape]) is None
    assert count_clip(FOLDER / "rest.csv", shapes=[shape]) is None


def test_a_long_set_counts_the_same_with_its_movement() -> None:
    for name in SHORT:
        whole = count_clip(FOLDER / f"{name}.csv")
        assert count_clip(FOLDER / f"{name}.csv", shapes=[whole.shape]).reps == whole.reps
