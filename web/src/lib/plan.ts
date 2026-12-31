// SPDX-License-Identifier: AGPL-3.0-or-later
// What the home page proposes: the next routine and the days of the week.

import { isCardioExercise } from "./cardio";
import type { Exercise, Routine, RoutineContent, Workout } from "./types";

const RECENT_MS = 28 * 86_400_000;

export function finished(workouts: Iterable<Workout>): Workout[] {
  return [...workouts].filter((w) => w.ended_at && !w.deleted_at).sort((a, b) => b.started_at.localeCompare(a.started_at));
}

export function lastOf(routine: Routine, done: Workout[]): Workout | undefined {
  return done.find((w) => w.routine_id === routine.id);
}

/** How long a routine made for a single workout stays the next one to do. */
const ONCE_MS = 3 * 86_400_000;

/** Why a routine has its place, from the first to the last (docs/data-model.md, "Which routine is next"). */
const WHY = ["once", "today", "missed", "turn", "planned", "other"] as const;

export interface Turn {
  why: (typeof WHY)[number];
  /** The fixed day it was skipped on, or the next one it is planned for. */
  day?: Date;
}

/** Fixed days of a routine, 1 = Monday. One made for a single workout has none. */
export function weekdaysOf(content: RoutineContent): number[] {
  const days = content.weekdays;
  return content.once || !Array.isArray(days) ? [] : [1, 2, 3, 4, 5, 6, 7].filter((n) => days.includes(n));
}

/** Local midnight, `ahead` days after the day of `at`. */
function dayAt(at: number, ahead = 0): Date {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + ahead);
}

export function turnOf(routine: Routine, done: Workout[], now = Date.now()): Turn {
  const changed = Date.parse(routine.updated_at);
  if (routine.content.once) return { why: now - changed < ONCE_MS ? "once" : "other" };
  const at = Date.parse(lastOf(routine, done)?.started_at ?? "");
  const days = weekdaysOf(routine.content);
  if (days.length === 0) return { why: now - at < RECENT_MS ? "turn" : "other" };
  const planned = (ahead: number) => days.includes(dayAt(now, ahead).getDay() || 7);
  if (planned(0) && !(at >= dayAt(now).getTime())) return { why: "today", day: dayAt(now) };
  const ago = [1, 2, 3, 4, 5, 6].find((n) => planned(-n));
  // A routine changed after that day may have had other days then: it was not skipped.
  if (ago && !(at >= dayAt(now, -ago).getTime()) && changed < dayAt(now, 1 - ago).getTime()) return { why: "missed", day: dayAt(now, -ago) };
  return { why: "planned", day: dayAt(now, [1, 2, 3, 4, 5, 6, 7].find(planned)) };
}

/**
 * Routines in the order to do them: one made for a single workout in the last days; those of today; those skipped on
 * their day; those without days, the one done longest ago first; those planned for the next days; then those without days
 * never done or not done for four weeks, in the user's own order.
 */
export function routinesInTurn(routines: Iterable<Routine>, done: Workout[], now = Date.now()): Routine[] {
  return [...routines]
    .filter((r) => !r.deleted_at)
    .map((routine) => {
      const { why, day } = turnOf(routine, done, now);
      const last = Date.parse(lastOf(routine, done)?.started_at ?? "") || 0;
      return { routine, rank: WHY.indexOf(why), day: day?.getTime() ?? 0, last: why === "other" ? 0 : last };
    })
    .sort((a, b) => a.rank - b.rank || a.day - b.day || a.last - b.last || (a.routine.position ?? 0) - (b.routine.position ?? 0) || a.routine.name.localeCompare(b.routine.name))
    .map((x) => x.routine);
}

/** Sets per catalog muscle the routine plans, counted as in docs/stats.md. */
export function plannedMuscles(routine: Pick<Routine, "content">, exercises: Map<string, Exercise>): Record<string, number> {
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
