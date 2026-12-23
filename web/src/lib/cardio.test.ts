// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { cardioPart, separateSessions, weightsOf } from "./cardio";
import { muscleSets } from "./muscles";
import type { Exercise, Workout } from "./types";

const exercises = new Map(
  [
    { id: "squat", category: "strength", tracking_type: "weight_reps", primary_muscles: ["quadriceps"], secondary_muscles: [] },
    { id: "walk", category: "cardio", tracking_type: "distance", primary_muscles: ["quadriceps"], secondary_muscles: [] },
    // As older imports made it.
    { id: "plain", category: "strength", tracking_type: "distance", primary_muscles: [], secondary_muscles: [] },
  ].map((e) => [e.id, e as unknown as Exercise]),
);
const workout = (day: string, ...done: [string, object][]) =>
  ({
    id: day,
    started_at: `${day}T18:00:00Z`,
    ended_at: `${day}T19:00:00Z`,
    exercises: done.map(([id, set]) => ({ id, exercise: { id }, sets: [{ completed: true, set_type: "normal", ...set }] })),
  }) as unknown as Workout;

const legs = workout("2026-12-01", ["squat", {}]);
const mixed = workout("2026-12-02", ["squat", {}], ["walk", { duration_s: 1200, distance_m: 1500, cardio_session_id: "c1" }]);
const walk = workout("2026-12-03", ["plain", { distance_m: 2800 }]);

test("a workout is weights, cardio or both", () => {
  expect(cardioPart(legs, exercises)).toBeNull();
  expect(cardioPart(mixed, exercises)).toMatchObject({ only: false, durationS: 1200, distanceM: 1500 });
  expect(cardioPart(walk, exercises)).toMatchObject({ only: true, durationS: 3600, distanceM: 2800 });
  expect(cardioPart(workout("2026-12-04"), exercises)).toBeNull();
});

test("cardio gives no sets to the muscles", () => {
  expect(muscleSets([mixed], exercises)).toEqual({ quadriceps: 1 });
  expect(weightsOf(mixed, exercises).exercises.map((e) => e.id)).toEqual(["squat"]);
});

test("a recorded session that a workout holds is not listed twice", () => {
  const session = (id: string, day: string) => ({ id, started_at: `${day}T18:10:00Z`, ended_at: `${day}T18:40:00Z` });
  const all = [session("c1", "2026-12-02"), session("c2", "2026-12-03"), session("c3", "2026-12-01"), session("c4", "2026-12-05")];
  expect(separateSessions(all, [legs, mixed, walk], exercises).map((c) => c.id)).toEqual(["c3", "c4"]);
});
