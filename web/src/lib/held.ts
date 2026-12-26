// SPDX-License-Identifier: AGPL-3.0-or-later
// The load held for three sets (docs/stats.md, "Held load"), for the app without a server: the rules of
// backend/src/lifttracker_backend/lifts.py. Pure functions.

import { isCardio } from "./cardio";
import { counted, type Day, type Exercises, isoDay, localDay, ordered, repsOf, workoutDay } from "./stats";
import type { LoadMode, Workout, WorkoutSet } from "./types";

// How many sets a load has to be held for, and the reps of the lines that are kept apart.
const SETS = 3;
const LINES = [3, 5, 8, 12] as const;
const BEFORE_DAYS = 84;
const UNCHANGED = { sessions: 5, days: 42, inUseDays: 28 };

type Pair = { load: number; reps: number };
type Row = { day: Day; held: Pair };

const above = (a: Pair, b: Pair) => a.load > b.load || (a.load === b.load && a.reps > b.reps);

/** The heaviest load done for three sets of at least `reps`, and the reps all three reached. */
function held(sets: Pair[], reps: number): Pair | null {
  const loads = sets.filter((s) => s.reps >= reps).map((s) => s.load).sort((a, b) => b - a);
  const load = loads[SETS - 1];
  if (load === undefined) return null;
  return { load, reps: sets.filter((s) => s.load >= load).map((s) => s.reps).sort((a, b) => b - a)[SETS - 1]! };
}

/** The line a session was trained for: of those with its heaviest held load, the one with most reps. */
function lineOf(sets: Pair[]): number | null {
  let found: { reps: number; load: number } | null = null;
  for (const reps of LINES) {
    const value = held(sets, reps);
    if (value && (!found || value.load >= found.load)) found = { reps, load: value.load };
  }
  return found?.reps ?? null;
}

const shown = ({ day, held }: Row) => ({ date: isoDay(day), load_kg: held.load || null, reps: held.reps });

/** `rows`: every day with its held load; `own`: the days trained for this line. */
function line(rows: Row[], own: Day[], today: Day) {
  const top = (among: Row[]) => among.reduce((best, row) => (above(row.held, best.held) ? row : best));
  const best = top(rows);
  const earlier = rows.filter((r) => r.day <= today - BEFORE_DAYS);
  const last = own.at(-1)!;
  const since = own.filter((day) => day > best.day).length;
  const days = today - best.day;
  return {
    best: shown(best),
    before: earlier.length > 0 ? shown({ day: today - BEFORE_DAYS, held: top(earlier).held }) : null,
    latest: shown(rows.find((r) => r.day === last)!),
    sessions: own.length,
    sessions_since_best: since,
    days_since_best: days,
    unchanged: since >= UNCHANGED.sessions && days >= UNCHANGED.days && today - last < UNCHANGED.inUseDays,
    history: rows.filter((r) => own.includes(r.day)).map(shown),
  };
}

/** Per exercise, one line per range of reps with a load, and one for the reps done without. */
export function heldLoads(workouts: Iterable<Workout>, exercises: Exercises, timeZone: string, now: number) {
  const today = localDay(now, null, timeZone);
  const names = new Map<string, string | null>();
  const perExercise = new Map<string, Map<Day, WorkoutSet[]>>();
  for (const w of ordered(workouts)) {
    const day = workoutDay(w, timeZone);
    if (day === null || day > today) continue;
    for (const e of w.exercises) {
      const sets = e.sets.filter((s) => counted(s) && s.set_type !== "drop" && repsOf(s));
      if (sets.length === 0 || isCardio(e, exercises)) continue;
      const id = e.exercise.id.toLowerCase();
      names.set(id, e.exercise.name ?? null);
      const days = perExercise.get(id) ?? new Map<Day, WorkoutSet[]>();
      perExercise.set(id, days.set(day, [...(days.get(day) ?? []), ...sets]));
    }
  }
  const result = [];
  for (const [id, byDay] of perExercise) {
    // Loads per hand and in total are different numbers: only those logged as in the last session count.
    const loaded = [...byDay.values()].flat().filter((s) => s.load_kg);
    const mode: LoadMode | null = loaded.length > 0 ? (loaded.at(-1)!.load_mode ?? "total") : null;
    const weights = new Map<Day, Pair[]>();
    const free: Row[] = [];
    for (const [day, sets] of byDay) {
      const pairs = sets.filter((s) => s.load_kg && (s.load_mode ?? "total") === mode).map((s) => ({ load: s.load_kg!, reps: repsOf(s)! }));
      if (pairs.length > 0) weights.set(day, pairs);
      const body = held(sets.filter((s) => !s.load_kg).map((s) => ({ load: 0, reps: repsOf(s)! })), 1);
      if (body) free.push({ day, held: body });
    }
    const own = new Map([...weights].map(([day, pairs]) => [day, lineOf(pairs)]));
    const lines: ({ reps_from: number } & ReturnType<typeof line>)[] = [];
    for (const reps of [...LINES].reverse()) {
      const trained = [...own].filter(([, of]) => of === reps).map(([day]) => day);
      if (trained.length === 0) continue;
      const rows = [...weights].flatMap(([day, pairs]) => {
        const value = held(pairs, reps);
        return value ? [{ day, held: value }] : [];
      });
      const one = { reps_from: reps, ...line(rows, trained, today) };
      // As much load for more reps is already told by the line above.
      if (lines.every((other) => one.best.load_kg! > other.best.load_kg!)) lines.unshift(one);
    }
    const bodyweight = free.length > 0 ? line(free, free.map((r) => r.day), today) : null;
    if (lines.length > 0 || bodyweight) {
      result.push({ exercise_id: id, exercise: names.get(id) ?? null, load_mode: mode, last_date: isoDay(Math.max(...byDay.keys())), lines, bodyweight });
    }
  }
  result.sort((a, b) => ((a.exercise ?? "") < (b.exercise ?? "") ? -1 : Number((a.exercise ?? "") > (b.exercise ?? ""))));
  return { today: isoDay(today), sets: SETS, exercises: result };
}
