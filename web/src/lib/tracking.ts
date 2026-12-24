// SPDX-License-Identifier: AGPL-3.0-or-later
// Which values an exercise is logged with, and how a set reads in one line. Pure functions.

import { clock, kg } from "./format";
import type { Exercise, WorkoutSet } from "./types";

export interface Fields {
  weight: boolean;
  reps: boolean;
  /** Unit in which the duration is typed; null when the exercise has none. */
  duration: "min" | "s" | null;
  distance: boolean;
}

/** An exercise the user made is known as a treadmill only by its name. */
export function namesTreadmill(...names: (string | null | undefined)[]): boolean {
  return names.some((name) => /tapis|treadmill/i.test(name ?? ""));
}

export function fieldsOf(exercise: Exercise | undefined): Fields {
  const type = exercise?.tracking_type ?? "weight_reps";
  const cardio = exercise?.category === "cardio" || (exercise?.source === "custom" && namesTreadmill(exercise.name_en, exercise.name_it));
  const timed = type.endsWith("duration") || type.endsWith("distance");
  return {
    weight: type.startsWith("weight"),
    reps: type.includes("reps"),
    duration: timed ? (cardio || type.endsWith("distance") ? "min" : "s") : null,
    distance: type.endsWith("distance") || (timed && cardio),
  };
}

/** Held for some seconds, such as a plank: its sets have a timer. */
export function isHeld(exercise: Exercise | undefined): boolean {
  return fieldsOf(exercise).duration === "s";
}

/** The catalog's treadmill exercises, and the user's own ones named so or logged by distance without a load (docs/treadmill.md). */
export function isTreadmill(exercise: Exercise | undefined): boolean {
  if (exercise?.source === "builtin") return (exercise.source_ref ?? "").endsWith("_Treadmill");
  if (namesTreadmill(exercise?.name_en, exercise?.name_it)) return true;
  const { distance, weight } = fieldsOf(exercise);
  return distance && !weight;
}

/** Duration in the unit it is typed in, and back to seconds. */
export function shownDuration(seconds: number | null | undefined, unit: "min" | "s"): number | null {
  if (seconds == null) return null;
  return unit === "min" ? Math.round(seconds / 0.6) / 100 : seconds;
}

export function storedDuration(value: number | null, unit: "min" | "s"): number | null {
  return value === null ? null : Math.round(unit === "min" ? value * 60 : value);
}

export function shownKm(metres: number | null | undefined): number | null {
  return metres == null ? null : Math.round(metres / 10) / 100;
}

/** "20:00 · 3.1 km", or an empty string for a set without duration and distance. */
export function timedText(s: { duration_s?: number | null; distance_m?: number | null }, locale: string): string {
  const parts = [s.duration_s ? clock(s.duration_s) : "", s.distance_m ? `${kg(shownKm(s.distance_m), locale)} km` : ""];
  return parts.filter(Boolean).join(" · ");
}

/** True when the values of the set come from a treadmill session. */
export function hasRecording(s: WorkoutSet): boolean {
  return s.cardio_session_id != null;
}
