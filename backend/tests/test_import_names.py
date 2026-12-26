# SPDX-License-Identifier: AGPL-3.0-or-later
"""Exercise names written by other apps find their exercise in the catalog."""

import pytest

from lifttracker_backend.catalog import builtin
from lifttracker_backend.import_aliases import ALIASES
from lifttracker_backend.importer import Matcher, norm


def test_every_alias_is_normalised_and_leads_to_the_catalog() -> None:
    known = {exercise.get("source_ref") for exercise in builtin()[0].values()}
    assert [name for name, ref in ALIASES.items() if ref not in known or norm(name) != name] == []


@pytest.mark.parametrize(
    ("title", "ref"),
    [
        ("Bench Press (Barbell)", "Barbell_Bench_Press_-_Medium_Grip"),
        ("Lat Pulldown (Cable)", "Wide-Grip_Lat_Pulldown"),
        ("Pull Up", "Pullups"),
        ("Romanian Deadlift (Barbell)", "Romanian_Deadlift"),
        ("Leg Press (Machine)", "Leg_Press"),
        ("Panca Piana (Bilanciere)", "Barbell_Bench_Press_-_Medium_Grip"),
    ],
)
def test_common_names_in_both_languages(title: str, ref: str) -> None:
    found = Matcher(builtin()[0], "user").find(title)
    assert found is not None
    assert found["source_ref"] == ref
