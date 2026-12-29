// SPDX-License-Identifier: AGPL-3.0-or-later
// Heart rate of a workout: samples of the watch in (docs/watch-protocol.md), statistics of the server
// (docs/stats.md) ready for the charts. Pure functions.

import { nowIso } from "./ids";
import type { HeartRate, Workout } from "./types";

export type HeartSample = [unixS: number, bpm: number];

export interface WatchHeart {
  watch: string;
  workout: string;
  samples: HeartSample[];
}

const MAX_SAMPLES = 20_000;

/** Reads a heart rate message of the watch; null when it is not one. */
export function parseWatchHeart(json: string): WatchHeart | null {
  try {
    const m = JSON.parse(json) as { schema?: string; watch?: unknown; workout?: unknown; samples?: unknown };
    if (m.schema !== "lifttracker.watch-heart/1" || typeof m.watch !== "string" || typeof m.workout !== "string") return null;
    if (!Array.isArray(m.samples) || m.samples.length === 0) return null;
    const ok = (m.samples as unknown[]).every(
      (s, i, all) =>
        Array.isArray(s) &&
        s.length === 2 &&
        s.every((v) => typeof v === "number" && Number.isFinite(v)) &&
        s[1] > 0 &&
        s[1] < 300 &&
        (i === 0 || s[0] > (all[i - 1] as HeartSample)[0]),
    );
    return ok ? { watch: m.watch, workout: m.workout, samples: m.samples as HeartSample[] } : null;
  } catch {
    return null;
  }
}

function absolute(heart: HeartRate | null | undefined): Map<number, number> {
  const start = heart ? Date.parse(heart.started_at) / 1000 : 0;
  return new Map(heart?.t_s.map((t, i) => [start + t, heart.bpm[i]!]));
}

/** Adds samples to the workout, skipping the times it already has; the same object when none is new. */
export function addHeart(w: Workout, samples: HeartSample[], now = Date.now()): Workout {
  const all = absolute(w.heart_rate);
  const before = all.size;
  for (const [t, bpm] of samples) if (!all.has(t) && all.size < MAX_SAMPLES) all.set(t, bpm);
  if (all.size === before) return w;
  const rows = [...all].sort((a, b) => a[0] - b[0]);
  const start = rows[0]![0];
  return {
    ...w,
    heart_rate: { source: "watch", started_at: nowIso(start * 1000), t_s: rows.map(([t]) => t - start), bpm: rows.map(([, bpm]) => bpm) },
    updated_at: nowIso(now),
  };
}

export interface WorkoutHeart {
  source: string;
  /** Share of the workout with readings, 0 to 1; null when it cannot be told. Missing from a server older than the app. */
  coverage?: number | null;
  enough?: boolean;
  avg_bpm: number;
  max_bpm: number;
  min_bpm: number;
  recovery_bpm: number | null;
  sets: { exercise: string | null; set: number; warmup: boolean; ended_at: string; peak_bpm: number; low_bpm: number | null; recovery_bpm: number | null }[];
  per_exercise: { exercise: string | null; sets: number; avg_bpm: number; peak_bpm: number; recovery_bpm: number | null }[];
  series: { t_s: number[]; bpm: number[] };
}

/** For each set, the index of the chart point nearest to its end. */
export function setMarks(heart: WorkoutHeart, startedAt: string): number[] {
  const start = Date.parse(startedAt) / 1000;
  const times = heart.series.t_s;
  if (times.length === 0) return [];
  const marks = heart.sets.map((s) => {
    const end = Date.parse(s.ended_at) / 1000 - start;
    return times.reduce((best, t, i) => (Math.abs(t - end) < Math.abs(times[best]! - end) ? i : best), 0);
  });
  return [...new Set(marks)];
}

export const LEFT_OUT = ["short", "no_heart_rate", "no_effort", "uneven", "gaps", "lost", "not_recorded"] as const;

/** Sessions alike, oldest first, each brought to the effort of the last one (docs/stats.md, "Cardio fitness"). */
export interface CardioGroup {
  activity: "walk" | "run" | "bike" | "elliptical" | "rower" | "climber";
  after_weights: boolean;
  speed_mps: number | null;
  incline_percent: number | null;
  power_w: number | null;
  cadence_per_min: number | null;
  resistance: number | null;
  sessions: { session_id: string; started_at: string; avg_bpm: number; same_effort_bpm: number }[];
  compared: number;
  change_bpm: number | null;
}

export interface CardioFitness {
  compared: number;
  needed: number;
  change_bpm: number | null;
  /** Null until there are enough sessions to be sure. */
  changed: boolean | null;
  groups: CardioGroup[];
  left_out: { session_id: string | null; name: string; started_at: string; reason: (typeof LEFT_OUT)[number] }[];
}

export interface HeartTrend {
  workouts: { workout_id: string; name: string; started_at: string; avg_bpm: number; max_bpm: number; recovery_bpm: number | null }[];
  cardio: { session_id: string | null; name: string; started_at: string; avg_bpm: number; max_bpm: number | null; after_weights?: boolean }[];
  /** Missing from a server older than the app. */
  cardio_fitness?: CardioFitness;
  resting: { date: string; bpm: number }[];
  vo2_max: { date: string; ml_per_kg_min: number }[];
}

/** How the last values compare with the first ones, in percent; null with fewer than `least` values. */
export function change(values: number[], least = 4): number | null {
  if (values.length < least) return null;
  const n = Math.min(3, Math.floor(values.length / 2));
  const mean = (list: number[]) => list.reduce((sum, v) => sum + v, 0) / list.length;
  const first = mean(values.slice(0, n));
  return first === 0 ? null : Math.round((mean(values.slice(-n)) / first - 1) * 100);
}
