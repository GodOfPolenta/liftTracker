// SPDX-License-Identifier: AGPL-3.0-or-later
// How strong a lift is among people of the same sex and body weight (docs/stats.md, "Strength level"). Pure functions.

import { ordered, setE1rm } from "./stats";
import type { Measurement, Workout, WorkoutSet } from "./types";

export type Sex = "female" | "male";

export const LEVELS = ["beginner", "novice", "intermediate", "advanced", "top"] as const;
export type Level = (typeof LEVELS)[number];

/** Estimated 1RM in kg that 25, 50, 75 and 90 people out of 100 stay below. */
type Limits = readonly [number, number, number, number];
/** One row for each 10 kg of body weight, from `from` up. */
interface Table {
  from: number;
  rows: readonly Limits[];
}

/** Whose numbers these are. The licence asks for the name beside them. */
export const SOURCE = {
  name: "GymStreak Training Data Study 2026, CC BY 4.0",
  url: "https://www.gymstreak.com/research/strength-standards",
};

const TABLES: Record<"bench" | "squat" | "deadlift" | "press", Partial<Record<Sex, Table>>> = {
  bench: {
    male: {
      from: 50,
      rows: [
        [37.9, 46.7, 62.6, 72],
        [39.7, 53.3, 69.5, 81.7],
        [45.6, 63.3, 80.4, 96],
        [50.7, 69.5, 88.7, 106.7],
        [53.3, 74, 93.3, 114],
        [53.3, 74.8, 95.1, 120],
        [54.6, 76, 100.5, 122.5],
        [57.5, 80, 103.3, 133.3],
        [57.5, 81.6, 106.3, 137.3],
      ],
    },
    female: {
      from: 50,
      rows: [
        [28.5, 35.4, 42.3, 51.7],
        [29.9, 36.7, 44.8, 54.4],
        [29.3, 36.3, 45.4, 54.6],
        [31.7, 39.3, 48.4, 57.5],
        [30.2, 39.3, 46.6, 55.6],
      ],
    },
  },
  squat: {
    male: {
      from: 60,
      rows: [
        [44.3, 66.7, 88.7, 108],
        [53.3, 77.6, 104, 124],
        [56, 81.7, 109.1, 139.3],
        [54.7, 84, 116.7, 140],
        [57, 87.7, 120, 149.3],
        [58.6, 93.7, 120, 145.5],
      ],
    },
    female: {
      from: 50,
      rows: [
        [33.3, 45.4, 63.3, 80],
        [38, 51.4, 66, 81.7],
        [33.9, 51.7, 66.7, 81.6],
        [38, 53.3, 66.7, 82.3],
        [36.9, 51.4, 70, 92.3],
      ],
    },
  },
  deadlift: {
    male: {
      from: 60,
      rows: [
        [46.7, 71.5, 101.3, 129.7],
        [53.3, 80, 113.1, 139.3],
        [53.3, 81.6, 120, 148],
        [57.5, 88.7, 124, 160],
        [62.3, 93.7, 128.3, 164.7],
        [53.3, 93.7, 132, 169.6],
      ],
    },
    female: {
      from: 50,
      rows: [
        [38, 51.4, 66.7, 82],
        [37.3, 50.7, 68.7, 89.1],
        [39.3, 51.7, 71.5, 93],
        [37, 53.3, 77.6, 100.8],
        [34.7, 53.3, 81.6, 99],
      ],
    },
  },
  // The women's press is left out: one weight band only, held up by the 20 kg of the bar.
  press: {
    male: {
      from: 60,
      rows: [
        [28.3, 34.8, 42, 53.3],
        [30.2, 39, 48.4, 56.7],
        [31.7, 40, 50.7, 60.5],
        [33.3, 40, 53.3, 66.7],
        [33.3, 46.3, 56.6, 66.2],
        [32.5, 42.7, 56.6, 69.3],
      ],
    },
  },
};

