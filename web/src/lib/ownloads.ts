// SPDX-License-Identifier: AGPL-3.0-or-later
// The loads of a routine worked out from what this person has lifted (docs/stats.md, "Loads from one's own history").

import { counted, ordered, repsOf } from "./stats";
import type { Exercise, LoadMode, RoutineContent, RoutineSet, Workout, WorkoutSet } from "./types";

const SESSIONS = 3;
const RECENT_MS = 90 * 86_400_000;
/** Kept back: the reps done were the best set of that day, the plan asks for several. */
const MARGIN = 0.975;
const AFTER_A_BREAK = 0.9;
const DROP = 0.8;
/** Below this part of the load worked out, rounding down has taken away too much. */
const FAR = 0.95;
/** Over this many reps the formula promises too much when fewer are asked. */
const MOST_REPS = 12;
const EPS = 1e-6;
/** Done with the body or with a band as a rule: no load to look for. */
const WITHOUT_LOADS = ["other", "band"];

export interface OwnLoadsOptions {
  exercises: Map<string, Exercise>;
  workouts: Iterable<Workout>;
  /** Loads the gym can make for an exercise; empty when it does not say. */
  loadsFor: (e: Exercise, key: string) => number[];
  /** Step of the loads where the gym does not say which ones it can make, in kg. */
  stepFor: (e: Exercise) => number;
  now?: number;
}

/** The heaviest load that can be made without going over `target`. Where the loads are far apart the next one is taken
 *  if it is still within `most`: a third less than one can lift is no use. */
export function lowered(target: number, loads: number[], step: number, most = target): number | null {
  if (loads.length > 0) {
    const under = loads.findLast((l) => l > 0 && l <= target + EPS) ?? null;
    const over = loads.find((l) => l > 0 && l > target + EPS);
    return over !== undefined && over <= most + EPS && (under ?? 0) < target * FAR ? over : under;
  }
  const load = Math.round(Math.floor(target / step + EPS) * step * 1e5) / 1e5;
  return load > 0 ? load : null;
}

/** What this person could lift for the reps asked, from their best recent set. */
function possible(sets: WorkoutSet[], asked: number): number {
  return Math.max(
    ...sets.map((s) => {
      const reps = repsOf(s)!;
      const done = asked >= reps ? reps : Math.min(reps, Math.max(MOST_REPS, asked));
      return (s.load_kg! * (30 + done)) / (30 + asked);
    }),
  );
}

/** Loads for every exercise done before; `missing` are those with a load that were never done. */
export function ownLoads(content: RoutineContent, o: OwnLoadsOptions): { content: RoutineContent; missing: string[] } {
  const now = o.now ?? Date.now();
  const past = ordered(o.workouts).filter((w) => !w.deleted_at && w.ended_at).reverse();
  const missing = new Set<string>();
  const exercises = content.exercises.map((item) => {
    const exercise = o.exercises.get(item.exercise_id);
    const { estimated: _, ...plain } = item;
    const bare = { ...plain, sets: item.sets.map((s): RoutineSet => ({ ...s, load_kg: null, load_mode: null })) };
    if (exercise?.tracking_type !== "weight_reps") return bare;
    const sessions = past
      .map((w) => ({ at: Date.parse(w.started_at), sets: w.exercises.filter((e) => e.exercise.id === exercise.id).flatMap((e) => e.sets.filter((s) => counted(s) && (repsOf(s) ?? 0) > 0)) }))
      .filter((x) => x.sets.length > 0);
    const last = sessions[0];
    if (!last) {
      if (exercise.equipment_kinds.length === 0 || exercise.equipment_kinds.some((k) => !WITHOUT_LOADS.includes(k))) missing.add(exercise.id);
      return bare;
    }
    // The number of a machine that helps is the help, and body weight alone has no load to work out: as the last time.
    const loaded = last.sets.find((s) => s.load_kg);
    if (!loaded || [exercise.name_en, exercise.name_it].some((n) => /assist/i.test(n ?? ""))) return bare;
    const mode: LoadMode = loaded.load_mode ?? exercise.default_load_mode;
    const recent = now - last.at <= RECENT_MS;
    const sets = sessions
      .filter((x, i) => i === 0 || (i < SESSIONS && last.at - x.at <= RECENT_MS))
      .flatMap((x) => x.sets.filter((s) => s.load_kg && s.set_type !== "drop" && (s.load_mode ?? exercise.default_load_mode) === mode));
    if (sets.length === 0) return bare;
    const loads = mode === exercise.default_load_mode ? o.loadsFor(exercise, item.key) : [];
    const step = o.stepFor(exercise);
    let before: number | null = null;
    return {
      ...bare,
      sets: bare.sets.map((s): RoutineSet => {
        const asked = s.reps_max ?? s.reps_min;
        if (s.set_type === "warmup" || !asked) return s;
        const most: number = s.set_type === "drop" && before !== null ? before * DROP : possible(sets, asked + (s.rir ?? 0)) * (recent ? 1 : AFTER_A_BREAK);
        const load = lowered(s.set_type === "drop" && before !== null ? most : most * MARGIN, loads, step, most);
        if (load === null) return s;
        before = load;
        return { ...s, load_kg: load, load_mode: mode };
      }),
    };
  });
  return { content: { ...content, exercises }, missing: [...missing] };
}
