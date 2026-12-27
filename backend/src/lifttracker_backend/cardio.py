# SPDX-License-Identifier: AGPL-3.0-or-later
"""Cardio sessions recorded by the app (docs/data-model.md, "Cardio session")."""

from typing import Any

from .store import StoreError, parse_time

SCHEMA = "lifttracker.cardio/1"
KINDS = ("treadmill", "bike", "elliptical", "rower", "climber")
COLUMNS = ("speed_mps", "incline_percent", "distance_m", "hr_bpm", "cadence_per_min", "power_w", "resistance")
MAX_ROWS = 20000


def _bad(message: str) -> StoreError:
    return StoreError("invalid_document", message)


def check(doc: Any) -> None:
    """Raises StoreError unless the document is a storable cardio session (a deletion needs only its dates)."""
    if not isinstance(doc, dict):
        raise _bad("the body must be a JSON object")
    if doc.get("deleted_at"):
        return
    if doc.get("schema") != SCHEMA:
        raise _bad(f"expected schema {SCHEMA}")
    if doc.get("kind") not in KINDS:
        raise _bad(f"kind is one of: {', '.join(KINDS)}")
    try:
        start = parse_time(doc.get("started_at"))
        end = parse_time(doc["ended_at"]) if doc.get("ended_at") else None
    except (StoreError, ValueError, TypeError) as e:
        raise _bad("started_at and ended_at must be instants") from e
    if end is not None and end < start:
        raise _bad("ended_at is before started_at")
    samples = doc.get("samples") or {}
    times = samples.get("t_s", []) if isinstance(samples, dict) else None
    if not isinstance(times, list) or len(times) > MAX_ROWS:
        raise _bad(f"samples.t_s must be a list of at most {MAX_ROWS} numbers")
    if any(isinstance(t, bool) or not isinstance(t, int | float) for t in times) or times != sorted(times):
        raise _bad("samples.t_s must be increasing numbers")
    for name, column in samples.items():
        if name == "t_s":
            continue
        if name not in COLUMNS:
            raise _bad(f"unknown sample column {name!r}")
        if not isinstance(column, list) or len(column) != len(times):
            raise _bad(f"samples.{name} must have one value per t_s")
        if any(v is not None and (isinstance(v, bool) or not isinstance(v, int | float)) for v in column):
            raise _bad(f"samples.{name} holds numbers or nulls")


def without_samples(doc: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in doc.items() if k != "samples"}


def bucketed(samples: dict[str, list[Any]], bucket_s: int) -> dict[str, list[Any]]:
    """Averages each column over windows of bucket_s seconds (distance: the last value), to shorten long sessions."""
    times = samples.get("t_s") or []
    if not times or bucket_s <= 0:
        return samples
    columns = [c for c in COLUMNS if c in samples]
    groups: dict[int, list[int]] = {}
    for index, t in enumerate(times):
        groups.setdefault(int(t // bucket_s), []).append(index)
    result: dict[str, list[Any]] = {"t_s": [key * bucket_s for key in groups]}
    for name in columns:
        column = samples[name]
        values = []
        for rows in groups.values():
            present = [column[i] for i in rows if column[i] is not None]
            if not present:
                values.append(None)
            elif name == "distance_m":
                values.append(present[-1])
            else:
                values.append(round(sum(present) / len(present), 2))
        result[name] = values
    return result
