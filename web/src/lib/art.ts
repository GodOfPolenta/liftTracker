// SPDX-License-Identifier: AGPL-3.0-or-later
// Which picture shows an exercise: an icon taken from its animation (public/exercise-icons, and
// in it drawn/ for the drawn style and woman/ for the female figure) or, where there is none, a line drawing (public/exercise-art,
// their own licence is beside them). To use another set, replace the files
// and its table.
import type { FigureModel, Profile } from "./types";

/** Drawing (file name without .svg) by catalog `source_ref`. */
const BY_REF: Record<string, string> = {
  Hyperextensions_Back_Extensions: "back-extension",
  Barbell_Squat: "back-squat",
  Barbell_Curl: "barbell-curl",
  "EZ-Bar_Curl": "barbell-curl",
  "Barbell_Bench_Press_-_Medium_Grip": "bench-press",
  "Bench_Press_-_Powerlifting": "bench-press",
  Cable_Crunch: "cable-crunch",
  "Dips_-_Triceps_Version": "dip",
  "Dips_-_Chest_Version": "dip",
  Hammer_Curls: "hammer-curl",
  Hanging_Leg_Raise: "hanging-leg-raise",
  Barbell_Hip_Thrust: "hip-thrust",
  "Wide-Grip_Lat_Pulldown": "lat-pulldown",
  Side_Lateral_Raise: "lateral-raise",
  Leg_Extensions: "leg-extension",
  Lying_Leg_Curls: "lying-leg-curl",
  Cable_Rope_Overhead_Triceps_Extension: "overhead-cable-extension",
  Standing_Military_Press: "overhead-press",
  Barbell_Shoulder_Press: "overhead-press",
  Pullups: "pull-up",
  "Chin-Up": "pull-up",
  Reverse_Flyes: "reverse-fly",
  Lying_Rear_Delt_Raise: "reverse-fly",
  Dumbbell_Rear_Lunge: "reverse-lunge",
  Romanian_Deadlift: "romanian-deadlift",
  "Stiff-Legged_Dumbbell_Deadlift": "romanian-deadlift",
  Seated_Cable_Rows: "seated-cable-row",
  Side_Bridge: "side-plank",
  Standing_Dumbbell_Calf_Raise: "standing-calf-raise",
  Standing_Calf_Raises: "standing-calf-raise",
  "T-Bar_Row_with_Handle": "t-bar-row",
  Walking_Treadmill: "treadmill-incline-walk",
};

/** For the user's own exercises: drawing by name, lower case, letters and digits only. */
const BY_NAME: Record<string, string> = {
  "bird dog": "bird-dog",
  "one arm cable lateral raise": "cable-lateral-raise",
  "alzate laterali a braccio singolo cavo": "cable-lateral-raise",
  "cable lateral raise": "cable-lateral-raise",
  "side plank": "side-plank",
  "plank laterale": "side-plank",
};

