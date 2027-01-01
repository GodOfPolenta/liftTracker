// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, test } from "vitest";
import type { Exercise, Routine, Workout } from "./types";
import {
  addExercise,
  newSet,
  setsInOrder,
  setNumber,
  cancelTimer,
  addSet,
  addWarmups,
  leaveSuperset,
  setRest,
  setNote,
  plannedRest,
  makeSuperset,
  doNow,
  replaceExercise,
  adjustRest,
  nextSet,
  pauseWorkout,
  resumeWorkout,
  warmupRamp,
  e1rm,
  finishWorkout,
  followersOf,
  lastPerformance,
  lighterLoad,
  restState,
  runningSet,
  setLoadMode,
  setSided,
  setVolumeKg,
  sided,
  startTimer,
  startWorkout,
  stopTimer,
  summarize,
  timeline,
  takeLighter,
  toggleSet,
  totalLoadKg,
  totalReps,
  undoLighter,
  updateSet, holdGoal, sideToHold, sidedTime, setSidedTime,
} from "./workout";
import { exerciseSessions } from "./stats";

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

test("only the last warm-up is rested like a working set, unless the routine says otherwise", () => {
  const rests = (...exercises: { warmups: (number | null)[]; group?: number }[]) =>
    startWorkout({
      routine: {
        ...routine,
        content: {
          exercises: exercises.map((e, i) => ({
            key: `e${i}`,
            exercise_id: i ? curl.id : squat.id,
            rest_s: 180,
            superset_group: e.group ?? null,
            sets: [...e.warmups.map((rest_s) => ({ set_type: "warmup" as const, rest_s })), { set_type: "normal" as const }],
          })),
        },
      },
      exercises: catalog,
      history: [],
      timeZone: "Europe/Rome",
      name: "x",
      now: T0,
    }).exercises.map((e) => e.sets.map((s) => s.rest_planned_s));
  expect(rests({ warmups: [null, null, null] })).toEqual([[60, 60, 180, 180]]);
  expect(rests({ warmups: [null, 90] })).toEqual([[60, 90, 180]]);
  // In a superset the warm-ups of both come first.
  expect(rests({ warmups: [null, null], group: 1 }, { warmups: [null, null], group: 1 })).toEqual([[60, 60, 180], [60, 180, 180]]);
  expect(rests({ warmups: [null, null], group: 1 }, { warmups: [], group: 1 })).toEqual([[60, 180, 180], [180]]);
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
  expect(summarize(w)).toEqual({ durationS: 1200, sets: 3, volumeKg: 100 * 5 * 2 + 12 * 2 * 11, warmupKg: 300, exercises: 2 });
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
  expect(rows.map((r) => [r.number, r.warmup])).toEqual([
    [1, true],
    [1, false],
    [2, false],
    [1, false],
  ]);
});

test("the next workout prefills what was done last time when the routine gives no load", () => {
  const done = finishWorkout(doAll(start()), min(20));
  expect(lastPerformance([done], curl.id).map((s) => s.load_kg)).toEqual([12]);
  const next = startWorkout({ routine, exercises: catalog, history: [done], timeZone: "Europe/Rome", name: "x", now: min(3000) });
  expect(next.exercises[1]!.sets[0]).toMatchObject({ load_kg: 12, load_mode: "per_hand", reps: 11 });
  const free = addExercise(next, squat, [done], 90, min(3001));
  expect(free.exercises[2]!.sets.map((s) => [s.load_kg, s.reps, s.rest_planned_s])).toEqual([
    [100, 5, 90],
    [100, 5, 90],
  ]);
});

test("a range starts from the first set of last time with the same load, kept inside it", () => {
  const plan = (load: number, reps_min: number, reps_max: number) => ({
    ...routine,
    content: { exercises: [{ key: "e1", exercise_id: squat.id, sets: [1, 2].map(() => ({ set_type: "normal" as const, reps_min, reps_max, load_kg: load, load_mode: "total" as const })) }] },
  });
  const begin = (r: typeof routine, history: Workout[], at: number) => startWorkout({ routine: r, exercises: catalog, history, timeZone: "Europe/Rome", name: "x", now: at });
  let w = begin(plan(100, 8, 12), [], T0);
  const e = w.exercises[0]!;
  expect(e.sets.map((s) => s.reps)).toEqual([12, 12]);
  w = updateSet(w, e.id, e.sets[0]!.id, { reps: 9 }, "total", min(1));
  // The later set had the same load and reps: it follows.
  expect(w.exercises[0]!.sets.map((s) => s.reps)).toEqual([9, 9]);
  w = toggleSet(w, e.id, e.sets[0]!.id, min(2));
  w = updateSet(w, e.id, e.sets[1]!.id, { reps: 7 }, "total", min(3));
  w = finishWorkout(toggleSet(w, e.id, e.sets[1]!.id, min(4)), min(20));
  const next = (load: number, low: number, high: number) => begin(plan(load, low, high), [w], min(3000)).exercises[0]!.sets.map((s) => s.reps);
  expect(next(100, 8, 12)).toEqual([9, 9]);
  expect(next(100, 10, 12)).toEqual([10, 10]);
  expect(next(100, 5, 8)).toEqual([8, 8]);
  expect(next(105, 8, 12)).toEqual([12, 12]);
  expect(next(100, 5, 5)).toEqual([5, 5]);
});

const BAR_LOADS = [20, 22.5, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100];

test("a correction to a set follows down the sets still to do, not the ones already done", () => {
  let w = start();
  const sq = w.exercises[0]!;
  w = toggleSet(w, sq.id, sq.sets[0]!.id, min(1));
  w = updateSet(w, sq.id, sq.sets[1]!.id, { load_kg: 105 }, "total", min(2));
  expect(w.exercises[0]!.sets.map((s) => s.load_kg)).toEqual([60, 105, 105]);
});

