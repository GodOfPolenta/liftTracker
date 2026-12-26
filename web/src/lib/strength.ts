// SPDX-License-Identifier: AGPL-3.0-or-later
// How regularly someone trains and how much stronger they got (docs/stats.md, "Consistency" and "Strength
// compared"), for the app without a server: the rules of backend/src/lifttracker_backend/progress.py.

import { isCardio } from "./cardio";
import { round, sum } from "./round";
import { counted, type Day, dayOf, type Exercises, isoDay, localDay, mondayOf, ordered, periods, records, repsOf, setE1rm, workoutDay } from "./stats";
import type { Workout, WorkoutSet } from "./types";

const WINDOW = 28;
const STREAK_DAYS = 2;
const BREAK_DAYS = 21;
const MIN_SESSIONS = 2;
const LEARNING_SESSIONS = 2;

/** Weeks in a row with enough training days: up to now, and the longest ever. This week counts once it has them. */
function streaks(days: Iterable<Day>, today: Day): [number, number] {
  const perWeek = new Map<Day, number>();
  for (const day of days) perWeek.set(mondayOf(day), (perWeek.get(mondayOf(day)) ?? 0) + 1);
  const good = new Set([...perWeek].filter(([, n]) => n >= STREAK_DAYS).map(([week]) => week));
  let longest = 0;
  let run = 0;
  for (const week of [...good].sort((a, b) => a - b)) {
    run = good.has(week - 7) ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  let current = 0;
  for (let week = mondayOf(today) - (good.has(mondayOf(today)) ? 0 : 7); good.has(week); week -= 7) current++;
  return [current, longest];
}

function consistency(workouts: Workout[], exercises: Exercises, today: Day, timeZone: string) {
  const rows = periods(workouts, exercises, "day", timeZone)
    .map((row) => ({ ...row, day: dayOf(row.start) }))
    .filter((row) => row.day <= today);
  const days = new Map(workouts.map((w) => [w.id, workoutDay(w, timeZone)]));
  const broken = new Set<string>();
  const beaten: Day[] = [];
  for (const event of records(workouts).events) {
    const pair = `${event.workout_id} ${event.exercise_id}`;
    const day = days.get(event.workout_id) ?? null;
    if ((event.kind !== "max_load" && event.kind !== "e1rm") || event.previous === null || day === null || broken.has(pair)) continue;
    broken.add(pair);
    beaten.push(day);
  }
  /** The 28 days that end on `end`, included. */
  const totals = (end: Day) => {
    const inside = (day: Day) => day > end - WINDOW && day <= end;
    const chosen = rows.filter((row) => inside(row.day));
    return {
      training_days: chosen.length,
      workouts: sum(chosen.map((r) => r.workouts)),
      cardio_sessions: sum(chosen.map((r) => r.cardio_sessions)),
      duration_s: sum(chosen.map((r) => r.duration_s + r.cardio_duration_s)),
      volume_kg: round(sum(chosen.map((r) => r.volume_kg)), 1),
      records: beaten.filter(inside).length,
    };
  };
  const first = rows[0]?.day;
  const [current, longest] = streaks(rows.map((r) => r.day), today);
  return {
    first_day: first === undefined ? null : isoDay(first),
    recent: totals(today),
    previous: first !== undefined && first <= today - (2 * WINDOW - 1) ? totals(today - WINDOW) : null,
    streak_weeks: current,
    longest_streak_weeks: longest,
    streak_min_days: STREAK_DAYS,
  };
}

type Measure = "e1rm" | "max_load" | "reps";
type Found = { value: number; set: WorkoutSet };
type Best = Partial<Record<Measure, Found>>;

/** Of two equal values, the set with more reps is the better one; of two equal sets, the first. */
function better(a: Found | undefined, b: Found): Found {
  if (!a || b.value > a.value) return b;
  return b.value === a.value && (repsOf(b.set) ?? 0) > (repsOf(a.set) ?? 0) ? b : a;
}

function merge(a: Best, b: Best): Best {
  const out = { ...a };
  for (const [measure, found] of Object.entries(b) as [Measure, Found][]) out[measure] = better(out[measure], found);
  return out;
}

/** The best set by each measure: estimated 1RM, heaviest load, most reps without a load. */
function bestOf(sets: WorkoutSet[]): Best {
  const best: Best = {};
  const offer = (measure: Measure, value: number | null, set: WorkoutSet) => {
    if (value) best[measure] = better(best[measure], { value, set });
  };
  for (const s of sets) {
    const reps = repsOf(s);
    if (!counted(s) || !reps) continue;
    if (s.load_kg && s.load_kg > 0) {
      offer("e1rm", setE1rm(s), s);
      offer("max_load", s.load_kg, s);
    } else offer("reps", reps, s);
  }
  return best;
}

const shown = (found: Found) => ({ value: round(found.value, 1), load_kg: found.set.load_kg ?? null, reps: repsOf(found.set)! });

/** The change of the exercise in the middle: a single one that grew ten times the others does not carry it. */
function middle(ratios: number[]): number | null {
  if (ratios.length === 0) return null;
  const sorted = [...ratios].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
  return round(100 * (median - 1), 1);
}

/** Longest stretch without weights that ends within the last window, when it is long enough to cost strength. */
function breakDays(days: Set<Day>, today: Day): number | null {
  const ends = [...[...days].sort((a, b) => a - b), today];
  const gaps = ends.slice(1).flatMap((end, i) => (end > today - WINDOW ? [end - ends[i]!] : []));
  const longest = Math.max(0, ...gaps);
  return longest >= BREAK_DAYS ? longest : null;
}

/** Best sets of the last 28 days against those of 28 days that ended `weeks` weeks ago or, with `weeks` 0, against
 *  the 28 days that follow the first two sessions of each exercise. */
function strength(workouts: Workout[], exercises: Exercises, today: Day, weeks: number, timeZone: string) {
  const perExercise = new Map<string, Map<Day, Best>>();
  const names = new Map<string, string | null>();
  for (const w of ordered(workouts)) {
    const day = workoutDay(w, timeZone);
    if (day === null || day > today) continue;
    for (const e of w.exercises) {
      const id = e.exercise.id.toLowerCase();
      const best = isCardio(e, exercises) ? {} : bestOf(e.sets);
      if (Object.keys(best).length === 0) continue;
      names.set(id, e.exercise.name ?? null);
      const days = perExercise.get(id) ?? new Map<Day, Best>();
      perExercise.set(id, days.set(day, merge(days.get(day) ?? {}, best)));
    }
  }
  const inWindow = (days: Map<Day, Best>, start: Day) => [...days].filter(([day]) => day >= start && day < start + WINDOW).map(([, best]) => best);
  const bestIn = (days: Map<Day, Best>, start: Day) => inWindow(days, start).reduce(merge, {});

  const nowStart = today - WINDOW + 1;
  const rows: { exercise_id: string; exercise: string | null; measure: Measure; before: ReturnType<typeof shown>; now: ReturnType<typeof shown>; change_percent: number | null }[] = [];
  const lines: { measure: Measure; first: number; days: Map<Day, Best>; start: Day }[] = [];
  const muscles = new Map<string, number[]>();
  const ratios: number[] = [];
  const starts: Day[] = [];
  for (const [id, days] of perExercise) {
    // The first sessions of an exercise are spent learning it and finding the load: the start comes after them.
    const start = weeks ? nowStart - 7 * weeks : ([...days.keys()].sort((a, b) => a - b)[LEARNING_SESSIONS] ?? today);
    if (start + WINDOW > nowStart || Math.min(inWindow(days, start).length, inWindow(days, nowStart).length) < MIN_SESSIONS) continue;
    const [before, now] = [bestIn(days, start), bestIn(days, nowStart)];
    const entry = exercises.get(id);
    // An exercise done with the body is compared by reps: the load hung on it says little about the whole.
    const order: Measure[] = entry?.tracking_type === "reps_only" ? ["reps"] : ["e1rm", "max_load", "reps"];
    const measure = order.find((m) => before[m] && now[m]);
    if (!measure) continue;
    const [was, is] = [before[measure]!, now[measure]!];
    const ratio = is.value / was.value;
    // The same load for other reps, above the reps an estimate can use: better or worse, by how much is unknown.
    const unknown = measure === "max_load" && ratio === 1 && repsOf(is.set) !== repsOf(was.set);
    rows.push({ exercise_id: id, exercise: names.get(id) ?? null, measure, before: shown(was), now: shown(is), change_percent: unknown ? null : round(100 * (ratio - 1), 1) });
    starts.push(start);
    if (measure === "reps" || unknown) continue;
    ratios.push(ratio);
    lines.push({ measure, first: was.value, days, start });
    for (const muscle of entry?.primary_muscles ?? []) muscles.set(muscle, [...(muscles.get(muscle) ?? []), ratio]);
  }
  rows.sort(
    (a, b) =>
      Number(a.measure === "reps") - Number(b.measure === "reps") ||
      Number(a.change_percent === null) - Number(b.change_percent === null) ||
      (b.change_percent ?? 0) - (a.change_percent ?? 0) ||
      ((a.exercise ?? "") < (b.exercise ?? "") ? -1 : Number((a.exercise ?? "") > (b.exercise ?? ""))),
  );

  const trend: { date: string; change_percent: number | null }[] = [];
  if (lines.length > 0) {
    // One point a week, the last one today, from the end of the first window compared.
    const end = Math.min(...starts) + WINDOW - 1;
    const last = lines.map((line) => line.first);
    for (let at = today - 7 * Math.floor((today - end) / 7); at <= today; at += 7) {
      lines.forEach(({ measure, days, start }, i) => {
        const found = bestIn(days, at - WINDOW + 1)[measure];
        // Until its own first window is over an exercise stays at its starting point.
        if (found && (weeks || at - start >= WINDOW - 1)) last[i] = found.value;
      });
      trend.push({ date: isoDay(at), change_percent: middle(last.map((value, i) => value / lines[i]!.first)) });
    }
  }
  return {
    weeks,
    break_days: breakDays(new Set([...perExercise.values()].flatMap((days) => [...days.keys()])), today),
    change_percent: middle(ratios),
    exercises: rows,
    muscles: Object.fromEntries([...muscles].map(([m, r]) => [m, middle(r)])),
    trend,
  };
}

export function overview(workouts: Workout[], exercises: Exercises, weeks: number, timeZone: string, now: number) {
  const today = localDay(now, null, timeZone);
  return { today: isoDay(today), consistency: consistency(workouts, exercises, today, timeZone), strength: strength(workouts, exercises, today, weeks, timeZone) };
}
