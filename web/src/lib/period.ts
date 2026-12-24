// SPDX-License-Identifier: AGPL-3.0-or-later
// The weeks whose muscles are shown: how many together, and how far back (docs/design.md, "Pictures"). Pure functions.

import { weeksAgo } from "./plan";

/** Weeks looked at together. */
export const SPANS = [1, 4, 12, 52] as const;
export type Span = (typeof SPANS)[number];

/** `end` is the last week of the period, counted back from this one (0). */
export interface Period {
  span: Span;
  end: number;
}

export interface WeekTotals {
  /** The Monday, as a local date: "2026-12-21". */
  start: string;
  workouts: number;
  duration_s: number;
  volume_kg: number;
  sets_per_muscle: Record<string, number>;
  cardio_sessions: number;
  cardio_duration_s: number;
  cardio_distance_m: number;
}

export type PeriodTotals = Omit<WeekTotals, "start">;

export const agoOf = (week: { start: string }, now: Date) => weeksAgo(new Date(`${week.start}T12:00:00`), now);

/** Everything done in a period. */
export function totals(weeks: WeekTotals[], period: Period, now: Date): PeriodTotals {
  const sum: PeriodTotals = { workouts: 0, duration_s: 0, volume_kg: 0, sets_per_muscle: {}, cardio_sessions: 0, cardio_duration_s: 0, cardio_distance_m: 0 };
  for (const week of weeks) {
    const ago = agoOf(week, now);
    if (ago < period.end || ago >= period.end + period.span) continue;
    for (const key of ["workouts", "duration_s", "volume_kg", "cardio_sessions", "cardio_duration_s", "cardio_distance_m"] as const) sum[key] += week[key];
    for (const [muscle, sets] of Object.entries(week.sets_per_muscle)) sum.sets_per_muscle[muscle] = (sum.sets_per_muscle[muscle] ?? 0) + sets;
  }
  return sum;
}

/** Weeks of a period that have gone by since the first training week: this one counts for its days up to today. */
export function weeksIn(period: Period, first: number, now: Date): number {
  const whole = Math.min(first, period.end + period.span - 1) - period.end + 1;
  return period.end === 0 ? whole - 1 + (((now.getDay() + 6) % 7) + 1) / 7 : whole;
}

/** Sets per muscle in a usual week of the period; of a single week, the sets themselves. */
export function setsPerWeek(weeks: WeekTotals[], period: Period, first: number, now: Date): Record<string, number> {
  const sets = totals(weeks, period, now).sets_per_muscle;
  const n = period.span === 1 ? 1 : weeksIn(period, first, now);
  return Object.fromEntries(Object.entries(sets).map(([muscle, value]) => [muscle, value / n]));
}

/** What a period is compared with: a week with the four before it, a longer one with as many weeks before it. */
export function earlier(period: Period, first: number): { end: number; weeks: number } | null {
  const end = period.end + period.span;
  if (period.span === 1) return first >= end ? { end, weeks: Math.min(4, first - end + 1) } : null;
  return first >= end + period.span - 1 ? { end, weeks: period.span } : null;
}
