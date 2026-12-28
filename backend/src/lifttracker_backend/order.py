# SPDX-License-Identifier: AGPL-3.0-or-later
"""The sets of a routine as the app goes through them, with the rest after each (docs/data-model.md, "Routine content").

The same rules as `startWorkout`, `setsInOrder` and `restAfter` in web/src/lib/workout.ts: they change together."""

from typing import Any

Doc = dict[str, Any]

WARMUP_REST_S = 60
DEFAULT_REST_S = 120


def _is_warmup(one: Doc) -> bool:
    return one.get("set_type") == "warmup"


def _blocks(items: list[Doc]) -> list[list[Doc]]:
    """What is done together: one exercise, or the consecutive ones of one group."""
    blocks: list[list[Doc]] = []
    for item in items:
        group = item.get("superset_group")
        if blocks and group is not None and blocks[-1][0].get("superset_group") == group:
            blocks[-1].append(item)
        else:
            blocks.append([item])
    return blocks


def sets_in_order(content: Doc, exercises: dict[str, Doc], default_rest_s: int | None = None) -> list[Doc]:
    """One row per set, in the order of the workout. `set` counts from 1 in the `sets` of the exercise."""
    default = DEFAULT_REST_S if default_rest_s is None else default_rest_s
    rows: list[Doc] = []
    for block in _blocks(content.get("exercises") or []):
        rests = [e["rest_s"] if e.get("rest_s") is not None else (default if e is block[-1] else 0) for e in block]
        work = [[(n, s) for n, s in enumerate(e.get("sets") or [], 1) if not _is_warmup(s)] for e in block]
        warm = [(i, n, s) for i, e in enumerate(block) for n, s in enumerate(e.get("sets") or [], 1) if _is_warmup(s)]

        def row(i: int, n: int, one: Doc, rest: int, block: list[Doc] = block) -> Doc:
            exercise = exercises.get(str(block[i].get("exercise_id", "")).lower()) or {}
            return {
                "key": block[i].get("key"),
                "exercise": exercise.get("name_en") or "?",
                "set": n,
                "set_type": one.get("set_type"),
                "rest_after_s": rest,
            }

        def own(one: Doc, otherwise: int) -> int:
            return one["rest_s"] if one.get("rest_s") is not None else otherwise

        for i, n, s in warm:
            before_work = (i, n) == warm[-1][:2] and bool(work[i])
            rows.append(row(i, n, s, own(s, max(rests) if before_work else WARMUP_REST_S)))
        for turn in range(max((len(sets) for sets in work), default=0)):
            here = [i for i, sets in enumerate(work) if turn < len(sets)]
            for i in here:
                n, s = work[i][turn]
                rest = own(s, rests[i])
                if i == here[-1] and i < len(block) - 1:
                    # The round ends early, because the exercises after it have fewer sets.
                    last = work[-1][-1][1] if work[-1] else {}
                    rest = max(rest, own(last, rests[-1]))
                rows.append(row(i, n, s, rest))
    return rows
