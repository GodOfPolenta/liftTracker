// SPDX-License-Identifier: AGPL-3.0-or-later
// Editing routine content (docs/data-model.md, "Routine content"). Pure functions.

import { fieldsOf } from "./tracking";
import type { Exercise, RoutineContent, RoutineExercise, RoutineSet } from "./types";

export function nextKey(content: RoutineContent): string {
  const used = new Set(content.exercises.map((e) => e.key));
  let n = content.exercises.length + 1;
  while (used.has(`e${n}`)) n++;
  return `e${n}`;
}

export function addRoutineExercise(content: RoutineContent, exercise: Exercise, restS: number): RoutineContent {
  const weighted = exercise.tracking_type.startsWith("weight");
  const fields = fieldsOf(exercise);
  const goal = fields.reps ? { reps_min: 8, reps_max: 10 } : fields.duration === "s" ? { duration_s: 30 } : {};
  const set: RoutineSet = { set_type: "normal", ...goal, load_kg: null, load_mode: weighted ? exercise.default_load_mode : null };
  const item: RoutineExercise = { key: nextKey(content), exercise_id: exercise.id, rest_s: restS, notes: "", sets: [set, { ...set }, { ...set }] };
  return { ...content, exercises: [...content.exercises, item] };
}

export function changeRoutineExercise(content: RoutineContent, key: string, f: (e: RoutineExercise) => RoutineExercise | null): RoutineContent {
  return { ...content, exercises: content.exercises.flatMap((e) => (e.key === key ? (f(e) ?? []) : e)) };
}

export function moveRoutineExercise(content: RoutineContent, key: string, by: 1 | -1): RoutineContent {
  const from = content.exercises.findIndex((e) => e.key === key);
  const to = from + by;
  if (from < 0 || to < 0 || to >= content.exercises.length) return content;
  const list = [...content.exercises];
  [list[from], list[to]] = [list[to]!, list[from]!];
  return { ...content, exercises: list };
}

/** A set's load needs a mode, and a set without load has none: what the backend validation expects. */
export function normalizeContent(content: RoutineContent, modeOf: (exerciseId: string) => RoutineSet["load_mode"]): RoutineContent {
  return {
    ...content,
    exercises: content.exercises.map((e) => ({
      ...e,
      sets: e.sets.map((s) => {
        const load = s.load_kg ?? null;
        const min = s.reps_min ?? s.reps_max ?? null;
        const max = s.reps_max ?? s.reps_min ?? null;
        return {
          ...s,
          load_kg: load,
          load_mode: load === null ? null : (s.load_mode ?? modeOf(e.exercise_id) ?? "total"),
          reps_min: min !== null && max !== null ? Math.min(min, max) : min,
          reps_max: min !== null && max !== null ? Math.max(min, max) : max,
        };
      }),
    })),
  };
}

/** Planned reps as text: "8–10", or "8" when both ends are the same. */
export function repsText(set: Pick<RoutineSet, "reps_min" | "reps_max"> | null | undefined): string {
  return [set?.reps_min, set?.reps_max].filter((v, i, all) => v != null && all.indexOf(v) === i).join("–");
}
