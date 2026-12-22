// SPDX-License-Identifier: AGPL-3.0-or-later
// Which drawing shows an exercise. The drawings are files in public/exercise-art (their own
// licence is beside them); to use another set, replace the files and this table.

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

/** Address of the drawing for an exercise, or null when the set has none for it. */
export function artFor(exercise: { source_ref?: string | null; name?: string; name_en?: string; name_it?: string | null }): string | null {
  let slug = exercise.source_ref ? BY_REF[exercise.source_ref] : undefined;
  for (const name of [exercise.name_en, exercise.name, exercise.name_it]) {
    if (!slug && name) slug = BY_NAME[plain(name)];
  }
  return slug ? `/exercise-art/${slug}.svg` : null;
}

export const ART_FILES: string[] = [...new Set([...Object.values(BY_REF), ...Object.values(BY_NAME)])].sort();
