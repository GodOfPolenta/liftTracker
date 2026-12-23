// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Exercise, Gym, LoadMode, Workout, WorkoutSet } from "./types";
import { applyWatchEvent, parseWatchEvents, restoreFinished, type WatchEvent, watchSnapshot } from "./watch";
import { finishWorkout, setsInOrder } from "./workout";

const T0 = Date.parse("2026-12-22T18:00:00Z");
const at = (m: number) => T0 + m * 60_000;

function exercise(id: string, mode: LoadMode, kinds: string[]): Exercise {
  return {
    id, source: "builtin", name_en: id, name_it: `${id} it`, equipment_kinds: kinds, primary_muscles: [],
    secondary_muscles: [], tracking_type: "weight_reps", default_load_mode: mode,
  };
}

const catalog = new Map(
  [exercise("press", "per_hand", ["fixed_weight"]), exercise("row", "total", ["cable"])].map((e) => [e.id, e]),
);
const usual = (id: string) => catalog.get(id)!.default_load_mode;

const gym = {
  id: "g", name: "Home", shared: true, stations: [], updated_at: "",
  equipment: [10, 12.5, 15].map((m) => ({ id: `d${m}`, kind: "fixed_weight", name: "", quantity: 2, attributes: { mass_kg: m } })),
} as Gym;

function set(id: string, position: number, more: Partial<WorkoutSet> = {}): WorkoutSet {
  return {
    id, position, set_type: "normal", load_kg: 12.5, load_mode: "per_hand", reps: 10, completed: false,
    started_at: null, ended_at: null, origin: "manual", rest_planned_s: 90, ...more,
  };
}

function workout(superset = false): Workout {
  const item = (id: string, position: number, sets: WorkoutSet[]) => ({
    id: `i-${id}`, position, exercise: { id, name: id, name_it: `${id} it`, source: "builtin" as const },
    superset_group: superset ? 1 : null, notes: null, sets,
  });
  return {
    schema: "lifttracker.workout/1", id: "w", name: "Push", started_at: "2026-12-22T18:00:00Z", ended_at: null,
    time_zone: "Europe/Rome", notes: null, source: "app", app_version: "t", recordings: [], updated_at: "2026-12-22T18:00:00Z",
    exercises: [
      item("press", 1, [set("w1", 1, { set_type: "warmup", load_kg: 10 }), set("a1", 2, { planned: { set_type: "normal", reps_min: 8, reps_max: 10 } }), set("a2", 3)]),
      item("row", 2, [set("b1", 1, { load_mode: null, load_kg: null }), set("b2", 2, { load_mode: null, load_kg: null })]),
    ],
  };
}

const context = { exercises: catalog, gym, locale: "it" as const, acks: { aa: 3 } };
const snap = (w: Workout | undefined): any => watchSnapshot(w, context);
const done = (id: string, load: number | null, reps: number, m: number, seq = 1): WatchEvent => ({
  seq, workout: "w", set: id, type: "done", load, reps, at_ms: at(m),
});

test("the snapshot is ready to show: labels, loads of the gym, order", () => {
  const s = snap(workout());
  expect(s.acks).toEqual({ aa: 3 });
  expect(s.workout.exercises[0]).toEqual({ name: "press it", weighted: true, load_label: "kg per mano", reps_label: "rip.", loads: 0, count: true, each_side: false });
  expect(s.workout.exercises[1]).toMatchObject({ load_label: "kg", loads: null });
  expect(s.workout.loads).toEqual([[10, 12.5, 15]]);
  expect(s.workout.sets.map((x: { label: string }) => x.label)).toEqual(["Riscald.", "1/2", "2/2", "1/2", "2/2"]);
  expect(s.workout.sets[1]).toMatchObject({ target: "8–10", load: 12.5, reps: 10, reps_follow: true, rest_s: 90, done: false });
  expect(s.workout.rest_end_ms).toBeNull();
});

test("the watch counts only exercises with reps, and knows when they are per side", () => {
  const w = workout();
  w.exercises[0]!.sets.forEach((s) => (s.reps_left = s.reps_right = s.reps));
  const plank = new Map(catalog).set("row", { ...catalog.get("row")!, tracking_type: "duration" });
  const s = watchSnapshot(w, { ...context, exercises: plank }) as any;
  expect(s.workout.exercises.map((e: any) => [e.count, e.each_side])).toEqual([[true, true], [false, false]]);
});

test("a counted set says so, keeps the count when it was corrected, and forgets it when undone", () => {
  const event = { ...done("a1", 15, 8, 5), counted: 8, started_ms: at(4.5) };
  const kept = applyWatchEvent(workout(), event, usual, at(6));
  expect(kept.exercises[0]!.sets[1]).toMatchObject({
    reps: 8, reps_counted: 8, origin: "auto_detected", sensor_config: "wrist", started_at: "2026-12-22T18:04:30.000Z",
  });
  const corrected = applyWatchEvent(workout(), { ...event, reps: 9 }, usual, at(6));
  expect(corrected.exercises[0]!.sets[1]).toMatchObject({ reps: 9, reps_counted: 8, origin: "auto_corrected" });
  const undone = applyWatchEvent(corrected, { ...event, type: "undo" }, usual, at(7));
  expect(undone.exercises[0]!.sets[1]).toMatchObject({ completed: false, reps_counted: null, origin: "manual", started_at: null });
  const late = applyWatchEvent(workout(), { ...event, started_ms: at(9) }, usual, at(6));
  expect(late.exercises[0]!.sets[1]!.started_at).toBeNull();
  expect(applyWatchEvent(workout(), done("a1", 15, 8, 5), usual, at(6)).exercises[0]!.sets[1]!.origin).toBe("manual");
});

