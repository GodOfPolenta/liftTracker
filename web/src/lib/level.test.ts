// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { bestSet, hasTable, lastWeighed, levelOf, liftOf, limitsAt } from "./level";
import type { Measurement, Workout, WorkoutSet } from "./types";

const NOW = Date.parse("2026-12-20T12:00:00Z");
const set = (load_kg: number | null, reps: number | null, more: Partial<WorkoutSet> = {}) => ({ completed: true, set_type: "normal", load_kg, load_mode: "total", reps, ...more }) as WorkoutSet;
const workout = (day: string, sets: WorkoutSet[], more: Partial<Workout> = {}) =>
  ({ id: day, started_at: `${day}T18:00:00Z`, ended_at: `${day}T19:00:00Z`, exercises: [{ exercise: { id: "bench" }, sets }], ...more }) as unknown as Workout;

test("the lifts that were measured are in the catalog, and only those have a level", () => {
  // Read and not imported: the image builds this folder without the backend beside it.
  const file = readFileSync(new URL("../../../backend/src/lifttracker_backend/catalog.json", import.meta.url), "utf8");
  const { exercises } = JSON.parse(file) as { exercises: { source: string; source_ref: string }[] };
  const found = exercises.filter((e) => liftOf(e));
  expect(found.map((e) => e.source_ref).sort()).toEqual(["Barbell_Bench_Press_-_Medium_Grip", "Barbell_Deadlift", "Barbell_Full_Squat", "Barbell_Squat", "Standing_Military_Press"]);
  expect(liftOf({ source: "builtin", source_ref: "Sumo_Deadlift" })).toBeNull();
  expect(liftOf({ source: "custom", source_ref: "Barbell_Squat" })).toBeNull();
  expect(liftOf(undefined)).toBeNull();
  expect([hasTable("press", "male"), hasTable("press", "female")]).toEqual([true, false]);
});

test("the limits are those of a band in its middle, and in between on the line", () => {
  expect(limitsAt("bench", "male", 85)).toEqual([50.7, 69.5, 88.7, 106.7]);
  expect(limitsAt("bench", "male", 90)![1]).toBeCloseTo((69.5 + 74) / 2);
  expect(limitsAt("squat", "female", 50)).toEqual([33.3, 45.4, 63.3, 80]);
  expect(limitsAt("squat", "female", 99.9)).toEqual([36.9, 51.4, 70, 92.3]);
});

test("nothing is said of a body weight that was not measured", () => {
  for (const kg of [49.9, 100, NaN]) expect(limitsAt("squat", "female", kg)).toBeNull();
  expect(limitsAt("press", "female", 65)).toBeNull();
});

test("the levels begin at their limit", () => {
  const limits = [40, 60, 80, 100] as const;
  expect(levelOf(39.9, limits).level).toBe("beginner");
  expect(levelOf(40, limits)).toEqual({ level: "novice", within: 0, nextKg: 60 });
  expect(levelOf(70, limits)).toEqual({ level: "intermediate", within: 0.5, nextKg: 80 });
  expect(levelOf(80, limits).level).toBe("advanced");
  expect(levelOf(130, limits)).toEqual({ level: "top", within: 1, nextKg: null });
});

test("the best set is one of 1 to 10 reps of the last twelve months, with the whole load", () => {
  const workouts = [
    workout("2025-12-01", [set(200, 5)]),
    workout("2026-03-01", [set(80, 10), set(90, 5), set(85, 12), set(150, 3, { set_type: "warmup" }), set(150, 3, { completed: false })]),
    workout("2026-04-01", [set(150, 3, { load_mode: "per_side" }), set(100, 1), set(null, 8)]),
    workout("2026-05-01", [set(150, 3)], { deleted_at: "2026-05-02T00:00:00Z" }),
    workout("2026-06-01", [set(150, 3)], { ended_at: null }),
  ];
  expect(bestSet(workouts, "BENCH", NOW)).toMatchObject({ set: { load_kg: 80, reps: 10 }, e1rmKg: 80 * (1 + 10 / 30) });
  expect(bestSet(workouts, "squat", NOW)).toBeNull();
});

test("the last weight counts, wherever it comes from", () => {
  const typed = (at: string, value: number, more: Partial<Measurement> = {}) => ({ id: at, kind: "body_mass", measured_at: at, value, updated_at: at, ...more }) as Measurement;
  const scale = [{ start_at: "2026-12-04T08:00:00+01:00", data: { kg: 81 } }];
  expect(lastWeighed([typed("2026-12-01T08:00:00Z", 80)], scale)?.kg).toBe(81);
  expect(lastWeighed([typed("2026-12-10T08:00:00Z", 80), typed("2026-12-11T08:00:00Z", 0.9, { kind: "waist" })], scale)?.kg).toBe(80);
  expect(lastWeighed([typed("2026-12-10T08:00:00Z", 80, { deleted_at: "2026-12-11T08:00:00Z" })], [])).toBeNull();
});
