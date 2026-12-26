# SPDX-License-Identifier: AGPL-3.0-or-later
"""Loads achievable with a gym's inventory (docs/data-model.md, "Equipment")."""

from typing import Any

Gym = dict[str, Any]
EPS = 1e-6
# Loads made in pounds are not round in kg: fewer digits would add up to another load.
DIGITS = 5
# More than any real gym has; beyond it the inventory is a typing error and would only cost time.
MAX_STEPS = 2000
MAX_PAIRS = 50


def _items(gym: Gym, kind: str) -> list[dict[str, Any]]:
    return [e for e in gym.get("equipment", []) if e.get("kind") == kind]


def _number(value: Any) -> float | None:
    return float(value) if isinstance(value, int | float) and not isinstance(value, bool) else None


def _fits(plate: dict[str, Any], sleeve: float | None) -> bool:
    bore = _number((plate.get("attributes") or {}).get("diameter_m"))
    return sleeve is None or bore is None or abs(bore - sleeve) < 1e-4


def _pair_sums(gym: Gym, sleeve: float | None, limit: float | None = None) -> list[float]:
    """Masses reachable on one side, using at most half of each plate size (the other half mirrors it)."""
    sums = {0.0}
    for plate in _items(gym, "plate"):
        mass = _number((plate.get("attributes") or {}).get("mass_kg"))
        pairs = min(int(_number(plate.get("quantity")) or 1) // 2, MAX_PAIRS)
        if mass is None or mass <= 0 or not _fits(plate, sleeve):
            continue
        for _ in range(pairs):
            sums |= {round(s + mass, DIGITS) for s in sums if limit is None or s + mass <= limit + EPS}
    return sorted(sums)


def barbell_totals(gym: Gym, equipment_id: str | None = None) -> list[float]:
    """Totals (bar plus plates on both sides) for one bar, or for every bar of the gym."""
    totals: set[float] = set()
    for bar in _items(gym, "barbell"):
        if equipment_id and bar.get("id") != equipment_id:
            continue
        attrs = bar.get("attributes") or {}
        bar_kg = _number(attrs.get("bar_kg"))
        if bar_kg is None:
            continue
        for side in _pair_sums(gym, _number(attrs.get("sleeve_diameter_m"))):
            totals.add(round(bar_kg + 2 * side, DIGITS))
    return sorted(totals)


def plate_side_loads(gym: Gym) -> list[float]:
    """Plates per side of a plate-loaded implement, the implement itself excluded (`per_side`)."""
    return _pair_sums(gym, None)


def dumbbell_loads(gym: Gym) -> list[float]:
    """Loads per hand: fixed dumbbells, selector dumbbells and plate-loaded handles."""
    loads: set[float] = set()
    for item in _items(gym, "fixed_weight"):
        attrs = item.get("attributes") or {}
        mass = _number(attrs.get("mass_kg"))
        if mass is not None and attrs.get("subkind", "dumbbell") == "dumbbell":
            loads.add(round(mass, DIGITS))
    for item in _items(gym, "adjustable_dumbbell"):
        attrs = item.get("attributes") or {}
        low, high, step = (_number(attrs.get(k)) for k in ("min_kg", "max_kg", "increment_kg"))
        if low is None or high is None or not step or step <= 0 or (high - low) / step > MAX_STEPS:
            continue
        value = low
        while value <= high + 0.005:
            loads.add(round(value, DIGITS))
            value += step
    for item in _items(gym, "dumbbell_handle"):
        attrs = item.get("attributes") or {}
        handle = _number(attrs.get("handle_kg"))
        if handle is None:
            continue
        limit = _number(attrs.get("max_plates_kg"))
        for side in _pair_sums(gym, _number(attrs.get("sleeve_diameter_m")), limit / 2 if limit else None):
            loads.add(round(handle + 2 * side, DIGITS))
    return sorted(loads)


def nearest(loads: list[float], target: float, count: int = 2) -> list[float]:
    return sorted(sorted(loads, key=lambda v: (abs(v - target), v))[:count])


def has(loads: list[float], target: float) -> bool:
    return any(abs(v - target) < 0.005 for v in loads)
