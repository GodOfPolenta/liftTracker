// SPDX-License-Identifier: AGPL-3.0-or-later
// How a workout went, answered after it (docs/data-model.md, "workout"). Every answer is optional.

import { nowIso } from "./ids";
import type { Workout, WorkoutExercise, WorkoutFeedback, WorkoutSet } from "./types";

/** Reps in reserve offered as buttons; the last one means "this many or more". */
export const RIR = [0, 1, 2, 3, 4] as const;
/** After "Any pain?" has been answered with yes; no is stored as 0. */
export const PAIN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export const ENERGY = [1, 2, 3, 4, 5] as const;

const ASK_FOR_MS = 48 * 3_600_000;

/** The set the question is about: the last completed one that is not a warm-up. */
export function lastWorkingSet(e: WorkoutExercise): WorkoutSet | undefined {
  return e.sets.filter((s) => s.completed && s.set_type !== "warmup").at(-1);
}

export function withRir(w: Workout, exerciseId: string, rir: number | null, now = Date.now()): Workout {
  const exercises = w.exercises.map((e) => {
    const last = e.id === exerciseId ? lastWorkingSet(e) : undefined;
    return last ? { ...e, sets: e.sets.map((s) => (s === last ? { ...s, rir } : s)) } : e;
  });
  return { ...w, exercises, updated_at: nowIso(now) };
}

/** Merges answers; an answer taken back leaves no trace, and no answers at all leave no feedback. */
export function withFeedback(w: Workout, patch: WorkoutFeedback, now = Date.now()): Workout {
  const merged = Object.entries({ ...w.feedback, ...patch }).filter(([, v]) => v !== null && v !== undefined && v !== "");
  return { ...w, feedback: merged.length > 0 ? (Object.fromEntries(merged) as WorkoutFeedback) : null, updated_at: nowIso(now) };
}

export function answered(w: Workout): boolean {
  return Boolean(w.feedback) || w.exercises.some((e) => lastWorkingSet(e)?.rir != null);
}

/** Asked by itself only just after the workout, while the answer is still known. */
export function shouldAsk(w: Workout, now = Date.now()): boolean {
  return w.ended_at !== null && !answered(w) && now - Date.parse(w.ended_at) < ASK_FOR_MS;
}