test("corrected reps go down to the sets that had the same, the first ones typed fill the sets that have none", () => {
  let w = start();
  const id = w.exercises[0]!.id;
  const [, a, b] = w.exercises[0]!.sets.map((s) => s.id);
  w = updateSet(w, id, a!, { reps: 4 }, "total", min(1));
  expect(w.exercises[0]!.sets.map((s) => s.reps)).toEqual([5, 4, 4]);
  w = updateSet(w, id, b!, { reps: null }, "total", min(2));
  w = updateSet(w, id, a!, { reps: null }, "total", min(2));
  // Typed one digit at a time.
  let followers = followersOf(w, id, a!);
  for (const reps of [1, 12]) {
    followers = followersOf(w, id, a!, followers);
    w = updateSet(w, id, a!, { reps }, "total", min(3), followers);
  }
  expect(w.exercises[0]!.sets.map((s) => s.reps)).toEqual([5, 12, 12]);
  w = updateSet(w, id, a!, { reps: 10 }, "total", min(4));
  expect(w.exercises[0]!.sets.map((s) => s.reps)).toEqual([5, 10, 10]);
});

test("the last set done passes on its correction, a warm-up and a set with others done after it do not", () => {
  const reps = (x: Workout) => x.exercises[0]!.sets.map((s) => s.reps);
  let w = start();
  const { id, sets } = w.exercises[0]!;
  const [a, b, c] = sets.map((s) => s.id);
  w = updateSet(w, id, a!, { set_type: "warmup" }, "total", min(1));
  expect(reps(updateSet(w, id, a!, { reps: 3 }, "total", min(1)))).toEqual([3, 5, 5]);
  w = toggleSet(toggleSet(w, id, a!, min(1)), id, b!, min(3));
  // Ticked first, corrected after: the goal of the plan stays.
  w = updateSet(w, id, b!, { reps: 4 }, "total", min(4));
  expect(reps(w)).toEqual([5, 4, 4]);
  expect(w.exercises[0]!.sets[2]!.planned).toEqual(sets[2]!.planned);
  // The next was corrected by hand: it no longer follows.
  expect(reps(updateSet(updateSet(w, id, c!, { reps: 6 }, "total", min(5)), id, b!, { reps: 3 }, "total", min(6)))).toEqual([5, 3, 6]);
  w = addSet(toggleSet(w, id, c!, min(7)), id, min(8));
  expect(reps(updateSet(w, id, b!, { reps: 2 }, "total", min(9)))).toEqual([5, 2, 4, 4]);
});

test("a value that passes by another set's own value does not attach that set", () => {
  let w = start();
  const [, a, b] = w.exercises[0]!.sets.map((s) => s.id);
  const id = w.exercises[0]!.id;
  w = updateSet(w, id, b!, { load_kg: 90 }, "total", min(1));
  let followers = followersOf(w, id, a!);
  for (const load_kg of [90, 80]) {
    followers = followersOf(w, id, a!, followers);
    w = updateSet(w, id, a!, { load_kg }, "total", min(2), followers);
  }
  expect(w.exercises[0]!.sets.map((s) => s.load_kg)).toEqual([60, 80, 90]);
});

test("an exercise begun before its turn is finished before going back to the skipped one", () => {
  let w = start();
  const [sq, cu] = w.exercises;
  w = addSet(w, cu!.id, min(0));
  w = toggleSet(w, cu!.id, w.exercises[1]!.sets[0]!.id, min(1));
  expect(nextSet(w)).toMatchObject({ exercise: { id: cu!.id }, set: { position: 2 } });
  w = toggleSet(w, cu!.id, w.exercises[1]!.sets[1]!.id, min(2));
  expect(nextSet(w)).toMatchObject({ exercise: { id: sq!.id }, set: { position: 1 } });
});

test("a workout reopened to be corrected keeps the end it had", () => {
  let w = start();
  w = toggleSet(w, w.exercises[0]!.id, w.exercises[0]!.sets[0]!.id, min(1));
  expect(finishWorkout(w, min(99), "2026-12-01T10:00:00Z").ended_at).toBe("2026-12-01T10:00:00Z");
});

test("warm-up ramps use loads the gym can make, rising and below the working load", () => {
  expect(warmupRamp(100, BAR_LOADS)).toEqual([
    { load_kg: 40, reps: 8 },
    { load_kg: 60, reps: 5 },
    { load_kg: 80, reps: 3 },
  ]);
  expect(warmupRamp(25, BAR_LOADS)).toEqual([{ load_kg: 20, reps: 8 }]);
  expect(warmupRamp(20, BAR_LOADS)).toEqual([]);
  expect(warmupRamp(50, [], 2)).toEqual([
    { load_kg: 25, reps: 8 },
    { load_kg: 37.5, reps: 3 },
  ]);
});

test("warm-ups are added once before the working sets, with a short rest between them", () => {
  let w = start();
  const cu = w.exercises[1]!;
  expect(addWarmups(w, cu.id, []).exercises).toEqual(w.exercises);
  w = updateSet(w, cu.id, cu.sets[0]!.id, { load_kg: 20 }, "per_hand", min(1));
  w = addWarmups(w, cu.id, [4, 8, 12, 16, 20], min(2));
  const sets = w.exercises[1]!.sets;
  expect(sets.map((s) => [s.set_type, s.load_kg, s.position])).toEqual([
    ["warmup", 8, 1],
    ["warmup", 12, 2],
    ["warmup", 16, 3],
    ["normal", 20, 4],
  ]);
  expect(sets.map((s) => s.rest_planned_s)).toEqual([60, 60, 120, 120]);
  expect(sets[0]!.load_mode).toBe("per_hand");
  expect(addWarmups(w, cu.id, [4, 8], min(3)).exercises[1]!.sets).toHaveLength(4);
});

