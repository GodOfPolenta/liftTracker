// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Exercise, ExerciseRef } from "./types";

export function exerciseName(e: { name_en?: string; name?: string; name_it?: string | null }, locale: string): string {
  const english = e.name_en ?? e.name ?? "";
  return locale === "it" && e.name_it ? e.name_it : english;
}

/** Name of a logged exercise: today's catalog name when it is known, otherwise the one stored with the workout. */
export function loggedName(ref: ExerciseRef, exercises: ReadonlyMap<string, Exercise>, locale: string): string {
  return exerciseName(exercises.get(ref.id) ?? ref, locale);
}

function fold(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/**
 * Exercises whose English or Italian name contains every word of the query. Recently used ones come
 * first, then exercises the gym's equipment allows, then shorter names.
 */
export function searchExercises(
  all: Iterable<Exercise>,
  query: string,
  recent: ReadonlyMap<string, number> = new Map(),
  gymKinds: ReadonlySet<string> | null = null,
  limit = 60,
): Exercise[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const found: Exercise[] = [];
  for (const e of all) {
    if (e.archived || e.deleted_at) continue;
    const names = fold(`${e.name_en} ${e.name_it ?? ""}`);
    if (words.every((w) => names.includes(w))) found.push(e);
  }
  const available = (e: Exercise) =>
    gymKinds === null || e.equipment_kinds.length === 0 || e.equipment_kinds.some((k) => gymKinds.has(k));
  return found
    .sort(
      (a, b) =>
        (recent.get(b.id) ?? 0) - (recent.get(a.id) ?? 0) ||
        Number(available(b)) - Number(available(a)) ||
        a.name_en.length - b.name_en.length ||
        a.name_en.localeCompare(b.name_en),
    )
    .slice(0, limit);
}
