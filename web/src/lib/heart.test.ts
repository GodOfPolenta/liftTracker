// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { addHeart, change, parseWatchHeart, setMarks, type WorkoutHeart } from "./heart";
import { fieldsOf, machineOf, namesMachine, shownDuration, storedDuration, timedText } from "./tracking";
import { applyTreadmill, closeRecording, openMachine, parseTreadmill, recordedIn, recordingSet, reportTick } from "./treadmill";
import type { Exercise, Workout } from "./types";
import { finishWorkout } from "./workout";
import { unitsOf } from "./units";

const T0 = Date.parse("2026-12-22T18:00:00Z") / 1000;

const workout = {
  schema: "lifttracker.workout/1", id: "w", name: "Push", started_at: "2026-12-22T18:00:00Z", ended_at: null, time_zone: "UTC",
  notes: null, source: "app", app_version: "t", recordings: [], updated_at: "2026-12-22T18:00:00Z",
  exercises: [
    {
      id: "i", position: 1, exercise: { id: "walk", name: "Walk", source: "builtin" }, notes: null,
      sets: [
        { id: "s", position: 1, set_type: "normal", load_kg: null, load_mode: null, reps: null, completed: false, started_at: null, ended_at: null, origin: "manual" },
      ],
    },
  ],
} as Workout;

const message = (samples: unknown, more = {}) => JSON.stringify({ schema: "lifttracker.watch-heart/1", watch: "aa", workout: "w", samples, ...more });

test("only a well formed heart rate message is read", () => {
  expect(parseWatchHeart(message([[T0, 100], [T0 + 5, 101]]))?.samples).toHaveLength(2);
  for (const bad of [message([]), message([[T0, 100], [T0, 101]]), message([[T0, 0]]), message([[T0]]), message(null), message([[T0, 90]], { schema: "x" }), "{"]) {
    expect(parseWatchHeart(bad)).toBeNull();
  }
});

test("samples are added once, in order, also when older ones come later", () => {
  const first = addHeart(workout, [[T0 + 10, 110], [T0 + 15, 112]]);
  expect(first.heart_rate).toMatchObject({ source: "watch", t_s: [0, 5], bpm: [110, 112] });
  expect(addHeart(first, [[T0 + 15, 99]])).toBe(first);
  const second = addHeart(first, [[T0, 100], [T0 + 15, 99], [T0 + 20, 120]]);
  expect(second.heart_rate).toMatchObject({ t_s: [0, 10, 15, 20], bpm: [100, 110, 112, 120] });
  expect(Date.parse(second.heart_rate!.started_at) / 1000).toBe(T0);
  expect(workout.heart_rate).toBeUndefined();
});

test("the end of each set is marked on the nearest point", () => {
  const heart = {
    series: { t_s: [0, 10, 20, 30], bpm: [1, 1, 1, 1] },
    sets: [{ ended_at: "2026-12-22T18:00:12Z" }, { ended_at: "2026-12-22T18:00:29Z" }, { ended_at: "2026-12-22T18:09:00Z" }],
  } as unknown as WorkoutHeart;
  expect(setMarks(heart, workout.started_at)).toEqual([1, 3]);
});

test("the change over time needs a few values", () => {
  expect(change([100, 110])).toBeNull();
  expect(change([100, 100, 110, 110])).toBe(10);
});

test("a treadmill session fills in and ticks its set", () => {
  const json = JSON.stringify({ workout: "w", set: "s", session: "c", duration_s: 1500.4, distance_m: 2310.6, ended_at: "2026-12-22T18:30:00Z" });
  const next = applyTreadmill(workout, parseTreadmill(json)!, (T0 + 3600) * 1000);
  expect(next.exercises[0]!.sets[0]).toMatchObject({ duration_s: 1500, distance_m: 2311, cardio_session_id: "c", completed: true, reps: null });
  expect(Date.parse(next.exercises[0]!.sets[0]!.ended_at!) / 1000).toBe(T0 + 1800);
  expect(Date.parse(next.exercises[0]!.sets[0]!.started_at!) / 1000).toBe(T0 + 300);
  expect(applyTreadmill(workout, { ...parseTreadmill(json)!, set: "gone" })).toBe(workout);
  expect(parseTreadmill("")).toBeNull();
  expect(parseTreadmill(JSON.stringify({ workout: "w" }))).toBeNull();
});

test("finishing ticks the set being recorded and tells the app, and only that one", () => {
  const calls: string[] = [];
  let recording = JSON.stringify({ workout: "w", set: "s" });
  const g = globalThis as { LiftTrackerHost?: object };
  g.LiftTrackerHost = {
    treadmillRecording: () => recording,
    treadmillDone: (w: string, s: string) => calls.push(`done ${w} ${s}`),
    treadmillUndone: (w: string, s: string) => calls.push(`undone ${w} ${s}`),
  };
  try {
    const closed = closeRecording(workout, (T0 + 60) * 1000);
    expect(closed.exercises[0]!.sets[0]!.completed).toBe(true);
    expect(calls).toEqual(["done w s"]);
    // The result arrives after the workout was finished.
    const result = parseTreadmill(JSON.stringify({ workout: "w", set: "s", session: "c", duration_s: 60, distance_m: 90, ended_at: "2026-12-22T18:01:00Z" }))!;
    expect(applyTreadmill(finishWorkout(closed), result).exercises[0]!.sets[0]).toMatchObject({ duration_s: 60, cardio_session_id: "c" });
    reportTick("w", "s", false);
    expect(calls).toEqual(["done w s", "undone w s"]);
    recording = JSON.stringify({ workout: "w", set: "s", started_ms: T0 * 1000 });
    expect(recordedIn("w")).toEqual({ workout: "w", set: "s", since: T0 * 1000 });
    recording = JSON.stringify({ workout: "w", set: "s" });
    expect(recordedIn("w")).toEqual({ workout: "w", set: "s" });
    for (const other of ["", "broken", JSON.stringify({ workout: "other", set: "s" })]) {
      recording = other;
      expect(recordingSet("w")).toBeNull();
      expect(closeRecording(workout)).toBe(workout);
    }
    expect(calls).toHaveLength(2);
    g.LiftTrackerHost = {};
    reportTick("w", "s", true);
    expect(closeRecording(workout)).toBe(workout);
  } finally {
    delete g.LiftTrackerHost;
  }
});