test("planned warm-ups without a load are aimed at the first working set", () => {
  const planned: Routine = {
    ...routine,
    content: {
      exercises: [
        {
          key: "e1",
          exercise_id: squat.id,
          sets: [
            { set_type: "warmup" },
            { set_type: "warmup", reps_min: 2, reps_max: 2 },
            { set_type: "normal", reps_min: 5, reps_max: 5, load_kg: 100, load_mode: "total" },
          ],
        },
      ],
    },
  };
  const w = startWorkout({ routine: planned, exercises: catalog, history: [], loadsFor: () => BAR_LOADS, timeZone: "UTC", name: "x", now: T0 });
  expect(w.exercises[0]!.sets.map((s) => [s.load_kg, s.reps, s.rest_planned_s])).toEqual([
    [50, 8, 60],
    [75, 2, 120],
    [100, 5, 120],
  ]);
});

test("a superset is done round by round and rests only after the round", () => {
  let w = start();
  const [sq, cu] = w.exercises;
  w = addSet(w, cu!.id, min(0));
  expect(nextSet(w)).toMatchObject({ exercise: { id: sq!.id }, set: { position: 1 } });
  w = makeSuperset(w, w.exercises.slice(0, 2).map((e) => e.id), min(0));
  expect(w.exercises.map((e) => e.superset_group)).toEqual([1, 1]);
  // The warm-up comes before the rounds, with its own rest.
  w = toggleSet(w, sq!.id, sq!.sets[0]!.id, min(0));
  expect(nextSet(w)).toMatchObject({ exercise: { id: sq!.id }, set: { position: 2 } });
  expect(restState(w, min(0))!.changeover).toBe(false);
  w = toggleSet(w, sq!.id, sq!.sets[1]!.id, min(1));
  expect(nextSet(w)).toMatchObject({ exercise: { id: cu!.id }, set: { position: 1 } });
  expect(restState(w, min(1))).toMatchObject({ changeover: true, plannedS: 0 });
  w = toggleSet(w, cu!.id, cu!.sets[0]!.id, min(2));
  expect(nextSet(w)).toMatchObject({ exercise: { id: sq!.id }, set: { position: 3 } });
  expect(restState(w, min(2))).toMatchObject({ changeover: false, plannedS: 120 });
  w = adjustRest(w, 15, min(2));
  expect(restState(w, min(2))!.plannedS).toBe(135);
  // The number of the watches: a second begun counts whole, and it is over at the end, not before.
  const left = (ms: number) => restState(w, min(2) + ms)!.remainingS;
  expect([-300, 0, 1, 999, 1000, 1001, 134_999, 135_000, 135_999, 136_000].map(left)).toEqual([135, 135, 135, 135, 134, 134, 1, 0, 0, -1]);
  // Over by 3 s it gives 12 more; over by much more it still gives 15 from now.
  const over = (s: number) => min(2) + (135 + s) * 1000;
  expect(restState(adjustRest(w, 15, over(3)), over(3))!.remainingS).toBe(12);
  expect(restState(adjustRest(w, 15, over(40)), over(40))!.remainingS).toBe(15);
  w = leaveSuperset(w, sq!.id, min(3));
  // Nobody is left in a superset alone.
  expect(w.exercises.map((e) => e.superset_group)).toEqual([null, null]);
  for (const e of w.exercises) for (const s of e.sets) if (!s.completed) w = toggleSet(w, e.id, s.id, min(5));
  expect(nextSet(w)).toBeNull();
});

/** Two exercises in turns: a warm-up and `a` sets of the first, `b` sets of the second. */
function pair(restA: number | null, restB: number | null, a = 2, b = 2): Workout {
  const work = (n: number) => Array.from({ length: n }, () => ({ set_type: "normal" as const, reps_min: 8, reps_max: 8 }));
  const exercises = [
    { key: "e1", exercise_id: squat.id, superset_group: 1, rest_s: restA, sets: [{ set_type: "warmup" as const }, ...work(a)] },
    { key: "e2", exercise_id: curl.id, superset_group: 1, rest_s: restB, sets: work(b) },
  ];
  return startWorkout({ routine: { ...routine, content: { exercises } }, exercises: catalog, history: [], timeZone: "UTC", name: "x", now: T0 });
}

/** The rest after each set, done in order. */
function restsOf(w: Workout): [number, boolean][] {
  const rests: [number, boolean][] = [];
  for (let m = 1, next = nextSet(w); next; m++, next = nextSet(w)) {
    w = toggleSet(w, next.exercise.id, next.set.id, min(m));
    const { plannedS, changeover } = restState(w, min(m))!;
    rests.push([plannedS, changeover]);
  }
  return rests;
}

test("a superset made half way goes in rounds with the sets left", () => {
  let w = pair(0, 90, 4, 3);
  const [a, b] = w.exercises.map((e) => e.id) as [string, string];
  w = leaveSuperset(w, a, min(0));
  for (let m = 1; m <= 3; m++) w = toggleSet(w, a, nextSet(w)!.set.id, min(m));
  w = makeSuperset(w, [a, b], min(4));
  const left = (x: Workout) => setsInOrder(x).filter((n) => !n.set.completed).map((n) => `${n.exercise.id === a ? "a" : "b"}${setNumber(n.exercise, n.set)}`);
  expect(left(w)).toEqual(["a3", "b1", "a4", "b2", "b3"]);
  w = toggleSet(w, a, nextSet(w)!.set.id, min(5));
  expect(restState(w, min(5))!.changeover).toBe(true);
  expect(left(w)).toEqual(["b1", "a4", "b2", "b3"]);
  // Half way through a round, a third one joins it.
  let c = addExercise(w, curl, [], 60, min(5));
  const third = c.exercises.at(-1)!.id;
  c = makeSuperset(c, [a, b, third], min(6));
  expect(nextSet(c)!.exercise.id).toBe(b);
  expect(setsInOrder(c).filter((n) => !n.set.completed)[1]!.exercise.id).toBe(third);
  // Alone again it has no memory of it, nor has the finished workout.
  expect(leaveSuperset(w, b, min(6)).exercises.some((e) => "before_group" in e)).toBe(false);
  expect(finishWorkout(w, min(7)).exercises.some((e) => "before_group" in e)).toBe(false);
});

