// SPDX-License-Identifier: AGPL-3.0-or-later
// What is cardio and what is weights, by the rules of docs/stats.md ("Cardio and weights"). Pure functions.

import { round } from "./round";
import type { Exercise, Workout, WorkoutExercise } from "./types";

type Exercises = Map<string, Exercise>;

export interface CardioPart {
  /** The exercises of the workout that are cardio, those done. */
  exercises: WorkoutExercise[];
  /** Nothing else was done in the workout. */
  only: boolean;
  durationS: number;
  distanceM: number;
}

export function isCardioExercise(exercise: Exercise | undefined): boolean {
  return exercise?.category === "cardio" || exercise?.tracking_type === "distance";
}

/** By its catalog entry, or because a cardio machine recorded it. */
export function isCardio(item: WorkoutExercise, exercises: Exercises): boolean {
  return isCardioExercise(exercises.get(item.exercise.id)) || item.sets.some((s) => s.cardio_session_id);
}

export function cardioPart(w: Workout, exercises: Exercises): CardioPart | null {
  const done = w.exercises.filter((e) => e.sets.some((s) => s.completed));
  const cardio = done.filter((e) => isCardio(e, exercises));
  if (cardio.length === 0) return null;
  const sets = cardio.flatMap((e) => e.sets.filter((s) => s.completed));
  const only = cardio.length === done.length;
  const seconds = sets.reduce((sum, s) => sum + (s.duration_s ?? 0), 0);
  const whole = only && w.ended_at ? Math.max(0, (Date.parse(w.ended_at) - Date.parse(w.started_at)) / 1000) : 0;
  return { exercises: cardio, only, durationS: round(seconds || whole), distanceM: round(sets.reduce((sum, s) => sum + (s.distance_m ?? 0), 0)) };
}

/** The workout without its cardio, to count sets. */
export function weightsOf(w: Workout, exercises: Exercises): Workout {
  return { ...w, exercises: w.exercises.filter((e) => !isCardio(e, exercises)) };
}

/** Recorded sessions no workout already holds: neither linked to a set, nor at the time of a workout of cardio only. */
export function separateSessions<T extends { id: string; started_at: string; ended_at?: string | null }>(sessions: T[], workouts: Workout[], exercises: Exercises): T[] {
  const linked = new Set(workouts.flatMap((w) => w.exercises.flatMap((e) => e.sets.map((s) => s.cardio_session_id))));
  const spans = workouts.filter((w) => w.ended_at && cardioPart(w, exercises)?.only).map((w) => [Date.parse(w.started_at), Date.parse(w.ended_at!)] as const);
  return sessions.filter((c) => {
    if (linked.has(c.id)) return false;
    if (!c.ended_at) return true;
    const [start, end] = [Date.parse(c.started_at), Date.parse(c.ended_at)];
    return !spans.some(([from, to]) => start < to && from < end);
  });
}
