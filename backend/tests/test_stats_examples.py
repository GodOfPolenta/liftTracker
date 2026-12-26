# SPDX-License-Identifier: AGPL-3.0-or-later
"""The rules still give the examples the web app is checked against (docs/stats.md)."""

import json

import stats_examples


def test_the_rules_give_the_examples_shared_with_the_web_app():
    stored = json.loads(stats_examples.FILE.read_text(encoding="utf-8"))
    assert json.loads(json.dumps(stats_examples.answers(stored["workouts"]))) == stored["answers"]
