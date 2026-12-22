// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Exercise, Routine, Workout } from "./types";
import {
  addExercise,
  addSet,
  e1rm,
  finishWorkout,
  lastPerformance,
  restState,
  startWorkout,
  summarize,
  timeline,
  toggleSet,
  updateSet,
} from "./workout";

const T0 = Date.parse("2026-12-22T18:00:00Z");
const min = (m: number) => T0 + m * 60_000;

function exercise(id: string, name: string, mode: Exercise["default_load_mode"] = "total"): Exercise {
  return {
    id,
    source: "builtin",
    name_en: name,
    equipment_kinds: ["barbell"],
    primary_muscles: [],
    secondary_muscles: [],
    tracking_type: "weight_reps",
    default_load_mode: mode,
  };
}

const squat = exercise("ex-squat", "Squat");
const curl = exercise("ex-curl", "Curl", "per_hand");
const catalog = new Map([squat, curl].map((e) => [e.id, e]));

const routine: Routine = {
  id: "r1",
  name: "Lower",
  revision: 3,
  updated_at: "2026-12-01T00:00:00Z",
  content: {
    exercises: [
      {
        key: "e1",
        exercise_id: squat.id,
        rest_s: 180,
        sets: [
          { set_type: "warmup", reps_min: 5, reps_max: 5, load_kg: 60, load_mode: "total" },
          { set_type: "normal", reps_min: 5, reps_max: 5, load_kg: 100, load_mode: "total" },
          { set_type: "normal", reps_min: 5, reps_max: 5, load_kg: 100, load_mode: "total", rest_s: 240 },
        ],
      },
      { key: "e2", exercise_id: curl.id, sets: [{ set_type: "normal", reps_min: 10, reps_max: 12 }] },
      { key: "e3", exercise_id: "missing", sets: [{ set_type: "normal" }] },
    ],
  },
};

function start(history: Workout[] = []): Workout {
  return startWorkout({ routine, exercises: catalog, history, timeZone: "Europe/Rome", name: "x", now: T0 });
}

function doAll(w: Workout): Workout {
  const [sq, cu] = w.exercises;
  w = toggleSet(w, sq!.id, sq!.sets[0]!.id, min(3));
  w = toggleSet(w, sq!.id, sq!.sets[1]!.id, min(7));
  w = toggleSet(w, sq!.id, sq!.sets[2]!.id, min(12));
  w = updateSet(w, cu!.id, cu!.sets[0]!.id, { load_kg: 12, reps: 11 }, "per_hand", min(15));
  w = toggleSet(w, cu!.id, cu!.sets[0]!.id, min(16));
  return w;
}

test("a workout started from a routine copies targets, rests and the routine revision", () => {
  const w = start();
  expect(w.name).toBe("Lower");
  expect([w.routine_id, w.routine_revision, w.ended_at]).toEqual(["r1", 3, null]);
  expect(w.exercises.map((e) => e.exercise.name)).toEqual(["Squat", "Curl"]);
  const sets = w.exercises[0]!.sets;
  expect(sets.map((s) => [s.set_type, s.load_kg, s.reps, s.rest_planned_s])).toEqual([
    ["warmup", 60, 5, 180],
    ["normal", 100, 5, 180],
    ["normal", 100, 5, 240],
  ]);
  expect(w.exercises[1]!.sets[0]).toMatchObject({ load_kg: null, load_mode: null, reps: 12, rest_planned_s: 120 });
  expect(new Set(w.exercises.flatMap((e) => e.sets.map((s) => s.id))).size).toBe(4);
});

test("ticking a set stores when it ended, and unticking clears it", () => {
  let w = start();
  const [sq] = w.exercises;
  w = toggleSet(w, sq!.id, sq!.sets[0]!.id, min(3));
  expect(w.exercises[0]!.sets[0]).toMatchObject({ completed: true, ended_at: "2026-12-22T18:03:00.000Z" });
  expect(w.updated_at).toBe("2026-12-22T18:03:00.000Z");
  w = toggleSet(w, sq!.id, sq!.sets[0]!.id, min(4));
  expect(w.exercises[0]!.sets[0]).toMatchObject({ completed: false, ended_at: null });
});

test("the rest counts down from the last completed set with its planned rest", () => {
  let w = start();
  expect(restState(w, min(1))).toBeNull();
  const [sq] = w.exercises;
  w = toggleSet(w, sq!.id, sq!.sets[1]!.id, min(7));
  expect(restState(w, min(8))).toMatchObject({ plannedS: 180, remainingS: 120 });
  expect(restState(w, min(11))!.remainingS).toBe(-60);
});

test("a load gets the exercise's load mode, and no load means no mode", () => {
  let w = start();
  const cu = w.exercises[1]!;
  w = updateSet(w, cu.id, cu.sets[0]!.id, { load_kg: 12 }, "per_hand", min(1));
  expect(w.exercises[1]!.sets[0]!.load_mode).toBe("per_hand");
  w = updateSet(w, cu.id, cu.sets[0]!.id, { load_kg: null }, "per_hand", min(2));
  expect(w.exercises[1]!.sets[0]!.load_mode).toBeNull();
});

test("finishing keeps only completed sets and the summary counts both dumbbells", () => {
  let w = doAll(start());
  w = addSet(w, w.exercises[1]!.id, min(17));
  w = finishWorkout(w, min(20));
  expect(w.exercises.map((e) => e.sets.length)).toEqual([3, 1]);
  expect(summarize(w)).toEqual({ durationS: 1200, sets: 4, volumeKg: 60 * 5 + 100 * 5 * 2 + 12 * 2 * 11, exercises: 2 });
  expect(e1rm(w.exercises[0]!.sets)).toBe(116.7);
});

test("the timeline shows the time before each set and marks changeovers", () => {
  const rows = timeline(finishWorkout(doAll(start()), min(20)));
  expect(rows.map((r) => [r.exerciseName, r.sincePreviousS, r.plannedRestS, r.changeover])).toEqual([
    ["Squat", 180, null, false],
    ["Squat", 240, 180, false],
    ["Squat", 300, 180, false],
    ["Curl", 240, 240, true],
  ]);
});

test("the next workout prefills what was done last time when the routine gives no load", () => {
  const done = finishWorkout(doAll(start()), min(20));
  expect(lastPerformance([done], curl.id).map((s) => s.load_kg)).toEqual([12]);
  const next = startWorkout({ routine, exercises: catalog, history: [done], timeZone: "Europe/Rome", name: "x", now: min(3000) });
  expect(next.exercises[1]!.sets[0]).toMatchObject({ load_kg: 12, load_mode: "per_hand", reps: 12 });
  const free = addExercise(next, squat, [done], 90, min(3001));
  expect(free.exercises[2]!.sets.map((s) => [s.load_kg, s.reps, s.rest_planned_s])).toEqual([
    [100, 5, 90],
    [100, 5, 90],
  ]);
});
