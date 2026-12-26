// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { heldLoads } from "./held";
import { activity, exerciseSessions, periods, records, workoutStats } from "./stats";
import { round, sum } from "./round";
import examples from "./stats-examples.json";
import { overview } from "./strength";
import type { Exercise, Workout } from "./types";

// Computed by the backend (backend/tests/stats_examples.py): both sides follow docs/stats.md.
const workouts = examples.workouts as unknown as Workout[];
const exercises = new Map((examples.exercises as unknown as Exercise[]).map((e) => [e.id, e]));
const { answers } = examples;
const now = Date.parse(examples.now);
const ZONE = "Europe/Rome";

test("rounds and adds like the backend", () => {
  expect([0.25, 0.35, 2.5, 3.5, 1.005, -2.5].map((v, i) => round(v, [1, 1, 0, 0, 2, 0][i]))).toEqual([0.2, 0.3, 2, 4, 1, -2]);
  expect(sum(Array<number>(10).fill(0.1))).toBe(1);
});

test("records and the times they were beaten", () => {
  const { best, events } = records(workouts);
  expect(Object.fromEntries(best)).toEqual(answers.records);
  expect(events).toEqual(answers.events);
});

test("sessions of an exercise", () => {
  for (const [id, sessions] of Object.entries(answers.sessions)) expect(exerciseSessions(workouts, id)).toEqual(sessions);
});

test("a workout beside the ones before", () => {
  for (const [id, one] of Object.entries(answers.workouts)) expect(workoutStats(workouts, id, exercises)).toEqual(one);
  expect(workoutStats(workouts, "unknown", exercises)).toBeNull();
});

test("days and weeks", () => {
  expect(periods(workouts, exercises, "day", ZONE)).toEqual(answers.days);
  expect(periods(workouts, exercises, "week", ZONE)).toEqual(answers.weeks);
});

test("cardio per week", () => {
  expect(activity(workouts, exercises, ZONE, now)).toEqual(answers.activity);
});

test("held load", () => {
  expect(heldLoads(workouts, exercises, ZONE, now)).toEqual(answers.lifts);
});

test("consistency and strength", () => {
  for (const [weeks, one] of Object.entries(answers.progress)) expect(overview(workouts, exercises, Number(weeks), ZONE, now)).toEqual(one);
});

test("nothing logged yet", () => {
  expect(overview([], exercises, 12, ZONE, now).consistency).toMatchObject({ first_day: null, previous: null, streak_weeks: 0 });
  expect(heldLoads([], exercises, ZONE, now).exercises).toEqual([]);
  expect(activity([], exercises, ZONE, now).weeks).toHaveLength(1);
});