test("the rest of an exercise is changed for the sets left and for the one that runs", () => {
  let w = pair(0, 90, 3, 3);
  const [a, b] = w.exercises.map((e) => e.id) as [string, string];
  // The round: the warm-up before it is rested as long.
  w = setRest(w, b, 150, false, min(0));
  expect(restsOf(w).slice(0, 3)).toEqual([[150, false], [0, true], [150, false]]);
  for (let m = 1; m <= 3; m++) w = toggleSet(w, nextSet(w)!.exercise.id, nextSet(w)!.set.id, min(m));
  w = setRest(w, b, 60, false, min(3));
  expect(restState(w, min(3))!.plannedS).toBe(60);
  // One that is over is history.
  const over = setRest(w, a, 30, false, min(9));
  expect(over.exercises[0]!.sets.map((s) => s.rest_planned_s)).toEqual([150, 0, 30, 30]);
  expect(plannedRest(over.exercises[0]!)).toBe(30);
  expect(plannedRest(over.exercises[0]!, true)).toBeNull();
});

test("a rest planned inside a superset is taken, and the warm-up has the full one", () => {
  expect(restsOf(pair(75, 120))).toEqual([[120, false], [75, false], [120, false], [75, false], [120, false]]);
  const straight = [[90, false], [0, true], [90, false], [0, true], [90, false]];
  expect(restsOf(pair(0, 90))).toEqual(straight);
  expect(restsOf(pair(null, 90))).toEqual(straight);
});

test("a round cut short by the exercise with fewer sets still ends with the rest of the round", () => {
  expect(restsOf(pair(0, 90, 3, 2)).at(-1)).toEqual([90, false]);
  // Once it runs it can be shortened like any other.
  let w = pair(0, 90, 2, 1);
  for (let m = 1, next = nextSet(w); next; m++, next = nextSet(w)) w = toggleSet(w, next.exercise.id, next.set.id, min(m));
  expect(restState(adjustRest(w, -15), min(4))!.plannedS).toBe(75);
});

const loose = addExercise(startWorkout({ exercises: catalog, history: [], timeZone: "UTC", name: "x", now: T0 }), curl, [], 90, T0);
const looseId = loose.exercises[0]!.id;
const looseSet = loose.exercises[0]!.sets[0]!.id;

test("a load keeps its number when its meaning changes to per hand", () => {
  let w = updateSet(loose, looseId, looseSet, { load_kg: 12, reps: 10 }, "total", T0 + 1);
  w = setLoadMode(w, looseId, "per_hand", T0 + 2);
  const s = w.exercises[0]!.sets[0]!;
  expect([s.load_kg, s.load_mode, totalLoadKg(s)]).toEqual([12, "per_hand", 24]);
  expect(setVolumeKg({ ...s, completed: true })).toBe(240);
});

test("reps per side count both sides once each", () => {
  let w = updateSet(loose, looseId, looseSet, { load_kg: 12, reps: 10 }, "per_hand", T0 + 1);
  w = setSided(w, looseId, true, T0 + 2);
  w = updateSet(w, looseId, looseSet, { reps: 8 }, "per_hand", T0 + 3);
  const s = w.exercises[0]!.sets[0]!;
  expect([s.reps, s.reps_left, s.reps_right, totalReps(s)]).toEqual([8, 8, 8, 16]);
  expect(setVolumeKg({ ...s, completed: true })).toBe(12 * 16);
  expect(sided(addSet(w, looseId, T0 + 4).exercises[0]!.sets.at(-1))).toBe(true);
  expect(sided(setSided(w, looseId, false, T0 + 5).exercises[0]!.sets[0])).toBe(false);
});

test("the sessions of an exercise are built from the workouts on the device, without warm-ups or deleted workouts", () => {
  let w = updateSet(loose, looseId, looseSet, { load_kg: 20, reps: 10 }, "total", T0 + 1);
  w = finishWorkout(toggleSet(w, looseId, looseSet, min(1)), min(2));
  const [one] = exerciseSessions([w, loose], curl.id);
  expect(one).toMatchObject({ workout_id: w.id, sets: 1, reps: 10, max_load_kg: 20, volume_kg: 200 });
  expect(exerciseSessions([{ ...w, deleted_at: w.updated_at }], curl.id)).toEqual([]);
});

test("reps planned for an exercise done by time stay out of its sets", () => {
  const plank: Exercise = { ...exercise("ex-plank", "Plank"), tracking_type: "duration" };
  const plan = { ...routine, content: { exercises: [{ key: "e1", exercise_id: plank.id, sets: [{ set_type: "normal" as const, reps_min: 8, reps_max: 10, duration_s: 30 }] }] } };
  const w = startWorkout({ routine: plan, exercises: new Map([[plank.id, plank]]), history: [], timeZone: "UTC", name: "", now: T0 });
  expect(w.exercises[0]!.sets[0]).toMatchObject({ reps: null, duration_s: 30 });
});

const press: Exercise = { ...exercise("ex-press", "Leg press"), equipment_kinds: ["machine"] };