function plain(text: string): string {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Icon (file name without .webp in public/exercise-icons) by catalog `source_ref`. */
const ICON_BY_REF: Record<string, string> = {
  Barbell_Squat: "back-squat",
  "Barbell_Bench_Press_-_Medium_Grip": "bench-press",
  "Bench_Press_-_Powerlifting": "bench-press",
  Standing_Military_Press: "overhead-press",
  Romanian_Deadlift: "romanian-deadlift",
  Barbell_Hip_Thrust: "hip-thrust",
  "EZ-Bar_Curl": "ez-bar-curl",
  Hammer_Curls: "hammer-curl",
  Side_Lateral_Raise: "lateral-raise",
  Lying_Rear_Delt_Raise: "chest-supported-reverse-fly",
  Reverse_Flyes: "chest-supported-reverse-fly",
  Dumbbell_Rear_Lunge: "dumbbell-reverse-lunge",
  Standing_Dumbbell_Calf_Raise: "dumbbell-calf-raise",
  Leverage_Chest_Press: "jammer-chest-press",
  Leverage_Shoulder_Press: "jammer-shoulder-press",
  Leverage_Iso_Row: "jammer-row",
  Leg_Press: "jammer-leg-press",
  "Wide-Grip_Lat_Pulldown": "lat-pulldown",
  Seated_Cable_Rows: "seated-cable-row",
  Cable_Rope_Overhead_Triceps_Extension: "overhead-cable-triceps",
  Cable_Crunch: "cable-crunch",
  Pullups: "pull-up",
  "V-Bar_Pullup": "pull-up",
  Hanging_Leg_Raise: "hanging-leg-raise",
  "T-Bar_Row_with_Handle": "landmine-row",
  "Dips_-_Triceps_Version": "triceps-dip",
  Landmine_180s: "landmine-180",
  Lying_Leg_Curls: "lying-leg-curl",
  Leg_Extensions: "leg-extension",
  Hyperextensions_Back_Extensions: "weighted-back-extension",
  Side_Bridge: "side-plank",
  Walking_Treadmill: "incline-treadmill-walk",
  Split_Squat_with_Dumbbells: "split-squat",
  Dead_Bug: "dead-bug",
  Seated_Dumbbell_Press: "seated-dumbbell-press",
  Dumbbell_Shoulder_Press: "seated-dumbbell-press",
  Dumbbell_Incline_Row: "chest-supported-row",
  Preacher_Curl: "preacher-curl",
  "Triceps_Pushdown_-_Rope_Attachment": "rope-pushdown",
  "Close-Grip_Front_Lat_Pulldown": "close-grip-pulldown",
  Plank: "front-plank",
  Barbell_Deadlift: "deadlift",
  Bent_Over_Barbell_Row: "barbell-row",
  "One-Arm_Dumbbell_Row": "one-arm-dumbbell-row",
  Pushups: "push-up",
  Incline_Dumbbell_Press: "incline-dumbbell-press",
  Goblet_Squat: "goblet-squat",
  Barbell_Curl: "barbell-curl",
  Dumbbell_Bicep_Curl: "dumbbell-curl",
  Dumbbell_Bench_Press: "dumbbell-bench-press",
  Dumbbell_Shrug: "dumbbell-shrug",
  "Barbell_Incline_Bench_Press_-_Medium_Grip": "incline-barbell-press",
  "Close-Grip_Barbell_Bench_Press": "close-grip-bench-press",
  Cable_Crossover: "cable-fly",
  Face_Pull: "face-pull",
  Front_Barbell_Squat: "front-squat",
  "EZ-Bar_Skullcrusher": "skull-crusher",
  "Chin-Up": "chin-up",
  "Straight-Arm_Pulldown": "straight-arm-pulldown",
  Single_Leg_Glute_Bridge: "single-leg-glute-bridge",
  Suspended_Row: "ring-row",
  "Suspended_Push-Up": "ring-push-up",
  Ring_Dips: "ring-dip",
  Triceps_Pushdown: "triceps-pushdown",
  "Dumbbell_One-Arm_Triceps_Extension": "one-arm-triceps-extension",
  Dumbbell_Lunges: "dumbbell-lunge",
  Dumbbell_Squat: "dumbbell-squat",
  "Stiff-Legged_Dumbbell_Deadlift": "dumbbell-romanian-deadlift",
  Superman: "superman",
  "Push-Ups_-_Close_Triceps_Position": "diamond-push-up",
  Rowing_Stationary: "rowing-machine",
  Knee_Hip_Raise_On_Parallel_Bars: "parallel-bar-knee-raise",
  "Band_Assisted_Pull-Up": "assisted-pull-up",
  Leverage_Incline_Chest_Press: "jammer-incline-press",
  Standing_Dumbbell_Triceps_Extension: "overhead-dumbbell-extension",
  Dumbbell_Floor_Press: "dumbbell-floor-press",
  Butt_Lift_Bridge: "glute-bridge",
  Machine_Bench_Press: "machine-chest-press",
  Machine_Shoulder_Military_Press: "machine-shoulder-press",
  Seated_Leg_Curl: "seated-leg-curl",
  Thigh_Abductor: "hip-abduction-machine",
  Thigh_Adductor: "hip-adduction-machine",
  Butterfly: "pec-deck-fly",
  Reverse_Machine_Flyes: "reverse-pec-deck",
  Hack_Squat: "hack-squat",
  Standing_Calf_Raises: "standing-calf-machine",
  Seated_Calf_Raise: "seated-calf-raise",
  Running_Treadmill: "treadmill-run",
  Jogging_Treadmill: "treadmill-run",
  Bicycling_Stationary: "stationary-bike",
  Elliptical_Trainer: "elliptical-trainer",
  Step_Mill: "stair-climber",
};

/** The machine of a gym for the exercises that `ICON_BY_REF` shows on home equipment (profile `animation_gear`). */
const GYM_BY_REF: Record<string, string> = {
  Leg_Press: "leg-press-45",
  Leverage_Chest_Press: "machine-chest-press",
  Leverage_Shoulder_Press: "machine-shoulder-press",
  Seated_Cable_Rows: "cable-row-bench",
  Leverage_Iso_Row: "machine-row",
  Leg_Extensions: "machine-leg-extension",
  Lying_Leg_Curls: "machine-lying-leg-curl",
  Walking_Treadmill: "treadmill-walk",
};

/** Like `BY_NAME`, for the icons. */
const ICON_BY_NAME: Record<string, string> = {
  "21s biceps curl": "curl-21",
  "curl 21": "curl-21",
  "curl bicipiti 21": "curl-21",
  "alzate laterali a braccio singolo cavo": "cable-lateral-raise",
  "one arm cable lateral raise": "cable-lateral-raise",
  "crunch ai cavi": "cable-crunch",
  "converging chest press machine": "jammer-chest-press",
  "chest press convergente macchina": "jammer-chest-press",
  "plank laterale": "side-plank",
  "side plank": "side-plank",
  "bird dog": "bird-dog",
  "tapis roulant": "incline-treadmill-walk",
  "split squat": "split-squat",
  "bar pull up": "pull-up-bar",
  "pull up bar": "pull-up-bar",
  "trazioni alla sbarra": "pull-up-bar",
  "rematore con petto appoggiato": "chest-supported-row",
  "curl panca scott": "preacher-curl",
  "panca scott": "preacher-curl",
  "front plank": "front-plank",
  "plank frontale": "front-plank",
  "stacco da terra": "deadlift",
  "stacchi da terra": "deadlift",
  "rematore con bilanciere": "barbell-row",
  "rematore con manubrio": "one-arm-dumbbell-row",
  "push up": "push-up",
  "piegamenti": "push-up",
  "flessioni": "push-up",
  "panca inclinata con manubri": "incline-dumbbell-press",
  "curl con bilanciere": "barbell-curl",
  "curl con manubri": "dumbbell-curl",
  "panca piana con manubri": "dumbbell-bench-press",
  "scrollate con manubri": "dumbbell-shrug",
  "panca inclinata con bilanciere": "incline-barbell-press",
  "panca presa stretta": "close-grip-bench-press",
  "croci ai cavi": "cable-fly",
  "bulgarian split squat": "bulgarian-split-squat",
  "squat bulgaro": "bulgarian-split-squat",
  "french press": "skull-crusher",
  "trazioni supine": "chin-up",
  "ring row": "ring-row",
  "rematore agli anelli": "ring-row",
  "ring push up": "ring-push-up",
  "piegamenti agli anelli": "ring-push-up",
  "ring dip": "ring-dip",
  "dip agli anelli": "ring-dip",
  "triceps pushdown": "triceps-pushdown",
  "affondi con manubri": "dumbbell-lunge",
  "squat con manubri": "dumbbell-squat",
  "stacco rumeno con manubri": "dumbbell-romanian-deadlift",
  "curl con bilanciere ez": "ez-bar-curl",
  "diamond push up": "diamond-push-up",
  "piegamenti a diamante": "diamond-push-up",
  "plank to push up": "plank-to-push-up",
  "piegamenti plank": "plank-to-push-up",
  vogatore: "rowing-machine",
  "ring pull up": "ring-pull-up",
  "trazioni agli anelli": "ring-pull-up",
  "dip assistiti": "assisted-dip",
  "assisted dip": "assisted-dip",
  "dip con elastico": "assisted-dip",
  "trazioni con elastico": "assisted-pull-up",
  "distensioni con manubri a terra": "dumbbell-floor-press",
  "ponte glutei": "glute-bridge",
  "leg press 45": "leg-press-45",
  "leg press a 45 gradi": "leg-press-45",
  "45 degree leg press": "leg-press-45",
  "chest press alla macchina": "machine-chest-press",
  "machine chest press": "machine-chest-press",
  "shoulder press alla macchina": "machine-shoulder-press",
  "machine shoulder press": "machine-shoulder-press",
  "pulley basso": "cable-row-bench",
  "rematore alla macchina": "machine-row",
  "machine row": "machine-row",
  "leg extension alla macchina": "machine-leg-extension",
  "leg curl da seduto": "seated-leg-curl",
  "leg curl seduto": "seated-leg-curl",
  "seated leg curl": "seated-leg-curl",
  "leg curl sdraiato alla macchina": "machine-lying-leg-curl",
  abductor: "hip-abduction-machine",
  "abductor machine": "hip-abduction-machine",
  "hip abduction machine": "hip-abduction-machine",
  adductor: "hip-adduction-machine",
  "adductor machine": "hip-adduction-machine",
  "hip adduction machine": "hip-adduction-machine",
  "pec deck": "pec-deck-fly",
  "pectoral machine": "pec-deck-fly",
  "croci alla macchina": "pec-deck-fly",
  "reverse pec deck": "reverse-pec-deck",
  "croci inverse alla pec deck": "reverse-pec-deck",
  "croci inverse alla macchina": "reverse-pec-deck",
  "hack squat": "hack-squat",
  "hack squat alla macchina": "hack-squat",
  "calf in piedi alla macchina": "standing-calf-machine",
  "standing calf machine": "standing-calf-machine",
  "calf da seduto": "seated-calf-raise",
  "calf seduto": "seated-calf-raise",
  "seated calf raise": "seated-calf-raise",
  "corsa sul tapis roulant": "treadmill-run",
  "treadmill run": "treadmill-run",
  "running treadmill": "treadmill-run",
  "camminata in piano": "treadmill-walk",
  "camminata in piano sul tapis roulant": "treadmill-walk",
  "flat treadmill walk": "treadmill-walk",
  cyclette: "stationary-bike",
  "stationary bike": "stationary-bike",
  "exercise bike": "stationary-bike",
  ellittica: "elliptical-trainer",
  elliptical: "elliptical-trainer",
  "elliptical trainer": "elliptical-trainer",
  "scala a gradini": "stair-climber",
  "stair climber": "stair-climber",
};

type Named = { id?: string; source_ref?: string | null; name?: string; name_en?: string; name_it?: string | null };

function find(exercise: Named, byRef: Record<string, string>, byName: Record<string, string>): string | undefined {
  let slug = exercise.source_ref ? byRef[exercise.source_ref] : undefined;
  for (const name of [exercise.name_en, exercise.name, exercise.name_it]) {
    if (!slug && name) slug = byName[plain(name)];
  }
  return slug;
}

/** Address of the drawing for an exercise, or null when the set has none for it. */
export function artFor(exercise: Named): string | null {
  const slug = find(exercise, BY_REF, BY_NAME);
  return slug ? `${import.meta.env.BASE_URL}exercise-art/${slug}.svg` : null;
}

/** Name of the icon and animation of an exercise, for what is written about it (howto.ts). */
export function iconSlug(exercise: Named, gym = false): string | undefined {
  return (gym && exercise.source_ref && GYM_BY_REF[exercise.source_ref]) || find(exercise, ICON_BY_REF, ICON_BY_NAME);
}

/** Who shows the exercises: chosen in the profile, else by its sex. */
export function figureModel(profile: Pick<Profile, "figure_model" | "sex">): FigureModel {
  return profile.figure_model ?? (profile.sex === "female" ? "woman" : "man");
}

/** Address of the icon for an exercise in the style of the figure, or null when there is none for it. */
export function iconFor(exercise: Named, drawn = false, gym = false, woman = false): string | null {
  const slug = iconSlug(exercise, gym);
  return slug ? `${import.meta.env.BASE_URL}exercise-icons/${drawn ? "drawn/" : woman ? "woman/" : ""}${slug}.webp` : null;
}

export const ART_FILES: string[] = [...new Set([...Object.values(BY_REF), ...Object.values(BY_NAME)])].sort();
export const ICON_FILES: string[] = [...new Set([...Object.values(ICON_BY_REF), ...Object.values(GYM_BY_REF), ...Object.values(ICON_BY_NAME)])].sort();
