// SPDX-License-Identifier: AGPL-3.0-or-later
import { iconSlug } from "./art";
import { en, it, type MessageKey } from "./messages";
import type { Locale } from "./i18n";
import type { Exercise, ExerciseRef, Profile, Workout } from "./types";

/** The language of the exercise names: the person's own choice, otherwise that of the app. */
export function nameLocale(profile: Pick<Profile, "exercise_names">, locale: Locale): Locale {
  return profile.exercise_names ?? locale;
}

export function exerciseName(e: { name_en?: string; name?: string; name_it?: string | null }, locale: string): string {
  const english = e.name_en ?? e.name ?? "";
  return locale === "it" && e.name_it ? e.name_it : english;
}

/** Name of a logged exercise: today's catalog name when it is known, otherwise the one stored with the workout. */
export function loggedName(ref: ExerciseRef, exercises: ReadonlyMap<string, Exercise>, locale: string): string {
  return exerciseName(exercises.get(ref.id) ?? ref, locale);
}

export function fold(text: string): string {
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
  ercolina: ["cable"],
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
  pettorale: ["chest"],
  pettorali: ["chest"],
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

/** What people call an exercise when neither of its names says it, by `source_ref`. */
const ALSO: Record<string, string> = {
  "Barbell_Bench_Press_-_Medium_Grip": "flat bench distensioni",
  Barbell_Curl: "biceps curl bicipiti",
  Barbell_Deadlift: "conventional deadlift stacco classico",
  Barbell_Shoulder_Press: "overhead press ohp military press",
  Barbell_Squat: "back squat",
  Butterfly: "pectoral machine chest fly machine croci pectoral",
  Cable_Crossover: "cable chest fly",
  Dumbbell_Bench_Press: "db bench press distensioni spinte",
  Dumbbell_Bicep_Curl: "biceps curl bicipiti",
  Dumbbell_Flyes: "chest fly aperture",
  Dumbbell_Shoulder_Press: "overhead press military press db spinte",
  "EZ-Bar_Skullcrusher": "lying triceps extension",
  Elliptical_Trainer: "cross trainer",
  Front_Barbell_Squat: "front squat",
  Incline_Dumbbell_Press: "incline dumbbell bench press spinte inclinate",
  Leg_Press: "pressa",
  Low_Cable_Crossover: "low to high cable fly",
  Machine_Bench_Press: "chest press machine macchina",
  Machine_Shoulder_Military_Press: "overhead press machine macchina",
  Pushups: "flessioni",
  Reverse_Flyes: "rear delt fly alzate posteriori",
  Reverse_Machine_Flyes: "rear delt machine reverse pec deck",
  Rope_Jumping: "jump rope skipping",
  Rowing_Stationary: "rower rowing machine remoergometro",
  Running_Treadmill: "treadmill run",
  Seated_Cable_Rows: "low row rematore basso",
  "Split_Squat_with_Dumbbells": "bulgarian split squat bulgaro",
  Standing_Military_Press: "overhead press ohp barbell shoulder press",
  Step_Mill: "stairmaster stepmill",
  Thigh_Abductor: "hip abduction machine abduttori macchina",
  Thigh_Adductor: "hip adduction machine adduttori macchina",
  "V-Bar_Pullup": "neutral grip parallel",
  "Wide-Grip_Lat_Pulldown": "lat pulldown avanti",
};

/** The first one meant by a short word: "squat" is not the hack squat. */
const BASIC: ReadonlySet<string> = new Set([
  "Barbell_Bench_Press_-_Medium_Grip",
  "Barbell_Curl",
  "Barbell_Deadlift",
  "Barbell_Squat",
  "Bent_Over_Barbell_Row",
  "Dumbbell_Lunges",
  "Leg_Press",
  "Pullups",
  "Pushups",
  "Side_Lateral_Raise",
  "Standing_Military_Press",
  "Wide-Grip_Lat_Pulldown",
]);
const basic = (e: Exercise) => Boolean(e.source_ref && BASIC.has(e.source_ref));

/** "Pull-up", "pull up" and "pullup" are the same to whoever types them. */
function spelled(name: string): string {
  const seen = [...name.matchAll(/\b(pull|push|chin|sit|step|muscle)[- ]?(up|down)/g)];
  return seen.map(([, a, b]) => `${a} ${b} ${a}-${b}s ${a}${b}s`).join(" ");
}

const names = (e: Exercise) => {
  const name = fold(`${e.name_en} ${e.name_it ?? ""} ${(e.source_ref && ALSO[e.source_ref]) || ""}`);
  return `${name} ${spelled(name)}`;
};

export const wordsOf = (query: string) => fold(query).split(/\s+/).filter(Boolean);

/** Whether every word begins a word of the text: "rdl" is not what "hurdle" means. */
export function startsWords(text: string, words: readonly string[]): boolean {
  const starts = ` ${text.replace(/[^a-z0-9]+/g, " ")}`;
  return words.every((w) => starts.includes(` ${w.replace(/[^a-z0-9]+/g, " ").trim()}`));
}

/** The name in the other language, when that is the one the query found: "shoulder press" finds "Lento avanti". */
export function matchedName(e: Exercise, query: string, locale: string): string | null {
  const words = wordsOf(query);
  const shown = exerciseName(e, locale);
  const other = shown === e.name_en ? e.name_it : e.name_en;
  if (!words.length || !other || other === shown || startsWords(fold(shown), words)) return null;
  return startsWords(fold(other), words) ? other : null;
}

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
 * recently used ones, those the gym's equipment allows, the basic ones, those with an animation, the
 * common ones (translated by hand) and shorter names.
 */
export function searchExercises(
  all: Iterable<Exercise>,
  query: string,
  recent: ReadonlyMap<string, number> = new Map(),
  gymKinds: ReadonlySet<string> | null = null,
  limit = 60,
): Exercise[] {
  const words = wordsOf(query);
  const found: Exercise[] = [];
  const named = new Set<string>();
  for (const e of all) {
    if (e.archived || e.deleted_at) continue;
    const name = names(e);
    if (startsWords(name, words)) named.add(e.id);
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
        Number(basic(b)) - Number(basic(a)) ||
        Number(Boolean(iconSlug(b))) - Number(Boolean(iconSlug(a))) ||
        Number(Boolean(b.name_it)) - Number(Boolean(a.name_it)) ||
        a.name_en.length - b.name_en.length ||
        a.name_en.localeCompare(b.name_en),
    )
    .slice(0, limit);
}
