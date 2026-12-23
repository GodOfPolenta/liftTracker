// SPDX-License-Identifier: AGPL-3.0-or-later
// Work per muscle (docs/stats.md, "Periods") and how the catalog's muscle names map onto the body figure.

import { isCardio } from "./cardio";
import type { Exercise, Workout } from "./types";

/** The muscles an exercise can name, as the catalog spells them. */
export const MUSCLES = ["abdominals", "abductors", "adductors", "biceps", "calves", "chest", "forearms", "glutes", "hamstrings", "lats", "lower back", "middle back", "neck", "quadriceps", "shoulders", "traps", "triceps"] as const;

/** Catalog muscle name to the muscles of the figure in `src/assets/body-*.svg` that show it. */
export const FIGURE: Record<string, string[]> = {
  abdominals: ["rectus-abdominis", "obliques"],
  abductors: ["gluteus-medius", "tensor-fasciae"],
  adductors: ["adductors"],
  biceps: ["biceps", "brachialis"],
  calves: ["gastrocnemius", "soleus"],
  chest: ["pectoralis"],
  forearms: ["forearm-flexors", "forearm-extensors", "brachioradialis"],
  glutes: ["gluteus-maximus"],
  hamstrings: ["biceps-femoris", "semitendinosus"],
  lats: ["latissimus", "teres-major"],
  "lower back": ["erector-spinae"],
  "middle back": ["trapezius", "infraspinatus"],
  neck: ["neck"],
  quadriceps: ["rectus-femoris", "vastus-lateralis", "vastus-medialis"],
  shoulders: ["deltoid-ant", "deltoid-lat", "deltoid-post"],
  traps: ["trapezius"],
  triceps: ["triceps"],
};

/** Counted sets per catalog muscle: 1 for each primary muscle of the exercise, 0.5 for each secondary one; none for cardio. */
export function muscleSets(workouts: Workout[], exercises: Map<string, Exercise>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const w of workouts) {
    for (const item of w.exercises) {
      const known = exercises.get(item.exercise.id);
      const done = item.sets.filter((s) => s.completed && s.set_type !== "warmup").length;
      if (!known || done === 0 || isCardio(item, exercises)) continue;
      for (const m of known.primary_muscles) out[m] = (out[m] ?? 0) + done;
      for (const m of known.secondary_muscles) out[m] = (out[m] ?? 0) + done / 2;
    }
  }
  return out;
}

/** How strongly to colour each muscle of the figure, from 0 to 1; `full` sets or more give 1. */
export function figureLevels(sets: Record<string, number>, full: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [muscle, count] of Object.entries(sets)) {
    const level = Math.min(1, count / full);
    for (const part of FIGURE[muscle] ?? []) out[part] = Math.max(out[part] ?? 0, level);
  }
  return out;
}
