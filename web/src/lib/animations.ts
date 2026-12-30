// SPDX-License-Identifier: AGPL-3.0-or-later
// Which animation shows an exercise, by the rules of docs/api.md ("Exercise media"), for the app without a server.

import type { AnimationGear, Exercise, FigureModel, Routine } from "./types";

export interface AnimationEntry {
  main?: "front" | "back";
  gear?: AnimationGear;
  free_exercise_db?: string[];
  exercise_ids?: string[];
  names?: string[];
}

export type AnimationIndex = Record<string, AnimationEntry>;

type Named = Pick<Exercise, "id" | "source" | "source_ref" | "name_en" | "name_it">;

/** The name of the animation, for the equipment asked for when it exists on both. */
export function animationOf(index: AnimationIndex, exercise: Named, gear: AnimationGear): string | null {
  const names = exercise.source === "custom" ? [exercise.name_en, exercise.name_it].flatMap((n) => (n ? [n.trim().toLowerCase()] : [])) : [];
  const ref = exercise.source === "custom" ? null : exercise.source_ref;
  const fits = Object.entries(index).filter(
    ([key, e]) => key === ref || e.exercise_ids?.includes(exercise.id) || (ref && e.free_exercise_db?.includes(ref)) || names.some((n) => e.names?.includes(n)),
  );
  // One marked "home" is not the machine: whoever wants the machine gets nothing rather than the wrong equipment. An own
  // exercise named after that equipment means it.
  return (fits.find(([, e]) => (e.gear ?? "home") === gear) ?? fits.find(([, e]) => gear === "home" || !ref || e.gear !== "home"))?.[0] ?? null;
}

export const animationFile = (name: string, view: "front" | "back", model: FigureModel): string => `${model === "woman" ? "3d-woman" : "3d"}/${name}-${view}.webp`;

/** The files to have before they are needed: the main side of every exercise in a routine. */
export function filesAhead(index: AnimationIndex, routines: Iterable<Routine>, exercises: Map<string, Exercise>, gear: (exercise: Exercise) => AnimationGear, model: FigureModel): string[] {
  const files = new Set<string>();
  for (const r of routines) {
    if (r.deleted_at) continue;
    for (const { exercise_id } of r.content.exercises) {
      const exercise = exercises.get(exercise_id);
      const name = exercise && animationOf(index, exercise, gear(exercise));
      if (name) files.add(animationFile(name, index[name]!.main ?? "front", model));
    }
  }
  return [...files];
}