test("an exercise asked for comes first until it is done, then the workout goes back to where it was", () => {
  let w = start();
  const [first, second] = [w.exercises[0]!, w.exercises[1]!];
  w = toggleSet(w, first.id, first.sets[0]!.id, min(1));
  w = doNow(w, second.id, min(2));
  expect(nextSet(w)!.exercise.id).toBe(second.id);
  for (const s of second.sets) w = toggleSet(w, second.id, s.id, min(3));
  expect(nextSet(w)!.exercise.id).toBe(first.id);
  expect(finishWorkout(w, min(9))).not.toHaveProperty("now_id");
});

test("a set done elsewhere ends the request", () => {
  let w = start();
  const [first, second] = [w.exercises[0]!, w.exercises[1]!];
  w = doNow(w, second.id, min(1));
  w = toggleSet(w, first.id, first.sets[0]!.id, min(2));
  expect(nextSet(w)!.exercise.id).toBe(first.id);
});

test("a replaced exercise keeps its place, the sets left and their goal, not the loads", () => {
  let w = start();
  const old = w.exercises[0]!;
  const work = old.sets.filter((s) => s.set_type !== "warmup");
  const untouched = replaceExercise(w, old.id, press, [], min(1));
  expect(untouched.exercises.map((e) => e.exercise.id)).toEqual([press.id, ...w.exercises.slice(1).map((e) => e.exercise.id)]);
  expect(untouched.exercises[0]!.sets).toHaveLength(work.length);
  expect(untouched.exercises[0]!.sets[0]).toMatchObject({ load_kg: null, completed: false, planned: { reps_max: work[0]!.planned!.reps_max } });
  w = toggleSet(w, old.id, work[0]!.id, min(1));
  w = replaceExercise(w, old.id, press, [], min(2));
  expect(w.exercises.slice(0, 2).map((e) => [e.exercise.id, e.sets.length])).toEqual([[old.exercise.id, 1], [press.id, Math.max(1, work.length - 1)]]);
  expect(nextSet(w)!.exercise.exercise.id).toBe(press.id);
});

test("a set held for a time is started and stopped, and the rest waits meanwhile", () => {
  const plank: Exercise = { ...exercise("ex-plank", "Plank"), tracking_type: "duration", category: "strength" };
  const plan = { ...routine, content: { exercises: [{ key: "e1", exercise_id: plank.id, rest_s: 60, sets: [30, 30].map((duration_s) => ({ set_type: "normal" as const, duration_s })) }] } };
  let w = startWorkout({ routine: plan, exercises: new Map([[plank.id, plank]]), history: [], timeZone: "Europe/Rome", name: "x", now: T0 });
  const e = w.exercises[0]!;
  const [a, b] = e.sets.map((s) => s.id) as [string, string];
  expect(startTimer(w, e.id, b, T0)).toBe(w);

  w = startTimer(w, e.id, a, T0 + 5_000, T0);
  expect(runningSet(w)!.set.id).toBe(a);
  expect(startTimer(w, e.id, a, T0 + 9_000)).toBe(w);
  expect(runningSet(stopTimer(w, T0 + 5_900))).toBeNull();
  expect(stopTimer(w, T0 + 5_900).exercises[0]!.sets[0]).toMatchObject({ completed: false, duration_s: 30 });

  w = stopTimer(w, T0 + 46_900);
  expect(w.exercises[0]!.sets[0]).toMatchObject({ completed: true, duration_s: 41 });
  expect(w.exercises[0]!.sets[1]).toMatchObject({ completed: false, duration_s: 30 });
  expect(restState(w, T0 + 46_900)!.remainingS).toBe(60);
  w = startTimer(w, e.id, b, T0 + 60_000, T0 + 55_000);
  expect(restState(w, T0 + 61_000)).toBeNull();
  expect(restState(cancelTimer(w, T0 + 61_000), T0 + 61_000)).not.toBeNull();

  // Another set comes first: the timer ends. An unticked set does not start by itself.
  const back = toggleSet(w, e.id, a, T0 + 62_000);
  expect(back.exercises[0]!.sets.map((s) => s.started_at)).toEqual([null, null]);
  expect(back.exercises[0]!.sets[0]!.duration_s).toBe(41);

  // Added later, the time of the last time is the goal.
  const done = finishWorkout(w, T0 + 90_000);
  const later = addExercise({ ...start(), exercises: [] }, plank, [done], 60, min(60));
  expect(later.exercises[0]!.sets[0]!.duration_s).toBe(41);
});

