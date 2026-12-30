// SPDX-License-Identifier: AGPL-3.0-or-later
// How long a workout should take (docs/stats.md, "How long a workout takes"). Pure functions.

import { trainedS } from "./pause";
import type { Routine, Workout, WorkoutSet } from "./types";
import { fieldsOf, isHeld } from "./tracking";
import { lastPerformance, restAfter, setsInOrder, sidedTime, type StartOptions, startWorkout, totalReps } from "./workout";

const REP_S = 4;
/** Getting into position, putting the weight back and ticking the set. */
const SET_S = 30;
/** Setting an exercise up: moving, loading, adjusting. */
const EXERCISE_S = 120;
/** For a distance without a time: a walking pace. */
const WALK_MPS = 1.5;
const USUAL_REPS = 10;
const USUAL_HOLD_S = 30;

/** How many of the last times count, and how much of one time the theory weighs against them. */
const TIMES = 4;
const THEORY_WEIGHT = 1;
/** A workout left open or cut short says nothing beyond these. */
const PACE = [0.5, 2] as const;

function workS(s: WorkoutSet): number {
  if (s.duration_s) return sidedTime(s) ? (s.duration_right_s || s.duration_s) + (s.duration_left_s || s.duration_s) : s.duration_s;
  if (s.distance_m) return s.distance_m / WALK_MPS;
  return (totalReps(s) ?? USUAL_REPS) * REP_S;
}

/** The time its sets, the rests planned between them and the setting up should take, in seconds. */
export function theoryS(w: Workout): number {
  const sets = setsInOrder(w);
  const exercises = w.exercises.filter((e) => e.sets.length > 0).length;
  return sets.reduce((sum, { exercise, set }, i) => {
    const rest = i < sets.length - 1 ? restAfter(w, exercise, set) : 0;
    return sum + workS(set) + SET_S + rest;
  }, exercises * EXERCISE_S);
}

/** How much longer than the theory a finished workout took; null when its rests are not known, as in imported ones. */
function paceOf(w: Workout): number | null {
  const sets = w.exercises.flatMap((e) => e.sets);
  if (sets.length === 0 || sets.some((s) => s.rest_planned_s == null)) return null;
  return Math.min(PACE[1], Math.max(PACE[0], trainedS(w) / theoryS(w)));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
}

/**
 * Seconds a routine should take: the theory, corrected by how the last times went. `done` are the finished
 * workouts, latest first. The correction is a ratio, so it holds when the routine gets longer or shorter.
 */
export function expectedS(routine: Routine, done: Workout[], options: Pick<StartOptions, "exercises" | "defaultRestS">): number | null {
  const planned = startWorkout({ ...options, routine, history: done, timeZone: "UTC", name: "" });
  if (planned.exercises.length === 0) return null;
  // Cardio planned without a time lasts as it did the last time; never done, nobody can tell.
  for (const e of planned.exercises) {
    const exercise = options.exercises.get(e.exercise.id);
    if (fieldsOf(exercise).reps) continue;
    const last = lastPerformance(done, e.exercise.id);
    for (const [i, s] of e.sets.entries()) {
      if (s.duration_s || s.distance_m) continue;
      const before = last[i] ?? last.at(-1);
      s.duration_s = before?.duration_s ?? (isHeld(exercise) ? USUAL_HOLD_S : null);
      s.distance_m = before?.distance_m ?? null;
      if (!s.duration_s && !s.distance_m) return null;
    }
  }
  const paces = done
    .filter((w) => w.routine_id === routine.id)
    .map(paceOf)
    .filter((p) => p !== null)
    .slice(0, TIMES);
  const n = paces.length;
  const pace = n === 0 ? 1 : (n * median(paces) + THEORY_WEIGHT) / (n + THEORY_WEIGHT);
  return theoryS(planned) * pace;
}

/** To the nearest five minutes: closer than that it would only look exact. */
export function roundedS(seconds: number): number {
  return Math.max(1, Math.round(seconds / 300)) * 300;
}
