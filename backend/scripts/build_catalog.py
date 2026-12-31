# SPDX-License-Identifier: AGPL-3.0-or-later
"""Builds src/lifttracker_backend/catalog.json from yuhonas/free-exercise-db (public domain), plus a few of our own.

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
#: Exercises that upstream puts under "other", and that need something a gym can name.
KINDS = {
    "Band_Assisted_Pull-Up": EQUIPMENT["bands"],
    "Seated_Band_Hamstring_Curl": EQUIPMENT["bands"],
    "Weighted_Sit-Ups_-_With_Bands": EQUIPMENT["bands"],
    "Farmers_Walk": [*EQUIPMENT["dumbbell"], "kettlebell"],
}
#: Exercises that upstream ties to a kettlebell, and that are the same with a dumbbell.
ALSO_DUMBBELL = {"Goblet_Squat", "Alternating_Renegade_Row", "Alternating_Floor_Press"}
TWO_DUMBBELLS = {"Alternating_Renegade_Row", "Alternating_Floor_Press"}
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
    "wall-sit",
}
#: The same with a load: held or carried for a time.
HELD_LOAD = {"Farmers_Walk", "Rickshaw_Carry", "Yoke_Walk", "Plate_Pinch"}
#: Of those counted in seconds, stretches included, the ones done on one side and then on the other: each side has its
#: own time. Not those that change side at every repetition.
EACH_SIDE = {
    "90_90_Hamstring",
    "Adductor",
    "All_Fours_Quad_Stretch",
    "Ankle_Circles",
    "Ankle_On_The_Knee",
    "Anterior_Tibialis-SMR",
    "Brachialis-SMR",
    "Calf_Stretch_Hands_Against_Wall",
    "Calves-SMR",
    "Chair_Leg_Extended_Stretch",
    "Chair_Lower_Back_Stretch",
    "Chest_Stretch_on_Stability_Ball",
    "Dancers_Stretch",
    "Foot-SMR",
    "Front_Leg_Raises",
    "Hamstring-SMR",
    "Hamstring_Stretch",
    "Hip_Circles_prone",
    "IT_Band_and_Glute_Stretch",
    "Iliotibial_Tract-SMR",
    "Intermediate_Groin_Stretch",
    "Intermediate_Hip_Flexor_and_Quad_Stretch",
    "Isometric_Neck_Exercise_-_Sides",
    "Knee_Across_The_Body",
    "Kneeling_Hip_Flexor",
    "Latissimus_Dorsi-SMR",
    "Leg-Up_Hamstring_Stretch",
    "Lower_Back-SMR",
    "Lying_Crossover",
    "Lying_Glute",
    "Lying_Hamstring",
    "Lying_Prone_Quadriceps",
    "Middle_Back_Stretch",
    "On-Your-Back_Quad_Stretch",
    "On_Your_Side_Quad_Stretch",
    "One_Arm_Against_Wall",
    "One_Half_Locust",
    "One_Handed_Hang",
    "One_Knee_To_Chest",
    "Overhead_Lat",
    "Overhead_Triceps",
    "Peroneals-SMR",
    "Peroneals_Stretch",
    "Piriformis-SMR",
    "Plate_Pinch",
    "Posterior_Tibialis_Stretch",
    "Quad_Stretch",
    "Quadriceps-SMR",
    "Rear_Leg_Raises",
    "Runners_Stretch",
    "Seated_Calf_Stretch",
    "Seated_Floor_Hamstring_Stretch",
    "Seated_Glute",
    "Seated_Hamstring_and_Calf_Stretch",
    "Seated_Overhead_Stretch",
    "Shoulder_Stretch",
    "Side-Lying_Floor_Stretch",
    "Side_Bridge",
    "Side_Leg_Raises",
    "Side_Lying_Groin_Stretch",
    "Side_Neck_Stretch",
    "Side_Wrist_Pull",
    "Spinal_Stretch",
    "Standing_Elevated_Quad_Stretch",
    "Standing_Gastrocnemius_Calf_Stretch",
    "Standing_Hamstring_and_Calf_Stretch",
    "Standing_Hip_Circles",
    "Standing_Hip_Flexors",
    "Standing_Lateral_Stretch",
    "Standing_Soleus_And_Achilles_Stretch",
    "Tricep_Side_Stretch",
    "Triceps_Stretch",
    "Worlds_Greatest_Stretch",
    "standing-quad-stretch",
}


def own(ref: str, name: str, name_it: str, primary: list[str], secondary: list[str], **more: str) -> dict:
    """A common exercise that free-exercise-db does not have, in its format. `ref` is the id of its animation."""
    return {
        "id": ref,
        "name": name,
        "name_it": name_it,
        "category": "strength",
        "mechanic": "compound",
        "primaryMuscles": primary,
        "secondaryMuscles": secondary,
        **more,
    }


OWN = [
    own(
        "kettlebell-swing",
        "Kettlebell Swing",
        "Swing con kettlebell",
        ["hamstrings", "glutes"],
        ["quadriceps", "lower back", "forearms", "shoulders"],
        equipment="kettlebells",
        force="pull",
    ),
    own(
        "kettlebell-deadlift",
        "Kettlebell Deadlift",
        "Stacco con kettlebell",
        ["glutes", "hamstrings"],
        ["quadriceps", "lower back", "forearms", "traps"],
        equipment="kettlebells",
        force="pull",
    ),
    own(
        "kettlebell-goblet-squat",
        "Kettlebell Goblet Squat",
        "Goblet squat con kettlebell",
        ["quadriceps", "glutes"],
        ["adductors", "lower back", "calves", "biceps"],
        equipment="kettlebells",
        force="push",
    ),
    own(
        "kettlebell-press",
        "One-Arm Kettlebell Press",
        "Lento avanti a un braccio con kettlebell",
        ["shoulders"],
        ["triceps", "traps", "abdominals"],
        equipment="kettlebells",
        force="push",
    ),
    own(
        "seated-band-row",
        "Seated Band Row",
        "Rematore seduto con elastico",
        ["middle back", "lats"],
        ["biceps", "shoulders", "forearms"],
        equipment="bands",
        force="pull",
    ),
    own(
        "single-leg-romanian-deadlift",
        "Single-Leg Dumbbell Romanian Deadlift",
        "Stacco rumeno a una gamba",
        ["hamstrings", "glutes"],
        ["lower back", "forearms", "abductors"],
        equipment="dumbbell",
        force="pull",
    ),
    own(
        "band-chest-press",
        "Band Chest Press",
        "Chest press con elastico",
        ["chest"],
        ["shoulders", "triceps"],
        equipment="bands",
        force="push",
    ),
    own(
        "band-biceps-curl",
        "Band Biceps Curl",
        "Curl con elastico",
        ["biceps"],
        ["forearms"],
        equipment="bands",
        force="pull",
        mechanic="isolation",
    ),
    own(
        "band-lat-pulldown",
        "Kneeling Band Lat Pulldown",
        "Lat pulldown in ginocchio con elastico",
        ["lats"],
        ["biceps", "middle back", "shoulders", "forearms"],
        equipment="bands",
        force="pull",
    ),
    own(
        "lateral-band-walk",
        "Lateral Band Walk",
        "Camminata laterale con elastico",
        ["abductors"],
        ["glutes", "quadriceps"],
        equipment="bands",
        force="push",
        mechanic="isolation",
    ),
    own(
        "knee-push-up",
        "Knee Push-Up",
        "Piegamenti sulle ginocchia",
        ["chest"],
        ["shoulders", "triceps", "abdominals"],
        equipment="body only",
        force="push",
    ),
    own(
        "pike-push-up",
        "Pike Push-Up",
        "Piegamenti a V rovesciata (pike push-up)",
        ["shoulders"],
        ["triceps", "chest", "traps"],
        equipment="body only",
        force="push",
    ),
    own(
        "lying-leg-raise",
        "Lying Leg Raise",
        "Leg raise da sdraiato",
        ["abdominals"],
        ["quadriceps"],
        equipment="body only",
        force="pull",
        mechanic="isolation",
    ),
    own(
        "wall-sit",
        "Wall Sit",
        "Sedia al muro (wall sit)",
        ["quadriceps"],
        ["glutes", "adductors"],
        equipment="body only",
        force="static",
    ),
    own(
        "bodyweight-reverse-lunge",
        "Bodyweight Reverse Lunge",
        "Affondo inverso a corpo libero",
        ["quadriceps", "glutes"],
        ["hamstrings", "adductors", "calves"],
        equipment="body only",
        force="push",
    ),
    own(
        "bodyweight-calf-raise",
        "Bodyweight Calf Raise",
        "Calf raise in piedi a corpo libero",
        ["calves"],
        [],
        equipment="body only",
        force="push",
        mechanic="isolation",
    ),
    own(
        "machine-lateral-raise",
        "Machine Lateral Raise",
        "Alzate laterali alla macchina",
        ["shoulders"],
        ["traps"],
        equipment="machine",
        force="push",
        mechanic="isolation",
    ),
    own(
        "lateral-lunge",
        "Lateral Lunge",
        "Affondo laterale",
        ["quadriceps", "glutes"],
        ["adductors", "hamstrings"],
        equipment="body only",
        force="push",
    ),
    own(
        "curtsy-lunge",
        "Curtsy Lunge",
        "Affondo incrociato",
        ["glutes", "quadriceps"],
        ["hamstrings", "abductors", "adductors"],
        equipment="body only",
        force="push",
    ),
    own(
        "clamshell",
        "Clamshell",
        "Clamshell con elastico",
        ["glutes"],
        ["abductors"],
        equipment="bands",
        force="push",
        mechanic="isolation",
    ),
    own(
        "standing-quad-stretch",
        "Standing Quad Stretch",
        "Allungamento del quadricipite in piedi",
        ["quadriceps"],
        [],
        equipment="body only",
        force="static",
        mechanic="isolation",
        category="stretching",
    ),
    own(
        "butterfly-stretch",
        "Butterfly Stretch",
        "Allungamento a farfalla",
        ["adductors"],
        [],
        equipment="body only",
        force="static",
        mechanic="isolation",
        category="stretching",
    ),
    own(
        "doorway-chest-stretch",
        "Doorway Chest Stretch",
        "Allungamento dei pettorali allo stipite della porta",
        ["chest"],
        ["shoulders"],
        equipment="body only",
        force="static",
        mechanic="isolation",
        category="stretching",
    ),
]


def exercise_id(source_ref: str) -> str:
    if any(e["id"] == source_ref for e in OWN):
        return str(uuid.uuid5(uuid.NAMESPACE_URL, "lifttracker:exercise:own:" + source_ref))
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "lifttracker:exercise:free-exercise-db:" + source_ref))


def convert(e: dict) -> dict:
    equipment = e.get("equipment")
    kinds = [*EQUIPMENT["dumbbell"], "kettlebell"] if e["id"] in ALSO_DUMBBELL else EQUIPMENT.get(equipment, ["other"])
    kinds = KINDS.get(e["id"], kinds)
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
        "name_it": e.get("name_it") or NAMES_IT.get(e["id"]),
        "equipment_kinds": kinds,
        "primary_muscles": e.get("primaryMuscles", []),
        "secondary_muscles": e.get("secondaryMuscles", []),
        "category": category,
        "mechanic": e.get("mechanic"),
        "force": e.get("force"),
        "tracking_type": tracking,
        "unilateral": e["id"] in EACH_SIDE,
        "default_load_mode": "per_hand" if equipment == "dumbbell" or e["id"] in TWO_DUMBBELLS else "total",
        "vbt_capable": equipment in ("barbell", "e-z curl bar", "dumbbell", "kettlebells"),
        "instructions_en": "\n".join(INSTRUCTIONS_EN.get(e["id"], e.get("instructions", []))) or None,
        "instructions_it": "\n".join(INSTRUCTIONS_IT.get(e["id"], [])) or None,
        "media_ref": None,
        "archived": False,
    }


def main() -> None:
    source = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    exercises = sorted((convert(e) for e in source + OWN), key=lambda x: x["name_en"].lower())
    OUT.write_text(
        json.dumps({"source": "yuhonas/free-exercise-db", "exercises": exercises}, ensure_ascii=False, indent=0),
        encoding="utf-8",
    )
    print(f"{len(exercises)} exercises -> {OUT}")


if __name__ == "__main__":
    main()