test("a set held on each side takes the right time and then the left one", () => {
  const plank: Exercise = { ...exercise("ex-side", "Side Bridge"), tracking_type: "duration", category: "strength", unilateral: true };
  const plan = { ...routine, content: { exercises: [{ key: "e1", exercise_id: plank.id, rest_s: 60, sets: [30, 30].map((duration_s) => ({ set_type: "normal" as const, duration_s })) }] } };
  const begin = (history: Workout[] = [], e = plank) => startWorkout({ routine: plan, exercises: new Map([[e.id, e]]), history, timeZone: "Europe/Rome", name: "x", now: T0 });
  let w = begin();
  const e = w.exercises[0]!;
  const [a, b] = e.sets.map((s) => s.id) as [string, string];
  const first = () => w.exercises[0]!.sets[0]!;
  expect(first()).toMatchObject({ duration_s: 30, duration_right_s: 30, duration_left_s: 30 });

  w = stopTimer(startTimer(w, e.id, a, T0 + 5_000, T0), T0 + 25_000);
  expect(first()).toMatchObject({ completed: false, started_at: null, duration_right_s: 20, duration_left_s: 30, duration_s: 20 });
  expect([sideToHold(first()), holdGoal(first())]).toEqual(["left", 30]);
  expect([nextSet(w)!.set.id, runningSet(w), restState(w, T0 + 26_000)]).toEqual([a, null, null]);

  w = stopTimer(startTimer(w, e.id, a, T0 + 30_000, T0 + 26_000), T0 + 65_000);
  expect(first()).toMatchObject({ completed: true, duration_right_s: 20, duration_left_s: 35, duration_s: 20 });
  // The set lasts from its first side to the end of the second.
  expect([Date.parse(first().started_at!), Date.parse(first().ended_at!)]).toEqual([T0 + 5_000, T0 + 65_000]);
  expect(restState(w, T0 + 65_000)!.remainingS).toBe(60);
  expect(nextSet(w)!.set.id).toBe(b);

  // Unticked, both sides can be held again.
  expect(sideToHold(toggleSet(w, e.id, a, T0 + 66_000).exercises[0]!.sets[0]!)).toBe("right");

  // Between the two sides the rest of the set before does not come back.
  const between = stopTimer(startTimer(w, e.id, b, T0 + 75_000, T0 + 70_000), T0 + 85_000);
  expect(restState(between, T0 + 86_000)).toBeNull();

  const done = finishWorkout(w, T0 + 90_000);
  expect(done.exercises[0]!.sets).toHaveLength(1);
  expect(done.exercises[0]!.sets[0]).not.toHaveProperty("right_since");
  expect(addExercise({ ...start(), exercises: [] }, plank, [done], 60, min(60)).exercises[0]!.sets[0]).toMatchObject({ duration_s: 20, duration_right_s: 20, duration_left_s: 20 });

  // One of the person's own is timed on each side again when it was the last time.
  const own = { ...plank, unilateral: false };
  expect(sidedTime(begin([], own).exercises[0]!.sets[0])).toBe(false);
  expect(sidedTime(begin([done], own).exercises[0]!.sets[0])).toBe(true);
});

test("the times of the two sides can be typed, added and taken away", () => {
  const plank: Exercise = { ...exercise("ex-side", "Side Bridge"), tracking_type: "duration", category: "strength" };
  let w = addExercise({ ...start(), exercises: [] }, plank, [], 60, T0);
  const { id, sets } = w.exercises[0]!;
  const first = () => w.exercises[0]!.sets[0]!;
  expect(sidedTime(first())).toBe(false);
  w = setSidedTime(w, id, true, T0);
  expect([sidedTime(first()), holdGoal(first()), first().duration_s]).toEqual([true, null, null]);
  w = updateSet(w, id, sets[0]!.id, { duration_right_s: 40 });
  expect(first()).toMatchObject({ duration_right_s: 40, duration_left_s: 0, duration_s: 40 });
  w = updateSet(w, id, sets[0]!.id, { duration_left_s: 25 });
  expect(first().duration_s).toBe(25);
  w = addSet(w, id);
  expect(w.exercises[0]!.sets[1]).toMatchObject({ duration_right_s: 25, duration_left_s: 25, duration_s: 25 });
  w = setSidedTime(w, id, false);
  expect(first()).toMatchObject({ duration_right_s: null, duration_left_s: null, duration_s: 25 });
  // One time was chosen: it stays so the next time, whatever the catalog says.
  const done = finishWorkout(toggleSet(w, id, sets[0]!.id, min(2)), min(3));
  const again = addExercise({ ...start(), exercises: [] }, { ...plank, unilateral: true }, [done], 60, min(9));
  expect(again.exercises[0]!.sets[0]).toMatchObject({ duration_s: 25, duration_left_s: null });
  expect(addSet(again, again.exercises[0]!.id).exercises[0]!.sets[1]!.duration_left_s).toBeNull();
});

test("a pause stops the time, hides the rest and ends with resume", () => {
  let w = start();
  const [sq] = w.exercises;
  w = toggleSet(w, sq!.id, sq!.sets[0]!.id, min(3));
  w = pauseWorkout(w, min(4));
  expect(pauseWorkout(w, min(5))).toBe(w);
  expect(restState(w, min(4))).toBeNull();
  // A short pause: what is left of the three minutes goes on.
  expect(restState(resumeWorkout(w, min(5)), min(5))?.remainingS).toBe(60);
  w = resumeWorkout(w, min(34));
  expect(w.pauses).toHaveLength(1);
  // A long one: the rest is over, and nobody is told by how much.
  expect(restState(w, min(34))).toBeNull();
  w = toggleSet(w, sq!.id, sq!.sets[1]!.id, min(36));
  expect(restState(w, min(41))?.remainingS).toBe(-120);
  const done = finishWorkout(w, min(40));
  expect(summarize(done).durationS).toBe(10 * 60);
  expect(timeline(done).map((r) => r.sincePreviousS)).toEqual([180, 180]);
});

test("a set done ends the pause, one done before it does not", () => {
  let w = start();
  const [sq] = w.exercises;
  const [a, b] = sq!.sets;
  w = pauseWorkout(w, min(5));
  const late = updateSet(w, sq!.id, a!.id, { completed: true, ended_at: new Date(min(4)).toISOString() }, "total", min(6));
  expect(late.pauses!.at(-1)!.ended_at).toBeNull();
  const after = toggleSet(late, sq!.id, b!.id, min(20));
  expect(after.pauses).toEqual([{ started_at: new Date(min(5)).toISOString(), ended_at: new Date(min(20)).toISOString() }]);
  // A set with its own start ends the pause there; one that ran across its beginning takes the pause away.
  const timed = (from: number) => updateSet(w, sq!.id, a!.id, { completed: true, started_at: new Date(min(from)).toISOString(), ended_at: new Date(min(20)).toISOString() }, "total", min(20));
  expect(timed(12).pauses!.at(-1)!.ended_at).toBe(new Date(min(12)).toISOString());
  expect(timed(2).pauses).toEqual([]);
  // Correcting a number is not training.
  expect(updateSet(w, sq!.id, b!.id, { reps: 4 }, "total", min(7)).pauses!.at(-1)!.ended_at).toBeNull();
});

