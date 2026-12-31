// SPDX-License-Identifier: AGPL-3.0-or-later
// What can take the place of an exercise when its equipment is taken (docs/design.md, "Workout in progress").

import { iconSlug } from "./art";
import { possibleWith } from "./plates";
import { basic } from "./search";
import { fieldsOf } from "./tracking";
import type { Exercise } from "./types";

/** Equipment as people name it: the kinds of dumbbells are one, no equipment is the body. */
export const GEAR = ["barbell", "dumbbells", "cables", "machine", "body", "kettlebell", "band", "other"] as const;
export type Gear = (typeof GEAR)[number];

export function gearFor(e: Exercise): Gear {
  const kinds = e.equipment_kinds;
  if (kinds.length === 0) return "body";
  if (kinds.includes("barbell")) return "barbell";
  if (kinds.includes("cable_stack")) return "cables";
  if (kinds.includes("machine")) return "machine";
  if (kinds.length === 1 && kinds[0] === "fixed_weight") return "kettlebell";
  if (kinds.some((k) => ["dumbbell_handle", "adjustable_dumbbell", "fixed_weight"].includes(k))) return "dumbbells";
  return kinds.includes("band") ? "band" : "other";
}

/** Not in the place of a lift: they train something else. */
const APART = ["stretching", "plyometrics", "cardio", "olympic weightlifting", "strongman"];
const apart = (e: Exercise) => (/Clean|Snatch|Jerk/.test(e.source_ref ?? "") ? "olympic weightlifting" : APART.includes(e.category ?? "") ? e.category : null);
/** One made by the person says neither: it is not left out for that. */
const agree = (a: string | null | undefined, b: string | null | undefined) => !a || !b || a === b;
/** Hard on shoulders and neck: found, but after the others. */
const harsh = (e: Exercise) => /Neck_Press|Behind_The_Neck/i.test(e.source_ref ?? "");
const loaded = (e: Exercise) => !["body", "band"].includes(gearFor(e));

/**
 * Exercises for the same main muscle, with the same kind of movement, that the gym allows: those with a load first when this one
 * has it, then those already done, the basic ones, those with an animation, and those that share more of the other muscles.
 */
export function similarTo(exercise: Exercise, all: Iterable<Exercise>, recent: ReadonlyMap<string, number>, gymKinds: ReadonlySet<string> | null, taken: ReadonlySet<string> = new Set()): Exercise[] {
  const reps = fieldsOf(exercise).reps;
  const found = [...all].filter(
    (e) =>
      e.id !== exercise.id &&
      !taken.has(e.id) &&
      !e.archived &&
      !e.deleted_at &&
      e.primary_muscles.some((m) => exercise.primary_muscles.includes(m)) &&
      agree(e.mechanic, exercise.mechanic) &&
      agree(e.force, exercise.force) &&
      apart(e) === apart(exercise) &&
      fieldsOf(e).reps === reps &&
      (gymKinds === null || possibleWith(gymKinds, e)),
  );
  const shared = (e: Exercise) => e.secondary_muscles.filter((m) => exercise.secondary_muscles.includes(m)).length;
  const first = (f: (e: Exercise) => boolean) => (a: Exercise, b: Exercise) => Number(f(b)) - Number(f(a));
  const byLoad = first((e) => loaded(e) === loaded(exercise));
  const byCare = first((e) => !harsh(e));
  const byBasic = first(basic);
  const byPicture = first((e) => Boolean(iconSlug(e)));
  const byName = first((e) => Boolean(e.name_it));
  return found.sort(
    (a, b) =>
      byLoad(a, b) || (recent.get(b.id) ?? 0) - (recent.get(a.id) ?? 0) || byCare(a, b) || byBasic(a, b) || byPicture(a, b) || shared(b) - shared(a) || byName(a, b) || a.name_en.length - b.name_en.length || a.name_en.localeCompare(b.name_en),
  );
}
