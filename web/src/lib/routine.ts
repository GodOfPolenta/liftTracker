// SPDX-License-Identifier: AGPL-3.0-or-later
// Editing routine content (docs/data-model.md, "Routine content"). Pure functions.

import { keep, link, move, settleRests, unlink } from "./groups";
import { fieldsOf } from "./tracking";
import type { MessageKey } from "./messages";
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

export function changeRoutineExercise(content: RoutineContent, key: string, f: (e: RoutineExercise) => RoutineExercise): RoutineContent {
  return { ...content, exercises: content.exercises.map((e) => (e.key === key ? f(e) : e)) };
}

type PlannedNumber = "load_kg" | "reps_min" | "reps_max" | "duration_s";

/** The sets after this one, of the same kind, that hold the same number: a correction goes down to them too. `among` as in followersOf. */
export function routineFollowers(sets: RoutineSet[], index: number, key: PlannedNumber, among?: number[]): number[] {
  const edited = sets[index];
  return sets.flatMap((s, i) =>
    edited && i > index && s.set_type === edited.set_type && (s[key] ?? null) === (edited[key] ?? null) && (!among || among.includes(i)) ? [i] : [],
  );
}

const settled = (before: RoutineExercise[], after: RoutineExercise[]) =>
  settleRests(before, after, { id: (e) => e.key, rest: (e) => e.rest_s ?? null, none: 0, set: (e, rest_s) => ({ ...e, rest_s }) });

export function removeRoutineExercise(content: RoutineContent, key: string): RoutineContent {
  return { ...content, exercises: settled(content.exercises, keep(content.exercises, (e) => e.key !== key)) };
}

/** Moves an exercise, puts it in a superset with the next one or takes it out. */
export function arrangeRoutine(content: RoutineContent, key: string, how: "up" | "down" | "link" | "unlink"): RoutineContent {
  const item = content.exercises.find((e) => e.key === key);
  if (!item) return content;
  const list = content.exercises;
  const next = how === "link" ? link(list, item) : how === "unlink" ? unlink(list, item) : move(list, item, how === "up" ? -1 : 1);
  return next === list ? content : { ...content, exercises: settled(list, next) };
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

/** Reps with their unit, "8 reps", "6–8 reps", "1 rep"; nothing for an empty text. */
export function repsUnit(reps: string | number, say: (key: MessageKey) => string): string {
  return reps === "" ? "" : `${reps} ${say(/^[+−]?1$/.test(`${reps}`) ? "set.rep" : "set.reps")}`;
}