test("pauses never overlap, whatever the clock and the timers say", () => {
  const w = start();
  const [sq] = w.exercises;
  const first = sq!.sets[0]!.id;
  // The timer of the set begins 5 s ahead, and a new pause comes before that.
  const timed = startTimer(pauseWorkout(w, min(5)), sq!.id, first, min(10) + 5000, min(10));
  const again = pauseWorkout(timed, min(10) + 2000);
  expect(again.pauses!.map((p) => p.ended_at)).toEqual([new Date(min(10)).toISOString(), null]);
  const back = pauseWorkout(resumeWorkout(pauseWorkout(w, min(5)), min(8)), min(6));
  expect(back.pauses!.at(-1)!.started_at).toBe(new Date(min(8)).toISOString());
});

test("a workout finished during a pause ended when the pause began", () => {
  const w = finishWorkout(pauseWorkout(doAll(start()), min(18)), min(900));
  expect([w.ended_at, w.pauses]).toEqual([new Date(min(18)).toISOString(), []]);
  expect(pauseWorkout(w, min(901))).toBe(w);
});

test("a set unticked and ticked again keeps its time, unless it was done again", () => {
  let w = start();
  const [sq] = w.exercises;
  const [a, b] = sq!.sets.map((s) => s.id);
  const set = (x: Workout, id: string) => x.exercises.flatMap((e) => e.sets).find((s) => s.id === id)!;
  w = toggleSet(w, sq!.id, a!, min(3));
  const first = set(w, a!);
  w = toggleSet(w, sq!.id, b!, min(7));
  const rest = restState(w, min(8));

  // Others were done after it: however late, the rest that runs is still theirs.
  w = toggleSet(w, sq!.id, a!, min(8));
  expect(set(w, a!)).toMatchObject({ completed: false, ended_at: null, load_kg: first.load_kg, reps: first.reps });
  expect(restState(w, min(8))).toEqual(rest);
  w = toggleSet(w, sq!.id, a!, min(9));
  expect(set(w, a!)).toEqual(first);
  expect(restState(w, min(9))?.since).toBe(rest!.since);

  // The last one, ticked again at once: the rest goes on. A minute later it was done again.
  w = toggleSet(toggleSet(w, sq!.id, b!, min(9)), sq!.id, b!, min(9) + 5_000);
  expect(restState(w, min(9))?.since).toBe(min(7));
  w = toggleSet(toggleSet(w, sq!.id, b!, min(9)), sq!.id, b!, min(10));
  expect(restState(w, min(10))?.since).toBe(min(10));

  // Ticked too early, before the one that comes first: when it is really done, its rest begins.
  let early = start();
  const [other] = early.exercises;
  const [before, then] = other!.sets.map((s) => s.id);
  early = toggleSet(early, other!.id, then!, min(1));
  early = toggleSet(early, other!.id, then!, min(1) + 3_000);
  early = toggleSet(early, other!.id, before!, min(2));
  early = toggleSet(early, other!.id, then!, min(5));
  expect(restState(early, min(5))?.since).toBe(min(5));

  // Correcting the numbers of a set that is done moves nothing.
  const fixed = updateSet(w, sq!.id, a!, { reps: 3, load_kg: 50 }, "total", min(11));
  expect(set(fixed, a!)).toMatchObject({ completed: true, reps: 3, load_kg: 50, ended_at: first.ended_at });
  expect(restState(fixed, min(11))?.since).toBe(min(10));
});

test("ticking in a workout that is over says no time, and a pause survives a correction", () => {
  const w = start();
  const [sq] = w.exercises;
  const [a, b] = sq!.sets.map((s) => s.id);
  const set = (x: Workout, id: string) => x.exercises.flatMap((e) => e.sets).find((s) => s.id === id)!;
  const done = toggleSet(w, sq!.id, a!, min(3));
  const later = min(5000);
  expect(set(toggleSet(done, sq!.id, b!, later, false), b!)).toMatchObject({ completed: true, ended_at: null });
  const again = toggleSet(toggleSet(done, sq!.id, a!, later, false), sq!.id, a!, later + 60_000, false);
  expect(set(again, a!)).toEqual(set(done, a!));

  const paused = pauseWorkout(done, min(4));
  const back = toggleSet(toggleSet(paused, sq!.id, a!, min(5)), sq!.id, a!, min(5) + 2_000);
  expect(back.pauses).toEqual(paused.pauses);
});

