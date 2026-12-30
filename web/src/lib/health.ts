// SPDX-License-Identifier: AGPL-3.0-or-later
// Health summary from the server (docs/health-summary.md), turned into what the page shows.

export interface Trend {
  last_7: number | null;
  last_7_days: number;
  baseline: number | null;
  baseline_days: number;
  state: "below" | "usual" | "above" | "unknown";
}

export interface HealthDay {
  date: string;
  partial: boolean;
  steps: number | null;
  sleep: { asleep_min: number } | null;
  resting_hr_bpm: number | null;
  hrv_ms: number | null;
  body_mass_kg: number | null;
  body_fat_percent?: number | null;
}

export interface Activity {
  type: string;
  title: string | null;
  started_at: string;
  duration_min: number;
  distance_m: number | null;
  /** Missing on a server older than 0.22. */
  max_speed_mps?: number | null;
  heart_rate?: { avg_bpm: number | null; max_bpm: number | null } | null;
}

/** The types worth asking for; sleep, resting heart rate and HRV are shown when they arrive and never asked for. */
export type HealthType = "body_mass" | "heart_rate" | "steps";

const ASKED: readonly HealthType[] = ["body_mass", "heart_rate", "steps"];

export interface HealthSummary {
  days: HealthDay[];
  trends: Record<"steps" | "asleep_min" | "resting_hr_bpm" | "hrv_ms", Trend>;
  body_mass: { latest_kg: number; latest_date: string; change_kg_per_week: number | null } | null;
  activities: Activity[];
  missing: HealthType[];
  stale: { type: HealthType; last_at: string }[];
}

export interface Point {
  date: string;
  value: number;
}

/** Oldest first; days without a value are left out, never drawn as zero. */
export function points(days: HealthDay[], value: (day: HealthDay) => number | null | undefined): Point[] {
  const result: Point[] = [];
  for (const day of [...days].reverse()) {
    const v = value(day);
    if (v !== null && v !== undefined) result.push({ date: day.date, value: v });
  }
  return result;
}

/** Types that never arrived or stopped, in one list for the note at the end of the page. */
export function silent(summary: HealthSummary): HealthType[] {
  return [...summary.missing, ...summary.stale.map((s) => s.type)].filter((k) => ASKED.includes(k));
}

const NAMED = ["walking", "running", "running_treadmill", "hiking", "biking", "biking_stationary", "swimming_pool", "skiing", "snowboarding"] as const;
type Named = (typeof NAMED)[number];

/** The common activities have a translated name; the health store has too many types to translate all. */
export function activityKey(type: string): `activity.${Named}` | null {
  return (NAMED as readonly string[]).includes(type) ? `activity.${type as Named}` : null;
}

/** For the other ones: "rock_climbing" becomes "Rock climbing". */
export function activityName(type: string): string {
  const name = type.replaceAll("_", " ");
  return name.slice(0, 1).toUpperCase() + name.slice(1);
}