test("no workout, or a finished one, is null", () => {
  expect(snap(undefined).workout).toBeNull();
  expect(snap(finishWorkout(workout(), at(1))).workout).toBeNull();
});

test("a load meant in another way than usual does not get the gym's list, and says so", () => {
  const w = workout();
  w.exercises[0]!.sets.forEach((s) => (s.load_mode = "total"));
  expect(snap(w).workout.exercises[0]).toMatchObject({ load_label: "kg totale", loads: null });
});

test("reps counted per side are labelled", () => {
  const w = workout();
  w.exercises[1]!.sets.forEach((s) => (s.reps_left = s.reps_right = s.reps));
  expect(snap(w).workout.exercises[1].reps_label).toBe("rip. per lato");
});

test("a superset is interleaved and rests only after the round", () => {
  const w = workout(true);
  expect(setsInOrder(w).map((s) => s.set.id)).toEqual(["w1", "a1", "b1", "a2", "b2"]);
  expect(snap(w).workout.sets.map((s: { rest_s: number }) => s.rest_s)).toEqual([90, 0, 90, 0, 90]);
});

test("a confirmed set gets its values and time, later sets take its load, the rest runs", () => {
  const w = applyWatchEvent(workout(), done("a1", 15, 8, 5), usual, at(6));
  const sets = w.exercises[0]!.sets;
  expect(sets[1]).toMatchObject({ load_kg: 15, reps: 8, completed: true });
  expect(Date.parse(sets[1]!.ended_at!)).toBe(at(5));
  // Planned as a range: the reps follow too.
  expect(sets[2]).toMatchObject({ load_kg: 15, reps: 8, completed: false });
  expect(snap(w).workout.rest_end_ms).toBe(at(5) + 90_000);
});

test("a first load takes the exercise's usual mode, and a time in the future is not kept", () => {
  const w = applyWatchEvent(workout(), done("b1", 40, 8, 9), () => "per_side", at(6));
  expect(w.exercises[1]!.sets[0]).toMatchObject({ load_kg: 40, load_mode: "per_side" });
  expect(Date.parse(w.exercises[1]!.sets[0]!.ended_at!)).toBe(at(6));
});

test("the first confirmation wins, undo unticks, unknown sets change nothing", () => {
  const w = applyWatchEvent(workout(), done("a1", 15, 8, 5), usual, at(6));
  expect(applyWatchEvent(w, done("a1", 10, 3, 7), usual, at(8))).toBe(w);
  const undone = applyWatchEvent(w, { ...done("a1", null, 0, 7), type: "undo" }, usual, at(8));
  expect(undone.exercises[0]!.sets[1]).toMatchObject({ completed: false, ended_at: null, load_kg: 15 });
  expect(applyWatchEvent(w, done("gone", 1, 1, 7), usual, at(8))).toBe(w);
});

test("sets confirmed on the watch come back into a workout finished without them", () => {
  const before = applyWatchEvent(workout(), done("a1", 15, 8, 5), usual, at(6));
  const finished = { ...finishWorkout(before, at(10)), notes: "edited later" };
  expect(finished.exercises).toHaveLength(1);
  const events = [done("a2", 15, 7, 8), done("b1", 40, 12, 12), done("a1", 1, 1, 9)];
  const back = restoreFinished(finished, before, events, usual, at(20));
  expect(back.exercises.map((e) => e.sets.map((s) => [s.id, s.position, s.load_kg]))).toEqual([
    [["a1", 1, 15], ["a2", 2, 15]],
    [["b1", 1, 40]],
  ]);
  expect(back.notes).toBe("edited later");
  expect(Date.parse(back.ended_at!)).toBe(at(12));
  expect(restoreFinished(back, before, events, usual, at(21))).toBe(back);
});

test("messages that are not events of the watch are refused", () => {
  const ok = { schema: "lifttracker.watch-events/1", watch: "aa", events: [done("a1", 15, 8, 5)] };
  expect(parseWatchEvents(JSON.stringify(ok))?.events).toHaveLength(1);
  expect(parseWatchEvents("nope")).toBeNull();
  expect(parseWatchEvents(JSON.stringify({ ...ok, schema: "x" }))).toBeNull();
  expect(parseWatchEvents(JSON.stringify({ ...ok, events: [{ ...ok.events[0], load: -1 }] }))).toBeNull();
  expect(parseWatchEvents(JSON.stringify({ ...ok, events: [{ ...ok.events[0], load: "15" }] }))).toBeNull();
});
