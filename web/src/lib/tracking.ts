// SPDX-License-Identifier: AGPL-3.0-or-later
// Which values an exercise is logged with, and how a set reads in one line. Pure functions.

import { clock } from "./format";
import type { Exercise, WorkoutSet } from "./types";
import type { Units } from "./units";

export interface Fields {
  weight: boolean;
  reps: boolean;
  /** Unit in which the duration is typed; null when the exercise has none. */
  duration: "min" | "s" | null;
  distance: boolean;
}

/** The kinds of cardio machine the app records (docs/cardio-machines.md). */
export const MACHINES = ["treadmill", "bike", "elliptical", "rower", "climber"] as const;
export type MachineKind = (typeof MACHINES)[number];

const NAMES: Record<MachineKind, RegExp> = {
  treadmill: /tapis|treadmill/i,
  bike: /\b(cyclette|spinning|spin bike|air ?bike|fan bike|assault bike|(stationary|exercise|recumbent|indoor) (bike|cycling))\b/i,
  elliptical: /\b(ellittic[ao]|elliptical|cross ?trainer)\b/i,
  rower: /\b(vogatore|remoergometro|rower|rowing machine|rowerg)\b/i,
  climber: /\b(stepper|stair ?(climber|master)|stairmaster|step ?mill)\b/i,
};

const CATALOG: Record<string, MachineKind> = {
  Bicycling_Stationary: "bike",
  Recumbent_Bike: "bike",
  Fan_Bike: "bike",
  Elliptical_Trainer: "elliptical",
  Rowing_Stationary: "rower",
  Stairmaster: "climber",
  Step_Mill: "climber",
};

/** An exercise the user made is known as done on a machine only by its name. */
export function namesMachine(...names: (string | null | undefined)[]): MachineKind | null {
  return MACHINES.find((kind) => names.some((name) => NAMES[kind].test(name ?? ""))) ?? null;
}

export function fieldsOf(exercise: Exercise | undefined): Fields {
  const type = exercise?.tracking_type ?? "weight_reps";
  const cardio = exercise?.category === "cardio" || (exercise?.source === "custom" && namesMachine(exercise.name_en, exercise.name_it) !== null);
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

/**
 * The machine an exercise can be recorded from: the catalog's exercises on one, and the user's own ones named
 * after it. One of the user's logged by distance without a load is taken for the treadmill (docs/treadmill.md).
 */
export function machineOf(exercise: Exercise | undefined): MachineKind | null {
  if (exercise?.source === "builtin") {
    const ref = exercise.source_ref ?? "";
    return ref.endsWith("_Treadmill") ? "treadmill" : (CATALOG[ref] ?? null);
  }
  const named = namesMachine(exercise?.name_en, exercise?.name_it);
  if (named === "treadmill") return named;
  const { distance, weight } = fieldsOf(exercise);
  return distance && !weight ? (named ?? "treadmill") : null;
}

/** Duration in the unit it is typed in, and back to seconds. */
export function shownDuration(seconds: number | null | undefined, unit: "min" | "s"): number | null {
  if (seconds == null) return null;
  return unit === "min" ? Math.round(seconds / 0.6) / 100 : seconds;
}

export function storedDuration(value: number | null, unit: "min" | "s"): number | null {
  return value === null ? null : Math.round(unit === "min" ? value * 60 : value);
}

/** "20:00 · 3.1 km", or an empty string for a set without duration and distance. */
export function timedText(s: { duration_s?: number | null; distance_m?: number | null }, u: Units): string {
  const parts = [s.duration_s ? clock(s.duration_s) : "", s.distance_m ? u.far(s.distance_m) : ""];
  return parts.filter(Boolean).join(" · ");
}

/** True when the values of the set come from the recording of a machine. */
export function hasRecording(s: WorkoutSet): boolean {
  return s.cardio_session_id != null;
}