test("cardio is logged in minutes and km, a hold in seconds, weights in load and reps", () => {
  const exercise = (more: Partial<Exercise>) => ({ source: "builtin", ...more }) as Exercise;
  const treadmill = exercise({ tracking_type: "duration", category: "cardio", source_ref: "Walking_Treadmill" });
  expect(fieldsOf(treadmill)).toEqual({ weight: false, reps: false, duration: "min", distance: true });
  expect(machineOf(treadmill)).toBe("treadmill");
  expect(machineOf(exercise({ ...treadmill, source_ref: "Rowing_Stationary" }))).toBe("rower");
  expect(machineOf(exercise({ ...treadmill, source_ref: "Rope_Jumping" }))).toBeNull();
  // The user's own exercises: a walk has the button, a loaded carry or a lift does not.
  expect(machineOf(exercise({ source: "custom", tracking_type: "distance" }))).toBe("treadmill");
  expect(machineOf(exercise({ source: "custom", tracking_type: "weight_distance" }))).toBeNull();
  expect(machineOf(exercise({ source: "custom", tracking_type: "weight_reps" }))).toBeNull();
  expect(machineOf(undefined)).toBeNull();
  // One named after the treadmill has it however it is logged, and a timed one is logged in minutes and km.
  const named = (more: Partial<Exercise>) => exercise({ source: "custom", name_en: "Tapis Roulant", category: "strength", ...more });
  expect(machineOf(named({ tracking_type: "duration" }))).toBe("treadmill");
  expect(machineOf(named({ tracking_type: "weight_reps" }))).toBe("treadmill");
  expect(fieldsOf(named({ tracking_type: "duration" }))).toEqual({ weight: false, reps: false, duration: "min", distance: true });
  expect(fieldsOf(named({ tracking_type: "duration", name_en: "Plank" }))).toMatchObject({ duration: "s", distance: false });
  expect(fieldsOf(exercise({ tracking_type: "reps_only", category: "strength" }))).toEqual({ weight: false, reps: true, duration: null, distance: false });
  expect(fieldsOf(exercise({ tracking_type: "duration", category: "stretching" }))).toMatchObject({ duration: "s", distance: false });
  expect(fieldsOf(undefined)).toEqual({ weight: true, reps: true, duration: null, distance: false });
  expect(storedDuration(12.5, "min")).toBe(750);
  expect(shownDuration(750, "min")).toBe(12.5);
  expect(timedText({ duration_s: 1500, distance_m: 2310 }, unitsOf({}, "it"))).toBe("25:00 · 2,31 km");
  expect(timedText({}, unitsOf({}, "it"))).toBe("");
});

test("the user's own exercises are known by the name of the machine, a lift never", () => {
  const names = { Cyclette: "bike", "Air bike 20 min": "bike", Ellittica: "elliptical", Vogatore: "rower", "Rowing machine": "rower", Stepper: "climber", "Tapis roulant": "treadmill" };
  for (const [name, kind] of Object.entries(names)) expect(namesMachine(name), name).toBe(kind);
  for (const name of ["Rematore", "Barbell row", "Step up", "Bicicletta", "Bicycle crunch", "Thrower", null]) expect(namesMachine(name), String(name)).toBeNull();
  const own = (tracking_type: string) => ({ source: "custom", name_en: "Vogatore", tracking_type }) as Exercise;
  expect(machineOf(own("duration"))).toBe("rower");
  expect(fieldsOf(own("duration"))).toMatchObject({ duration: "min", distance: true });
  expect(machineOf(own("weight_reps"))).toBeNull();
});

test("an app that knows only the treadmill is asked only for that", () => {
  const g = globalThis as { LiftTrackerHost?: object };
  const calls: string[] = [];
  try {
    expect(openMachine("treadmill")).toBeNull();
    g.LiftTrackerHost = { treadmillOpen: (w: string, s: string) => calls.push(`${w} ${s}`) };
    expect(openMachine("bike")).toBeNull();
    openMachine("treadmill")!("w", "s");
    g.LiftTrackerHost = { ...g.LiftTrackerHost, machineOpen: (w: string, s: string, k: string) => calls.push(`${w} ${s} ${k}`) };
    openMachine("bike")!("w", "s");
    openMachine("treadmill")!("w", "s");
    expect(openMachine(null)).toBeNull();
    expect(calls).toEqual(["w s", "w s bike", "w s treadmill"]);
  } finally {
    delete g.LiftTrackerHost;
  }
});
