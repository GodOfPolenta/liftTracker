// SPDX-License-Identifier: AGPL-3.0-or-later
import { iconSlug } from "./art";
import { en, it, type MessageKey } from "./messages";
import type { Exercise, ExerciseRef, Workout } from "./types";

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

/** Words used in a gym that the catalog's names do not have, with what stands for them there. */
const SAME: Record<string, readonly string[]> = {
  abduction: ["abductor"],
  affondi: ["affondo", "lunge"],
  affondo: ["affondi", "lunge"],
  alzate: ["raise"],
  basso: ["seated"],
  bilanciere: ["barbell"],
  bulgari: ["split squat"],
  bulgarian: ["split squat"],
  bulgaro: ["split squat"],
  cavi: ["cavo", "cable"],
  cavo: ["cable"],
  corda: ["rope"],
  croci: ["fly", "butterfly"],
  deck: ["butterfly"],
  declinata: ["decline"],
  dorso: ["lats", "middle back"],
  elastici: ["band"],
  elastico: ["band"],
  flessioni: ["piegamenti", "push-up", "pushup"],
  french: ["triceps press", "skull"],
  gambe: ["quadriceps", "hamstrings", "glutes", "calves"],
  inclinata: ["incline"],
  inversa: ["reverse"],
  inverse: ["reverse"],
  inverso: ["reverse"],
  laterali: ["lateral"],
  manubri: ["manubrio", "dumbbell"],
  manubrio: ["manubri", "dumbbell"],
  military: ["lento avanti"],
  panca: ["bench"],
  pec: ["butterfly"],
  pressa: ["leg press"],
  pulley: ["cable row", "cable rows"],
  rdl: ["romanian deadlift"],
  rematore: ["row"],
  schiena: ["lats", "lower back"],
  scrollate: ["shrug"],
  spinta: ["press"],
  spinte: ["press"],
  stacchi: ["deadlift"],
  stacco: ["deadlift"],
  trazioni: ["pull-up", "pullup", "chin-up"],
};

const names = (e: Exercise) => fold(`${e.name_en} ${e.name_it ?? ""}`);

/** Muscles of an exercise in the data's words and in both languages. */
function muscles(e: Exercise): string {
  return fold(e.primary_muscles.flatMap((m) => [m, en[`muscle.${m}` as MessageKey], it[`muscle.${m}` as MessageKey]]).join(" "));
}

/** In how many workouts each exercise appears; a deleted workout does not count. */
export function timesUsed(workouts: Iterable<Workout>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const w of workouts) {
    if (w.deleted_at) continue;
    for (const e of w.exercises) counts.set(e.exercise.id, (counts.get(e.exercise.id) ?? 0) + 1);
  }
  return counts;
}

/**
 * Exercises that match every word of the query. Those with all the words in their English or Italian
 * name come first; the others match by another word for the same thing or by a main muscle. Then
 * recently used ones, those the gym's equipment allows, the most common ones (with an animation), the
 * common ones (translated by hand) and shorter names.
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
  const named = new Set<string>();
  for (const e of all) {
    if (e.archived || e.deleted_at) continue;
    const name = names(e);
    // From the start of a word: "rdl" is not what "hurdle" means.
    const starts = ` ${name.replace(/[^a-z0-9]+/g, " ")}`;
    if (words.every((w) => starts.includes(` ${w}`))) named.add(e.id);
    const all = `${name} ${muscles(e)}`;
    if (words.every((w) => all.includes(w) || SAME[w]?.some((other) => all.includes(other)))) found.push(e);
  }
  const available = (e: Exercise) =>
    gymKinds === null || e.equipment_kinds.length === 0 || e.equipment_kinds.some((k) => gymKinds.has(k));
  return found
    .sort(
      (a, b) =>
        Number(named.has(b.id)) - Number(named.has(a.id)) ||
        (recent.get(b.id) ?? 0) - (recent.get(a.id) ?? 0) ||
        Number(available(b)) - Number(available(a)) ||
        Number(Boolean(iconSlug(b))) - Number(Boolean(iconSlug(a))) ||
        Number(Boolean(b.name_it)) - Number(Boolean(a.name_it)) ||
        a.name_en.length - b.name_en.length ||
        a.name_en.localeCompare(b.name_en),
    )
    .slice(0, limit);
}
