// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { expectedS, roundedS, theoryS } from "./estimate";
import type { Exercise, Routine, RoutineExercise, Workout } from "./types";
import { finishWorkout, startWorkout } from "./workout";

const exercise = (id: string, tracking_type = "weight_reps") =>
  ({ id, source: "builtin", name_en: id, equipment_kinds: [], primary_muscles: [], secondary_muscles: [], tracking_type, default_load_mode: "total" }) as Exercise;
const exercises = new Map([exercise("squat"), exercise("row"), exercise("plank", "duration"), { ...exercise("walk", "distance"), category: "cardio" } as Exercise].map((e) => [e.id, e]));
const T0 = Date.parse("2026-12-01T18:00:00Z");

const item = (exercise_id: string, sets: number, more: Partial<RoutineExercise> = {}): RoutineExercise => ({
  key: exercise_id,
  exercise_id,
  rest_s: 120,
  sets: Array.from({ length: sets }, () => ({ set_type: "normal" as const, reps_min: 10, reps_max: 10 })),
  ...more,
});
const routine = (...items: RoutineExercise[]): Routine => ({ id: "r", name: "R", revision: 1, updated_at: "2026-12-01T00:00:00Z", content: { exercises: items } });

/** The routine done from start to end in so many seconds. */
function done(r: Routine, seconds: number, more: Partial<Workout> = {}): Workout {
  const w = startWorkout({ routine: r, exercises, history: [], timeZone: "UTC", name: "x", now: T0 });
  const ticked = { ...w, exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, completed: true })) })) };
  return { ...finishWorkout(ticked, T0 + seconds * 1000), ...more };
}

const squats = routine(item("squat", 3));
// 2 min to set up, 3 sets of 40 + 30 s, two rests of 2 min.
const THEORY = 120 + 3 * 70 + 2 * 120;

test("without a past the estimate is sets, rests and setting up", () => {
  expect(expectedS(squats, [], { exercises })).toBe(THEORY);
  expect(expectedS(routine(), [], { exercises })).toBeNull();
  // In a superset only the end of the round rests; a held set lasts its own time.
  const pair = routine(item("squat", 2, { rest_s: 0, superset_group: 1 }), item("plank", 2, { rest_s: 90, superset_group: 1, sets: [{ set_type: "normal", duration_s: 45 }, { set_type: "normal", duration_s: 45 }] }));
  expect(expectedS(pair, [], { exercises })).toBe(2 * 120 + 2 * 70 + 2 * 75 + 90);
  // Held on each side it takes twice its time.
  const sides = new Map(exercises).set("plank", { ...exercises.get("plank")!, unilateral: true });
  expect(expectedS(pair, [], { exercises: sides })).toBe(2 * 120 + 2 * 70 + 2 * 120 + 90);
});

test("the last times correct it, and one odd day changes little", () => {
  const usual = done(squats, THEORY * 1.2);
  expect(expectedS(squats, [usual], { exercises })).toBeCloseTo(THEORY * 1.1);
  const often = [done(squats, THEORY * 9), usual, usual, usual];
  expect(expectedS(squats, often, { exercises })).toBeCloseTo(THEORY * 1.16);
  // Only the last four count, and never those of another routine or without known rests.
  expect(expectedS(squats, [usual, usual, usual, usual, done(squats, 1)], { exercises })).toBeCloseTo(THEORY * 1.16);
  const imported = { ...usual, exercises: usual.exercises.map((e) => ({ ...e, sets: e.sets.map(({ rest_planned_s: _, ...s }) => s) })) };
  expect(expectedS(squats, [{ ...usual, routine_id: "other" }, imported], { exercises })).toBe(THEORY);
});

test("a longer routine keeps the pace, not the minutes, and pauses do not count", () => {
  const longer = routine(item("squat", 3), item("row", 3));
  const paused = done(squats, THEORY * 1.2 + 3600, { pauses: [{ started_at: new Date(T0 + 60_000).toISOString(), ended_at: new Date(T0 + 3_660_000).toISOString() }] });
  const theory = theoryS(startWorkout({ routine: longer, exercises, history: [], timeZone: "UTC", name: "x" }));
  expect(expectedS(longer, [paused], { exercises })).toBeCloseTo(theory * 1.1);
});

test("it is told to the nearest five minutes", () => {
  expect([20, 3700, 3800].map(roundedS)).toEqual([300, 3600, 3900]);
});

test("cardio without a planned time lasts as the last time, or is not guessed", () => {
  const walk = routine(item("walk", 1, { sets: [{ set_type: "normal" }] }));
  expect(expectedS(walk, [], { exercises })).toBeNull();
  const before = done(walk, 2550);
  before.exercises[0]!.sets[0]!.duration_s = 2400;
  expect(expectedS(walk, [before], { exercises })).toBeCloseTo(2550);
});