test("a lighter load is offered after a set well under its goal, and taken by the sets left", () => {
  const sets = [1, 2, 3].map(() => ({ set_type: "normal" as const, reps_min: 6, reps_max: 8, load_kg: 72.5, load_mode: "total" as const }));
  const plan = { ...routine, content: { exercises: [{ key: "e1", exercise_id: squat.id, sets }] } };
  const w = startWorkout({ routine: plan, exercises: catalog, history: [], timeZone: "Europe/Rome", name: "x", now: T0 });
  const e = w.exercises[0]!;
  const [a, b, c] = e.sets.map((s) => s.id);
  const did = (x: Workout, id: string, reps: number, m: number) => toggleSet(updateSet(x, e.id, id, { reps }, "total", min(m)), e.id, id, min(m));
  const loads = [60, 62.5, 65, 67.5, 70, 72.5, 75];
  const offered = (x: Workout, from = loads) => lighterLoad(x, from)?.load_kg ?? null;
  expect(offered(w)).toBeNull();
  expect([6, 5, 4, 3, 1].map((reps) => offered(did(w, a!, reps, 1)))).toEqual([null, null, 67.5, 67.5, 62.5]);
  // One rep under, twice in a row.
  expect(offered(did(did(w, a!, 5, 1), b!, 5, 4))).toBe(70);
  // One step at least; nothing when the next load is far too light; without a gym, steps of 2.5.
  expect(offered(did(w, a!, 4, 1), [60, 72.5])).toBe(60);
  expect(offered(did(w, a!, 4, 1), [50, 72.5])).toBeNull();
  expect(offered(did(w, a!, 4, 1), [])).toBe(67.5);
  // The same set in a gym with other plates.
  expect(offered(did(w, a!, 4, 1), [62.5, 65, 70, 72.5])).toBe(70);
  // Never more than a fifth less, however many reps were missing.
  const long = startWorkout({ routine: { ...routine, content: { exercises: [{ key: "e1", exercise_id: squat.id, sets: sets.map((s) => ({ ...s, reps_min: 20, reps_max: 20, load_kg: 50 })) }] } }, exercises: catalog, history: [], timeZone: "Europe/Rome", name: "x", now: T0 });
  const f = long.exercises[0]!;
  const few = toggleSet(updateSet(long, f.id, f.sets[0]!.id, { reps: 2 }, "total", min(1)), f.id, f.sets[0]!.id, min(1));
  expect(offered(few, [30, 35, 40, 45, 50])).toBe(40);
  expect(offered(did(w, a!, 4, 1), [72.5])).toBeNull();

  const low = did(w, a!, 4, 1);
  const taken = takeLighter(low, lighterLoad(low, loads)!, min(2));
  expect(taken.exercises[0]!.sets.map((s) => [s.load_kg, s.reps])).toEqual([[72.5, 4], [67.5, 6], [67.5, 6]]);
  expect(taken.exercises[0]!.sets[1]!.planned).toEqual(sets[1]);
  expect(offered(taken)).toBeNull();
  const back = undoLighter(taken, lighterLoad(low, loads)!, min(3));
  expect(back.exercises).toEqual(low.exercises);
  expect(offered(did(did(did(w, a!, 8, 1), b!, 8, 4), c!, 3, 7))).toBeNull();
  // The help of a machine works the other way round.
  const helped = { ...low, exercises: [{ ...low.exercises[0]!, exercise: { ...low.exercises[0]!.exercise, name: "Assisted dip" } }] };
  expect(offered(helped)).toBeNull();
});

test("the note of the session stays in its workout, the one of the routine comes back", () => {
  let w = pair(0, 90);
  const id = w.exercises[0]!.id;
  w = setNote(setNote(w, id, "notes", "Seat at 4 "), id, "session_notes", "Shoulder stiff");
  expect(w.exercises[0]).toMatchObject({ notes: "Seat at 4", session_notes: "Shoulder stiff" });
  for (let m = 1; m <= 3; m++) w = toggleSet(w, nextSet(w)!.exercise.id, nextSet(w)!.set.id, min(m));
  expect(finishWorkout(w, min(9)).exercises[0]!.session_notes).toBe("Shoulder stiff");
  // Of one that was skipped the reason stays.
  const skipped = finishWorkout({ ...setNote(w, w.exercises[1]!.id, "session_notes", "Machine taken"), exercises: setNote(w, w.exercises[1]!.id, "session_notes", "Machine taken").exercises.map((e, i) => (i === 1 ? { ...e, sets: e.sets.map((s) => ({ ...s, completed: false })) } : e)) }, min(9));
  expect(skipped.notes).toBe("Curl: Machine taken");
  const next = startWorkout({ routine: { ...routine, content: { exercises: [{ key: "e1", exercise_id: squat.id, notes: "Seat at 4", sets: [{ set_type: "normal" }] }] } }, exercises: catalog, history: [w], timeZone: "UTC", name: "x", now: T0 });
  expect(next.exercises[0]!.notes).toBe("Seat at 4");
  expect(next.exercises[0]).not.toHaveProperty("session_notes");
  expect(setNote(w, id, "session_notes", " ").exercises[0]).not.toHaveProperty("session_notes");
});

describe("the reps the app had filled in", () => {
  const start = () => {
    const sets = [1, 2, 3].map((n) => newSet(n, { id: `p${n}`, load_kg: 60, load_mode: "total", reps: 8 }, 0));
    return { id: "w", started_at: "2026-12-31T10:00:00.000Z", ended_at: null, exercises: [{ id: "e", position: 1, exercise: { id: "x", name: "x", source: "builtin" }, notes: null, sets }] } as unknown as Workout;
  };
  const reps = (w: Workout) => w.exercises[0]!.sets.map((s) => [s.reps, s.reps_prefilled]);

  test("are kept when a set is ticked as it is, and when they are changed first", () => {
    const asIs = toggleSet(start(), "e", "p1");
    expect(reps(asIs)[0]).toEqual([8, 8]);
    // Typed in two steps: the first number is the one that was there. The next sets start from the new one.
    const typed = updateSet(updateSet(asIs, "e", "p2", { reps: 1 }), "e", "p2", { reps: 10 });
    expect(reps(toggleSet(toggleSet(typed, "e", "p2"), "e", "p3"))).toEqual([[8, 8], [10, 8], [10, 10]]);
  });

  test("stay when a done set is corrected, and come from the watch too", () => {
    const watch = updateSet(start(), "e", "p1", { reps: 6, completed: true, ended_at: "2026-12-31T10:05:00.000Z" });
    expect(reps(watch)).toEqual([[6, 8], [6, undefined], [6, undefined]]);
    expect(reps(updateSet(watch, "e", "p1", { reps: 7 }))[0]).toEqual([7, 8]);
  });

  test("are not known for a set done before they were kept", () => {
    const old = start();
    old.exercises[0]!.sets[0]!.completed = true;
    expect(reps(updateSet(old, "e", "p1", { reps: 7 }))[0]).toEqual([7, undefined]);
  });
});
