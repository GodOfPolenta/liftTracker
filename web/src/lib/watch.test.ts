// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Exercise, Gym, LoadMode, Workout, WorkoutSet } from "./types";
import { applyWatchEvent, parseWatchEvents, restoreFinished, type WatchEvent, watchSnapshot } from "./watch";
import { unitsOf } from "./units";
import { finishWorkout, pauseWorkout, setsInOrder } from "./workout";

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

const context = { exercises: catalog, gym, locale: "it" as const, naming: "it" as const, units: unitsOf({}, "it"), acks: { aa: 3 } };
const snap = (w: Workout | undefined): any => watchSnapshot(w, context);
const done = (id: string, load: number | null, reps: number, m: number, seq = 1): WatchEvent => ({
  seq, workout: "w", set: id, type: "done", load, reps, at_ms: at(m),
});

test("the snapshot is ready to show: labels, loads of the gym, order", () => {
  const s = snap(workout());
  expect(s.acks).toEqual({ aa: 3 });
  expect(s.workout.exercises[0]).toEqual({ name: "press it", weighted: true, load_label: "kg per mano", reps_label: "rip.", loads: 0, speed: false });
  expect(s.workout.exercises[1]).toMatchObject({ load_label: "kg", loads: null });
  const icon = (e: { id: string }) => (e.id === "press" ? "woman/push-up" : null);
  const drawn: any = watchSnapshot(workout(), { ...context, icon });
  expect(drawn.workout.exercises.map((e: any) => e.icon)).toEqual(["woman/push-up", undefined]);
  expect(s.workout.loads).toEqual([[10, 12.5, 15]]);
  expect(s.workout.sets.map((x: { label: string }) => x.label)).toEqual(["Riscald.", "1/2", "2/2", "1/2", "2/2"]);
  expect(s.workout.sets[1]).toMatchObject({ target: "8–10", load: 12.5, reps: 10, reps_follow: true, rest_s: 90, done: false });
  expect(s.workout.rest_end_ms).toBeNull();
});

test("only the set being recorded on a machine is marked, and no more once it is done", () => {
  const marked = (w: Workout, recording: string | null) => (watchSnapshot(w, { ...context, recording }) as any).workout.sets.filter((s: any) => s.recording).map((s: any) => s.id);
  expect(marked(workout(), "a1")).toEqual(["a1"]);
  expect(marked(workout(), null)).toEqual([]);
  const w = workout();
  w.exercises[0]!.sets[1]!.completed = true;
  expect(marked(w, "a1")).toEqual([]);
});

test("the watch knows which exercises have no reps and which have their speed measured", () => {
  const w = workout();
  w.exercises[0]!.exercise.source_ref = "Barbell_Squat";
  const plank = new Map(catalog).set("row", { ...catalog.get("row")!, tracking_type: "duration" });
  const s = watchSnapshot(w, { ...context, exercises: plank }) as any;
  expect(s.workout.exercises.map((e: any) => [e.count, e.speed])).toEqual([[undefined, true], [false, false]]);
});

