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
# Of plates that never run out, the most a side can hold: enough for any lift and any leg press.
MAX_SIDE_KG = 250.0
# Two loads closer than this are the same one.
SAME_KG = 0.005
KG_PER_LB = 0.45359237
# The smallest plate that can be unlimited: a typing error of 0.001 kg would only cost time.
SMALLEST_KG = 0.1
# Longer lists are shortened for an assistant, which pays for every number it reads.
MAX_LISTED = 60


def _items(gym: Gym, kind: str) -> list[dict[str, Any]]:
    return [e for e in gym.get("equipment", []) if e.get("kind") == kind]


def is_kettlebell(item: dict[str, Any]) -> bool:
    if item.get("kind") != "fixed_weight":
        return False
    subkind = (item.get("attributes") or {}).get("subkind")
    # Some assistants write only the name.
    return subkind == "kettlebell" if subkind else "kettlebell" in str(item.get("name") or "").lower()


def kinds_in(gym: Gym) -> set[str]:
    """Kinds of equipment in a gym, to compare with `kinds_needed`: kettlebells apart from dumbbells of one weight."""
    return {"kettlebell" if is_kettlebell(e) else str(e.get("kind")) for e in gym.get("equipment", [])}


def kinds_needed(exercise: dict[str, Any]) -> set[str]:
    """Any of these is enough. An exercise with a kettlebell has `fixed_weight` alone, one with dumbbells all their
    kinds, and `kettlebell` when that does too."""
    kinds = set(exercise.get("equipment_kinds") or [])
    return {"kettlebell"} if kinds == {"fixed_weight"} else kinds


def _number(value: Any) -> float | None:
    return float(value) if isinstance(value, int | float) and not isinstance(value, bool) else None


def _fits(plate: dict[str, Any], sleeve: float | None) -> bool:
    bore = _number((plate.get("attributes") or {}).get("diameter_m"))
    return sleeve is None or bore is None or abs(bore - sleeve) < 1e-4


def is_pounds(kg: float) -> bool:
    """Whether a weight is written in pounds on the equipment: not round in kg, but a quarter of a pound is."""
    quarters = kg / KG_PER_LB * 4
    return abs(kg - round(kg, 2)) > EPS and abs(quarters - round(quarters)) < 1e-3


def _endless_sums(sums: set[float], masses: list[float], limit: float) -> set[float]:
    """`sums` plus any number of plates of each of `masses`. Pounds are rounded in kg: near doubles are dropped."""
    # By hundredth of a kg: what is already there has been, or will be, followed from there on.
    reached = {round(s * 100): s for s in sorted(sums, reverse=True)}
    for mass in masses:
        for start in list(reached.values()):
            value = round(start + mass, DIGITS)
            while value <= limit + EPS and round(value * 100) not in reached:
                reached[round(value * 100)] = value
                value = round(value + mass, DIGITS)
    kept: list[float] = []
    for value in sorted(reached.values()):
        if not kept or value - kept[-1] >= SAME_KG:
            kept.append(value)
    return set(kept)


def _pair_sums(gym: Gym, sleeve: float | None, limit: float | None = None) -> list[float]:
    """Masses reachable on one side, using at most half of each plate size (the other half mirrors it), or any
    number of those that are `unlimited`. Unlimited plates in kg and in pounds are not put on the same bar."""
    sums = {0.0}
    endless: dict[bool, list[float]] = {}
    for plate in _items(gym, "plate"):
        mass = _number((plate.get("attributes") or {}).get("mass_kg"))
        pairs = min(int(_number(plate.get("quantity")) or 1) // 2, MAX_PAIRS)
        if mass is None or mass <= 0 or not _fits(plate, sleeve):
            continue
        if (plate.get("attributes") or {}).get("unlimited") is True:
            if mass >= SMALLEST_KG:
                endless.setdefault(is_pounds(mass), []).append(mass)
            continue
        for _ in range(pairs):
            sums |= {round(s + mass, DIGITS) for s in sums if limit is None or s + mass <= limit + EPS}
    if endless:
        most = MAX_SIDE_KG if limit is None else min(limit, MAX_SIDE_KG)
        sums = sums.union(*(_endless_sums(sums, sorted(masses), most) for masses in endless.values()))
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
        if mass is not None and not is_kettlebell(item):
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


def kettlebell_loads(gym: Gym) -> list[float]:
    """The weight of each kettlebell there is."""
    masses = (
        _number((e.get("attributes") or {}).get("mass_kg")) for e in _items(gym, "fixed_weight") if is_kettlebell(e)
    )
    return sorted({round(m, DIGITS) for m in masses if m is not None})


def loads_in_hand(gym: Gym, exercise: dict[str, Any]) -> list[float]:
    """What there is to hold in one hand for an exercise: dumbbells, kettlebells, or both."""
    needed = kinds_needed(exercise)
    bells = kettlebell_loads(gym) if "kettlebell" in needed else []
    if bells and needed == {"kettlebell"}:
        return bells
    return sorted({*bells, *dumbbell_loads(gym)})


def brief(loads: list[float]) -> list[Any]:
    """A long list for an assistant: loads at the same distance become {"from", "to", "step"}."""
    if len(loads) <= MAX_LISTED:
        return list(loads)
    found: list[Any] = []
    i = 0
    while i < len(loads):
        j = i + 1
        while j + 1 < len(loads) and abs((loads[j + 1] - loads[j]) - (loads[i + 1] - loads[i])) < SAME_KG:
            j += 1
        if j - i >= 3:
            step = (loads[j] - loads[i]) / (j - i)
            found.append({"from": loads[i], "to": loads[j], "step": round(step, DIGITS)})
            i = j + 1
        else:
            found.append(loads[i])
            i += 1
    return found


def nearest(loads: list[float], target: float, count: int = 2) -> list[float]:
    return sorted(sorted(loads, key=lambda v: (abs(v - target), v))[:count])


def has(loads: list[float], target: float) -> bool:
    return any(abs(v - target) < 0.005 for v in loads)
