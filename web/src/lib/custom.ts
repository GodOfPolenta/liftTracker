// SPDX-License-Identifier: AGPL-3.0-or-later
// Exercises made by the user (docs/data-model.md, "exercise"). Pure functions.

import { nowIso, uuidv7 } from "./ids";
import { namesTreadmill } from "./tracking";
import type { Exercise } from "./types";

export const KINDS = ["weight", "per_hand", "reps", "time"] as const;
export type CustomKind = (typeof KINDS)[number];

const TRACKING = { weight: "weight_reps", per_hand: "weight_reps", reps: "reps_only", time: "duration" } as const;

export function customExercise(name: string, kind: CustomKind, muscle: string | null, now = Date.now()): Exercise {
  return {
    id: uuidv7(now),
    source: "custom",
    source_ref: null,
    // One name for both languages: the user's own.
    name_en: name.trim(),
    name_it: null,
    equipment_kinds: [],
    primary_muscles: muscle ? [muscle] : [],
    secondary_muscles: [],
    tracking_type: TRACKING[kind],
    category: kind === "time" && namesTreadmill(name) ? "cardio" : "strength",
    default_load_mode: kind === "per_hand" ? "per_hand" : "total",
    media_ref: null,
    archived: false,
    updated_at: nowIso(now),
    deleted_at: null,
  };
}