test("a measured set keeps its pushes, and loses them when undone", () => {
  const event = { ...done("a1", 15, 3, 5), pushes: [[at(4.5), 0.8, 0.4], [at(4.6), 1, 0.4], [at(4.7), 1.6, 0.4]] };
  const kept = applyWatchEvent(workout(), event, usual, at(6));
  expect(kept.exercises[0]!.sets[1]!.pushes).toEqual([
    { started_at: "2026-12-22T18:04:30.000Z", concentric_s: 0.8, rom_m: 0.4, mean_velocity_mps: 0.5 },
    { started_at: "2026-12-22T18:04:36.000Z", concentric_s: 1, rom_m: 0.4, mean_velocity_mps: 0.4 },
    { started_at: "2026-12-22T18:04:42.000Z", concentric_s: 1.6, rom_m: 0.4, mean_velocity_mps: 0.25 },
  ]);
  const undone = applyWatchEvent(kept, { ...event, type: "undo" }, usual, at(7));
  expect(undone.exercises[0]!.sets[1]!.pushes).toBeUndefined();
  const broken = applyWatchEvent(workout(), { ...event, pushes: [[at(4.5), 0, 0.4]] }, usual, at(6));
  expect(broken.exercises[0]!.sets[1]).toMatchObject({ completed: true, reps: 3 });
  expect(broken.exercises[0]!.sets[1]!.pushes).toBeUndefined();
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

test("an exercise of a group says which one of it is, one on its own does not", () => {
  const groups = (w: Workout) => snap(w).workout.exercises.map((e: { group?: string }) => e.group);
  expect(groups(workout())).toEqual([undefined, undefined]);
  expect(groups(workout(true))).toEqual(["Superset A1", "Superset A2"]);
  const three = workout(true);
  three.exercises.push({ ...three.exercises[1]!, id: "i-third", position: 3 });
  expect(groups(three)).toEqual(["Circuito A1", "Circuito A2", "Circuito A3"]);
});

test("a superset is interleaved and rests after the round, and inside it only if planned", () => {
  const w = workout(true);
  const inside = (rest: number) => w.exercises[0]!.sets.slice(1).forEach((s) => (s.rest_planned_s = rest));
  inside(75);
  expect(snap(w).workout.sets.map((s: { rest_s: number }) => s.rest_s)).toEqual([90, 75, 90, 75, 90]);
  expect(snap(applyWatchEvent(w, done("a1", 15, 8, 5), usual, at(6))).workout.rest_end_ms).toBe(at(5) + 75_000);
  inside(0);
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

test("a plank is started and stopped on the watch", () => {
  const plank: Exercise = { ...exercise("press", "total", []), tracking_type: "duration", category: "strength" };
  const exercises = new Map([...catalog, ["press", plank] as const]);
  const base = workout();
  let w: Workout = { ...base, exercises: base.exercises.slice(0, 1).map((e) => ({ ...e, sets: [
    set("a1", 1, { load_kg: null, reps: null, duration_s: 30, planned: { set_type: "normal", duration_s: 30 } }),
    set("a2", 2, { load_kg: null, reps: null }),
  ] })) };
  const sent = (x: Workout): any => watchSnapshot(x, { ...context, exercises });
  const event = (type: WatchEvent["type"], ms: number, more: Partial<WatchEvent> = {}): WatchEvent => ({ seq: 1, workout: "w", set: "a1", type, at_ms: ms, ...more });
  expect(sent(w).workout.exercises[0]).toMatchObject({ timed: true, count: false });
  expect(sent(w).workout.sets.map((s: any) => [s.goal_s, s.started_ms])).toEqual([[30, null], [null, null]]);
  expect(applyWatchEvent(w, event("undo", at(1)), usual, at(1))).toBe(w);

  w = applyWatchEvent(w, event("start", at(1) + 5_000), usual, at(1));
  expect(sent(w).workout.sets[0].started_ms).toBe(at(1) + 5_000);
  expect(sent(w).workout.rest_end_ms).toBeNull();
  expect(sent(applyWatchEvent(w, event("undo", at(1)), usual, at(1))).workout.sets[0].started_ms).toBeNull();

  const held = applyWatchEvent(w, event("done", at(2), { duration_s: 55 }), usual, at(2));
  expect(held.exercises[0]!.sets[0]).toMatchObject({ completed: true, duration_s: 55, started_at: "2026-12-22T18:01:05.000Z", ended_at: "2026-12-22T18:02:00.000Z" });
  expect(sent(held).workout.rest_end_ms).toBe(at(3.5));
  expect(applyWatchEvent(held, event("undo", at(2)), usual, at(2)).exercises[0]!.sets[0]).toMatchObject({ completed: false, duration_s: 30, started_at: null });

  const json = JSON.stringify({ schema: "lifttracker.watch-events/1", watch: "aa", events: [event("start", at(1)), event("done", at(2), { duration_s: 55 })] });
  expect(parseWatchEvents(json)!.events).toHaveLength(2);
});

test("cardio is started, aimed at and stopped, and a session on a machine says when it began", () => {
  const walk: Exercise = { ...exercise("press", "total", []), tracking_type: "distance", category: "cardio" };
  const carry: Exercise = { ...walk, tracking_type: "weight_distance" };
  const base = workout();
  const aim = { duration_s: 1800, distance_m: 3000 };
  const w: Workout = { ...base, exercises: base.exercises.slice(0, 1).map((e) => ({ ...e, sets: [set("a1", 1, { load_kg: null, reps: null, ...aim, planned: { set_type: "normal", ...aim } })] })) };
  const sent = (x: Workout, known = walk, more = {}): any => (watchSnapshot(x, { ...context, exercises: new Map([["press", known]]), ...more }) as any).workout;
  const event = (type: WatchEvent["type"], ms: number, more: Partial<WatchEvent> = {}): WatchEvent => ({ seq: 1, workout: "w", set: "a1", type, at_ms: ms, ...more });

  expect(sent(w).exercises[0]).toMatchObject({ cardio: true, count: false, weighted: false, distance_label: "km", distance_unit_m: 1000 });
  expect(sent(w).exercises[0]).not.toHaveProperty("timed");
  expect(sent(w).sets[0]).toMatchObject({ goal_s: 1800, goal_m: 3000, started_ms: null });
  expect(sent(w, carry).exercises[0]).not.toHaveProperty("cardio");

  const going = applyWatchEvent(w, event("start", at(1)), usual, at(1));
  expect(sent(going).sets[0].started_ms).toBe(at(1));
  expect(sent(going, walk, { recording: "a1", recordingSince: at(2) }).sets[0]).toMatchObject({ recording: true, started_ms: at(2) });
  expect(sent(w, walk, { recording: "a1" }).sets[0]).toMatchObject({ recording: true, started_ms: null });

  const stopped = applyWatchEvent(going, event("done", at(26), { duration_s: 1500 }), usual, at(26));
  expect(stopped.exercises[0]!.sets[0]).toMatchObject({ completed: true, duration_s: 1500 });
  expect(sent(stopped).sets[0]).toMatchObject({ done: true, goal_s: 1800, started_ms: null });
  expect(sent(applyWatchEvent(stopped, event("undo", at(26)), usual, at(26))).sets[0]).toMatchObject({ done: false, goal_s: 1800 });
});

test("a set held on each side is two for the watch, one after the other", () => {
  const plank: Exercise = { ...exercise("press", "total", []), tracking_type: "duration", category: "strength" };
  const exercises = new Map([...catalog, ["press", plank] as const]);
  const base = workout();
  const held = { load_kg: null, reps: null, duration_s: 30, duration_right_s: 30, duration_left_s: 30, planned: { set_type: "normal" as const, duration_s: 30 } };
  let w: Workout = { ...base, exercises: base.exercises.slice(0, 1).map((e) => ({ ...e, sets: [set("a1", 1, held), set("a2", 2, held)] })) };
  const sent = (x: Workout): any => watchSnapshot(x, { ...context, exercises });
  const shown = (x: Workout) => sent(x).workout.sets.map((s: any) => [s.id, s.done, s.goal_s, s.started_ms]);
  const event = (side: string, type: WatchEvent["type"], ms: number, more: Partial<WatchEvent> = {}): WatchEvent => ({ seq: 1, workout: "w", set: `a1:${side}`, type, at_ms: ms, ...more });
  const send = (x: Workout, side: string, type: WatchEvent["type"], ms: number, more: Partial<WatchEvent> = {}) => applyWatchEvent(x, event(side, type, ms, more), usual, ms);

  expect(sent(w).workout.sets.map((s: any) => s.label)).toEqual(["1/2 destro", "1/2 sinistro", "2/2 destro", "2/2 sinistro"]);
  expect(sent(w).workout.sets.map((s: any) => s.rest_s > 0)).toEqual([false, true, false, true]);
  expect(send(w, "left", "start", at(1))).toBe(w);
  expect(send(w, "right", "undo", at(1))).toBe(w);

  w = send(w, "right", "start", at(1));
  expect(shown(w).slice(0, 2)).toEqual([["a1:right", false, 30, at(1)], ["a1:left", false, 30, null]]);
  w = send(w, "right", "done", at(2), { duration_s: 60 });
  expect(shown(w).slice(0, 2)).toEqual([["a1:right", true, 30, null], ["a1:left", false, 30, null]]);
  expect(send(w, "right", "done", at(2), { duration_s: 5 })).toBe(w);
  expect(send(w, "right", "undo", at(2)).exercises[0]!.sets[0]).toMatchObject({ completed: false, duration_right_s: 30 });

  const done = send(send(w, "left", "start", at(3)), "left", "done", at(4), { duration_s: 50 });
  expect(done.exercises[0]!.sets[0]).toMatchObject({ completed: true, duration_right_s: 60, duration_left_s: 50, duration_s: 50, started_at: new Date(at(1)).toISOString(), ended_at: new Date(at(4)).toISOString() });
  // Undone, only the last side is to do again.
  expect(shown(send(done, "left", "undo", at(4))).slice(0, 2)).toEqual([["a1:right", true, 30, null], ["a1:left", false, 30, null]]);
});

test("the watch is told to beep only when it was chosen", () => {
  const sent = (beep?: boolean): any => watchSnapshot(workout(), { ...context, beep });
  expect(sent().workout).not.toHaveProperty("rest_beep");
  expect(sent(false).workout).not.toHaveProperty("rest_beep");
  expect(sent(true).workout.rest_beep).toBe(true);
});

test("the speed of the pushes is measured unless the profile says no", () => {
  const squat = (pushSpeed?: boolean): any => {
    const w = workout();
    w.exercises[0]!.exercise = { ...w.exercises[0]!.exercise, source: "builtin", source_ref: "Barbell_Squat" };
    return (watchSnapshot(w, { ...context, pushSpeed }) as any).workout.exercises[0].speed;
  };
  expect([squat(), squat(true), squat(false)]).toEqual([true, true, false]);
});

test("sets that arrive after a workout was finished on hold keep its pause", () => {
  const before = pauseWorkout(applyWatchEvent(workout(), done("w1", 10, 10, 5), usual, at(5)), at(10));
  const after = restoreFinished(finishWorkout(before, at(60)), before, [done("a1", 12.5, 10, 50, 2)], usual, at(61));
  expect([after.ended_at, after.pauses]).toEqual([new Date(at(50)).toISOString(), [{ started_at: new Date(at(10)).toISOString(), ended_at: new Date(at(50)).toISOString() }]]);
});

test("on hold the watch counts no rest, and a set done there resumes", () => {
  const w = pauseWorkout(applyWatchEvent(workout(), done("w1", 10, 10, 1), usual, at(1)), at(1.5));
  expect(snap(w).workout.rest_end_ms).toBeNull();
  const next = applyWatchEvent(w, done("a1", 12.5, 10, 30, 2), usual, at(30));
  expect(next.pauses!.at(-1)!.ended_at).toBe(new Date(at(30)).toISOString());
  expect(snap(next).workout.rest_end_ms).toBe(at(30) + 90_000);
});
