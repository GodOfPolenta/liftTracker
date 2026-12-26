# SPDX-License-Identifier: AGPL-3.0-or-later
"""Builds src/lifttracker_backend/catalog.json from yuhonas/free-exercise-db (public domain).

Usage: uv run python scripts/build_catalog.py path/to/dist/exercises.json
The output is committed; run this again only to pick up a newer upstream file.
"""

import json
import sys
import uuid
from pathlib import Path

from names_it import NAMES_IT

EQUIPMENT = {
    "barbell": ["barbell"],
    "e-z curl bar": ["barbell"],
    "dumbbell": ["fixed_weight", "dumbbell_handle", "adjustable_dumbbell"],
    "kettlebells": ["fixed_weight"],
    "cable": ["cable_stack"],
    "machine": ["machine"],
    "bands": ["band"],
    "body only": [],
    None: [],
}
#: Italian instructions, step by step, by `source_ref`: the exercises that have an animation. Translated
#: by hand from the catalog, without its mentions of missing pages and its outdated "knees never past the toes".
#: The others show in English.
INSTRUCTIONS_IT = json.loads(Path(__file__).with_name("instructions_it.json").read_text(encoding="utf-8"))
#: English instructions corrected after a review of technique and language: used instead of the upstream text.
INSTRUCTIONS_EN = json.loads(Path(__file__).with_name("instructions_en.json").read_text(encoding="utf-8"))
OUT = Path(__file__).resolve().parent.parent / "src" / "lifttracker_backend" / "catalog.json"


#: Strength exercises that are a position to hold: counted in seconds.
HELD = {
    "Plank",
    "Side_Bridge",
    "Isometric_Chest_Squeezes",
    "Isometric_Neck_Exercise_-_Front_And_Back",
    "Isometric_Neck_Exercise_-_Sides",
}
#: The same with a load: held or carried for a time.
HELD_LOAD = {"Farmers_Walk", "Rickshaw_Carry", "Yoke_Walk", "Plate_Pinch"}


def exercise_id(source_ref: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "lifttracker:exercise:free-exercise-db:" + source_ref))


def convert(e: dict) -> dict:
    equipment = e.get("equipment")
    category = e.get("category")
    if category in ("stretching", "cardio") or e["id"] in HELD:
        tracking = "duration"
    elif e["id"] in HELD_LOAD:
        tracking = "weight_duration"
    elif equipment in ("body only", None):
        tracking = "reps_only"
    else:
        tracking = "weight_reps"
    return {
        "id": exercise_id(e["id"]),
        "source": "builtin",
        "source_ref": e["id"],
        "name_en": e["name"],
        "name_it": NAMES_IT.get(e["id"]),
        "equipment_kinds": EQUIPMENT.get(equipment, ["other"]),
        "primary_muscles": e.get("primaryMuscles", []),
        "secondary_muscles": e.get("secondaryMuscles", []),
        "category": category,
        "mechanic": e.get("mechanic"),
        "force": e.get("force"),
        "tracking_type": tracking,
        "unilateral": False,
        "default_load_mode": "per_hand" if equipment == "dumbbell" else "total",
        "vbt_capable": equipment in ("barbell", "e-z curl bar", "dumbbell", "kettlebells"),
        "instructions_en": "\n".join(INSTRUCTIONS_EN.get(e["id"], e.get("instructions", []))) or None,
        "instructions_it": "\n".join(INSTRUCTIONS_IT.get(e["id"], [])) or None,
        "media_ref": None,
        "archived": False,
    }


def main() -> None:
    source = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    exercises = sorted((convert(e) for e in source), key=lambda x: x["name_en"].lower())
    OUT.write_text(
        json.dumps({"source": "yuhonas/free-exercise-db", "exercises": exercises}, ensure_ascii=False, indent=0),
        encoding="utf-8",
    )
    print(f"{len(exercises)} exercises -> {OUT}")


if __name__ == "__main__":
    main()