type Lift = keyof typeof TABLES;

const LIFTS: Record<string, Lift> = {
  "Barbell_Bench_Press_-_Medium_Grip": "bench",
  Barbell_Squat: "squat",
  Barbell_Full_Squat: "squat",
  Barbell_Deadlift: "deadlift",
  Standing_Military_Press: "press",
};

const BAND_KG = 10;
const WINDOW_MS = 365 * 86_400_000;
const MAX_REPS = 10;

/** The lift an exercise is compared as, or null when nobody measured it. */
export function liftOf(exercise: { source: string; source_ref?: string | null } | undefined): Lift | null {
  return (exercise?.source === "builtin" && LIFTS[exercise.source_ref ?? ""]) || null;
}

/** Whether the lift was measured for this sex at all. */
export const hasTable = (lift: Lift, sex: Sex): boolean => TABLES[lift][sex] !== undefined;

/** The four limits at a body weight, on the line between the middles of the two nearest bands; null outside the bands. */
export function limitsAt(lift: Lift, sex: Sex, bodyKg: number): Limits | null {
  const table = TABLES[lift][sex];
  if (!table || !(bodyKg >= table.from) || bodyKg >= table.from + BAND_KG * table.rows.length) return null;
  const place = Math.min(table.rows.length - 1, Math.max(0, (bodyKg - table.from) / BAND_KG - 0.5));
  const low = table.rows[Math.floor(place)]!;
  const high = table.rows[Math.ceil(place)]!;
  return low.map((kg, i) => kg + (high[i]! - kg) * (place % 1)) as unknown as Limits;
}

/** Which level, and how far through it from 0 to 1. The first begins at nothing, the last has no end. */
export function levelOf(e1rmKg: number, limits: Limits): { level: Level; within: number; nextKg: number | null } {
  const passed = limits.filter((kg) => e1rmKg >= kg).length;
  const low = passed === 0 ? 0 : limits[passed - 1]!;
  const nextKg = limits[passed] ?? null;
  return { level: LEVELS[passed]!, within: nextKg === null ? 1 : (e1rmKg - low) / (nextKg - low), nextKg };
}

/** The best set of the last twelve months, of 1 to 10 reps with the whole load written down: as those people were measured. */
export function bestSet(workouts: Iterable<Workout>, exerciseId: string, now: number): { set: WorkoutSet; e1rmKg: number } | null {
  let best: { set: WorkoutSet; e1rmKg: number } | null = null;
  for (const w of ordered(workouts)) {
    const at = Date.parse(w.started_at);
    if (!w.ended_at || w.deleted_at || !(at > now - WINDOW_MS && at <= now)) continue;
    for (const e of w.exercises) {
      if (e.exercise.id.toLowerCase() !== exerciseId.toLowerCase()) continue;
      for (const set of e.sets) {
        const e1rmKg = (set.load_mode ?? "total") === "total" && (set.reps ?? Infinity) <= MAX_REPS ? setE1rm(set) : null;
        if (e1rmKg !== null && e1rmKg > (best?.e1rmKg ?? 0)) best = { set, e1rmKg };
      }
    }
  }
  return best;
}

export interface Weighed {
  kg: number;
  at: string;
}

/** The last time the person was weighed: typed here, typed elsewhere or read from a scale. */
export function lastWeighed(typed: Iterable<Measurement>, scale: Iterable<{ start_at: string; data: { kg?: number } }>): Weighed | null {
  const all = [
    ...[...typed].filter((m) => m.kind === "body_mass" && !m.deleted_at).map((m) => ({ kg: m.value, at: m.measured_at })),
    ...[...scale].flatMap((r) => (r.data.kg ? [{ kg: r.data.kg, at: r.start_at }] : [])),
  ];
  return all.reduce<Weighed | null>((last, w) => (last && Date.parse(last.at) >= Date.parse(w.at) ? last : w), null);
}
