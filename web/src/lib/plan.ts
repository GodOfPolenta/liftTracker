// SPDX-License-Identifier: AGPL-3.0-or-later
// What the home page proposes: the next routine and the days of the week.

import { isCardioExercise } from "./cardio";
import type { Exercise, Routine, Workout } from "./types";

const RECENT_MS = 28 * 86_400_000;

export function finished(workouts: Iterable<Workout>): Workout[] {
  return [...workouts].filter((w) => w.ended_at && !w.deleted_at).sort((a, b) => b.started_at.localeCompare(a.started_at));
}

export function lastOf(routine: Routine, done: Workout[]): Workout | undefined {
  return done.find((w) => w.routine_id === routine.id);
}

/** How long a routine made for a single workout stays the next one to do. */
const ONCE_MS = 3 * 86_400_000;

/**
 * Routines in the order to do them. First one made for a single workout in the last days, then those in use, the one
 * done longest ago before the others; then those never done or not done for four weeks, in the user's own order.
 */
export function routinesInTurn(routines: Iterable<Routine>, done: Workout[], now = Date.now()): Routine[] {
  const last = (r: Routine) => {
    if (r.content.once) return now - Date.parse(r.updated_at) < ONCE_MS ? 0 : Infinity;
    const at = lastOf(r, done)?.started_at;
    return at && now - Date.parse(at) < RECENT_MS ? Date.parse(at) : Infinity;
  };
  return [...routines]
    .filter((r) => !r.deleted_at)
    .sort((a, b) => {
      const x = last(a);
      const y = last(b);
      return x === y ? (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name) : x - y;
    });
}

/** Sets per catalog muscle the routine plans, counted as in docs/stats.md. */
export function plannedMuscles(routine: Routine, exercises: Map<string, Exercise>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of routine.content.exercises) {
    const e = exercises.get(item.exercise_id);
    const sets = item.sets.filter((s) => s.set_type !== "warmup").length;
    if (!e || sets === 0 || isCardioExercise(e)) continue;
    for (const m of e.primary_muscles) out[m] = (out[m] ?? 0) + sets;
    for (const m of e.secondary_muscles) out[m] = (out[m] ?? 0) + sets / 2;
  }
  return out;
}

/** Local midnight of the Monday `weeks` weeks before the week of `now`. */
export function monday(now: Date, weeks = 0): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) - 7 * weeks);
}

/** How many weeks before the week of `now` a date is; 0 in the same week or later. */
export function weeksAgo(date: Date, now: Date): number {
  return Math.max(0, Math.round((monday(now).getTime() - monday(date).getTime()) / (7 * 86_400_000)));
}

/** The seven days of the week of `now`, from Monday, at local midnight. */
export function weekDays(now: Date): Date[] {
  const first = monday(now);
  return Array.from({ length: 7 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i));
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Groups items, newest first, by the Monday of their week. */
export function byWeek<T extends { started_at: string }>(items: T[]): { monday: Date; items: T[] }[] {
  const out: { monday: Date; items: T[] }[] = [];
  for (const item of [...items].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))) {
    const start = monday(new Date(item.started_at));
    const last = out.at(-1);
    if (last && last.monday.getTime() === start.getTime()) last.items.push(item);
    else out.push({ monday: start, items: [item] });
  }
  return out;
}
