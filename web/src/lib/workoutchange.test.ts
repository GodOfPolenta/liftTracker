// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Exercise, Workout, WorkoutSet } from "./types";
import { nextSet, restState } from "./workout";
import { applyChange, difference, forAssistant, newNext, newOrder, type WorkoutChange } from "./workoutchange";

const NOW = Date.parse("2026-12-29T18:00:00Z");
const exercise = (id: string, mode: Exercise["default_load_mode"] = "total"): Exercise => ({
  id,
  source: "builtin",
  name_en: id,
  equipment_kinds: [],
  primary_muscles: [],
  secondary_muscles: [],
  tracking_type: "weight_reps",
  default_load_mode: mode,
});
const catalog = new Map([exercise("bench"), exercise("row"), exercise("curl", "per_hand")].map((e) => [e.id, e]));

const set = (id: string, completed: boolean, more: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id,
  position: 1,
  set_type: "normal",
  load_kg: 60,
  load_mode: "total",
  reps: 8,
  completed,
  started_at: null,
  ended_at: completed ? "2026-12-29T17:55:00Z" : null,
  origin: "manual",
  rest_planned_s: 90,
  ...more,
});

const workout = (more: Partial<Workout> = {}): Workout => ({
  schema: "lifttracker.workout/1",
  id: "w",
  name: "Push",
  started_at: "2026-12-29T17:30:00Z",
  ended_at: null,
  time_zone: "UTC",
  notes: null,
  source: "app",
  app_version: "x",
  exercises: [
    { id: "e1", position: 1, exercise: { id: "bench", name: "bench", source: "builtin" }, notes: null, sets: [set("a", true), set("b", false), set("c", false)] },
    { id: "e2", position: 2, exercise: { id: "row", name: "row", source: "builtin" }, notes: null, sets: [set("d", false), set("e", false)] },
  ],
  recordings: [],
  updated_at: "2026-12-29T17:55:00Z",
  ...more,
});

const change = (more: Partial<WorkoutChange>): WorkoutChange => ({ sets: {}, remove_sets: [], add_sets: [], add_exercises: [], remove: [], ...more });
const apply = (w: Workout, c: WorkoutChange) => applyChange(w, c, catalog, 120, NOW);
const text = (s: WorkoutSet) => `${s.load_kg}x${s.reps}${s.completed ? "!" : ""}`;
const shape = (w: Workout) => w.exercises.map((e) => `${e.exercise.id}: ${e.sets.map(text).join(" ")}`);

test("a failed set and lighter ones after it", () => {
  const w = workout();
  const c = change({ sets: { b: { reps: 5, completed: true }, c: { load_kg: 55 }, d: { load_kg: 50 }, e: { load_kg: 50 } } });
  const after = apply(w, c);
  expect(shape(after)).toEqual(["bench: 60x8! 60x5! 55x8", "row: 50x8 50x8"]);
  expect(nextSet(after)?.set.id).toBe("c");
  expect(difference(w, after, text).map((e) => e.sets)).toEqual([
    [
      { numbers: [2], warmup: false, before: "60x8", after: "60x5!" },
      { numbers: [3], warmup: false, before: "60x8", after: "55x8" },
    ],
    [{ numbers: [1, 2], warmup: false, before: "60x8", after: "50x8" }],
  ]);
  expect(shape(w)[0]).toBe("bench: 60x8! 60x8 60x8");
});

test("a set ticked afterwards has no time, so the rest that runs is still the one of the last set", () => {
  const after = apply(workout(), change({ sets: { b: { completed: true } } }));
  expect(after.exercises[0]!.sets[1]!.ended_at).toBeNull();
  expect(restState(after, NOW)?.since).toBe(Date.parse("2026-12-29T17:55:00Z"));
  expect(apply(after, change({ sets: { a: { completed: false } } })).exercises[0]!.sets[0]!.ended_at).toBeNull();
});

test("the set to do, when it is the only one told, was done when the person said so", () => {
  const said = "2026-12-29T17:59:00Z";
  const during = (c: WorkoutChange) => applyChange(workout(), c, catalog, 120, NOW, said);
  const after = during(change({ sets: { b: { reps: 5, completed: true }, c: { load_kg: 55 } } }));
  expect(restState(after, NOW)).toMatchObject({ since: Date.parse(said), remainingS: 30 });
  expect(applyChange(after, change({ sets: { b: { reps: 5, completed: true } } }), catalog, 120, NOW, "2026-12-29T17:59:30Z")).toEqual(after);
  const many = during(change({ sets: { b: { completed: true }, c: { completed: true } } }));
  expect(many.exercises[0]!.sets.map((s) => s.ended_at)).toEqual(["2026-12-29T17:55:00Z", null, null]);
  expect(during(change({ sets: { d: { completed: true } } })).exercises[1]!.sets[0]!.ended_at).toBeNull();
});

test("the same change twice gives the same workout, and what was ticked in the meantime stays", () => {
  const c = change({
    sets: { c: { load_kg: 55 } },
    remove_sets: ["e"],
    add_sets: [{ exercise: "e1", sets: [{ id: "n", completed: true, reps: 6, load_kg: 60 }] }],
    add_exercises: [{ id: "x", exercise_id: "curl", in_place_of: null, sets: [{ id: "y", completed: false, reps: 10, load_kg: 12 }] }],
  });
  const ticked = workout();
  ticked.exercises[0]!.sets[1] = set("b", true);
  const once = apply(ticked, c);
  expect(shape(once)).toEqual(["bench: 60x8! 60x8! 60x6! 55x8", "row: 60x8", "curl: 12x10"]);
  expect(once.exercises[2]!.sets[0]!.load_mode).toBe("per_hand");
  expect(apply(once, c)).toEqual(once);
  expect(difference(once, apply(once, c), text)).toEqual([]);
});

test("an exercise in the place of another one keeps the sets already done", () => {
  const w = workout();
  const c = change({ add_exercises: [{ id: "x", exercise_id: "curl", in_place_of: "e1", sets: [{ id: "y", completed: false, reps: 10, load_kg: 12 }] }] });
  const after = apply(w, c);
  expect(shape(after)).toEqual(["bench: 60x8!", "curl: 12x10", "row: 60x8 60x8"]);
  expect(after.exercises[1]!.sets[0]!.rest_planned_s).toBe(90);
  expect(apply(after, c)).toEqual(after);
  expect(difference(w, after, text).map((e) => [e.exercise.exercise.id, e.is])).toEqual([["bench", "there"], ["curl", "new"]]);
});

test("sets keep the number the person sees now", () => {
  const w = workout();
  const after = apply(w, change({ remove_sets: ["b"], sets: { c: { load_kg: 55 } } }));
  expect(difference(w, after, text)[0]!.sets.map((s) => [s.numbers, s.after])).toEqual([[[2], null], [[3], "55x8"]]);
});

test("an exercise taken away, or left without sets, goes", () => {
  const w = workout();
  expect(shape(apply(w, change({ remove: ["e2"] })))).toEqual(["bench: 60x8! 60x8 60x8"]);
  const after = apply(w, change({ remove_sets: ["d", "e"] }));
  expect(shape(after)).toHaveLength(1);
  expect(difference(w, after, text)).toMatchObject([{ is: "gone", sets: [{ numbers: [1, 2], before: "60x8", after: null }] }]);
});

test("a finished workout never gets sets still to do, and keeps its end", () => {
  const done = workout({ ended_at: "2026-12-29T18:30:00Z", exercises: [{ ...workout().exercises[0]!, sets: [set("a", true)] }] });
  const after = apply(
    done,
    change({
      sets: { gone: { reps: 1 } },
      add_sets: [{ exercise: "e1", sets: [{ id: "n", completed: false, reps: 6 }, { id: "m", completed: true, reps: 7, load_kg: 60 }] }],
      add_exercises: [{ id: "x", exercise_id: "curl", in_place_of: null, sets: [{ id: "y", completed: false }] }],
    }),
  );
  expect(shape(after)).toEqual(["bench: 60x8! 60x7!"]);
  expect(after.ended_at).toBe(done.ended_at);
});

test("reps of a set logged per side go on both sides, warm-ups go first", () => {
  const w = workout();
  w.exercises[1]!.sets[0] = set("d", false, { reps_left: 8, reps_right: 8 });
  const after = apply(w, change({ sets: { d: { reps: 6 } }, add_sets: [{ exercise: "e1", sets: [{ id: "n", set_type: "warmup", completed: false, reps: 5, load_kg: 40 }] }] }));
  expect(after.exercises[1]!.sets[0]).toMatchObject({ reps: 6, reps_left: 6, reps_right: 6 });
  expect(shape(after)[0]).toBe("bench: 40x5 60x8! 60x8 60x8");
});

test("heart rate, speed and answers on how it went are not sent", () => {
  const w = workout({ heart_rate: { source: "watch", started_at: "x", t_s: [0], bpm: [99] }, feedback: { pain: 7 } });
  w.exercises[0]!.sets[0]!.pushes = [];
  const sent = JSON.stringify(forAssistant(w));
  expect(sent).not.toMatch(/heart_rate|feedback|pushes/);
  expect(sent).toContain('"id":"a"');
});

test("what was done while the change waited stays as it was logged", () => {
  const w = workout();
  const all = w.exercises.flatMap((e) => e.sets);
  const [first, second] = w.exercises;
  const change: WorkoutChange = {
    sets: Object.fromEntries(all.filter((s) => !s.completed).map((s) => [s.id, { load_kg: 40 }])),
    remove_sets: [],
    add_sets: [],
    add_exercises: [],
    remove: [second!.id],
    done: all.filter((s) => s.completed).map((s) => s.id),
    note: "Bench at 40 kg: tired",
  };
  // Meanwhile the next set of the first exercise and one of the second were ticked.
  const ticked = new Set([first!.sets.find((s) => !s.completed)!.id, second!.sets.find((s) => !s.completed)!.id]);
  const meanwhile = { ...w, exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => (ticked.has(s.id) ? { ...s, completed: true, load_kg: 62.5 } : s)) })) };
  const after = applyChange(meanwhile, change, catalog, 90, NOW);
  const loads = after.exercises.flatMap((e) => e.sets).filter((s) => ticked.has(s.id));
  expect(loads.map((s) => [s.completed, s.load_kg])).toEqual([[true, 62.5], [true, 62.5]]);
  expect(after.exercises.find((e) => e.id === second!.id)!.sets.every((s) => s.completed)).toBe(true);
  // Also when the change says that they were done in another way, and for a set the person added.
  const told = { ...change, remove: [], sets: Object.fromEntries([...ticked].map((id) => [id, { reps: 1, completed: true }])) };
  expect(applyChange(meanwhile, told, catalog, 90, NOW).exercises.flatMap((e) => e.sets).filter((s) => ticked.has(s.id)).map((s) => s.reps)).toEqual([8, 8]);
  const added = { ...meanwhile, exercises: meanwhile.exercises.map((e) => (e.id === second!.id ? { ...e, sets: [...e.sets, set("mine", true)] } : e)) };
  expect(applyChange(added, change, catalog, 90, NOW).exercises.some((e) => e.sets.some((s) => s.id === "mine"))).toBe(true);
  expect(applyChange({ ...meanwhile }, { ...change, remove_sets: [...ticked] }, catalog, 90, NOW).exercises[0]!.sets.some((s) => ticked.has(s.id))).toBe(true);
});

test("the reason goes into the notes once, after what the person wrote", () => {
  const change: WorkoutChange = { sets: {}, remove_sets: [], add_sets: [], add_exercises: [], remove: [], note: "Bench at 55 kg: tired" };
  const once = applyChange(workout({ notes: "Slept badly" }), change, catalog, 90, NOW);
  expect(once.notes).toBe("Slept badly\nBench at 55 kg: tired");
  expect(applyChange(once, change, catalog, 90, NOW).notes).toBe(once.notes);
  expect(applyChange(workout({ notes: null }), change, catalog, 90, NOW).notes).toBe(change.note);
});

test("a set the person said they did ends the pause of the workout", () => {
  const w = workout({ exercises: [{ id: "e", position: 1, exercise: { id: "bench", name: "bench", source: "builtin" }, notes: null, sets: [set("a", false), set("b", false)] }], pauses: [{ started_at: "2026-12-29T17:40:00.000Z", ended_at: null }] });
  const change: WorkoutChange = { sets: { a: { completed: true } }, remove_sets: [], add_sets: [], add_exercises: [], remove: [] };
  expect(applyChange(w, change, catalog, 90, NOW, "2026-12-29T17:58:00Z").pauses).toEqual([{ started_at: "2026-12-29T17:40:00.000Z", ended_at: "2026-12-29T17:58:00.000Z" }]);
  expect(applyChange(w, { ...change, sets: { a: { reps: 5 } } }, catalog, 90, NOW, "2026-12-29T17:58:00Z").pauses![0]!.ended_at).toBeNull();
});

test("a set held on each side: new ones have both, and a side already held keeps its time", () => {
  const bridge: Exercise = { ...exercise("bridge"), tracking_type: "duration", unilateral: true };
  const known = new Map([...catalog, ["bridge", bridge] as const]);
  const added = applyChange(workout(), change({ add_exercises: [{ id: "x", exercise_id: "bridge", in_place_of: null, sets: [{ id: "n", duration_s: 40 }] }] }), known, 120, NOW);
  const made = added.exercises.at(-1)!.sets[0]!;
  expect(made).toMatchObject({ duration_s: 40, duration_right_s: 40, duration_left_s: 40 });
  const half: Workout = { ...added, exercises: added.exercises.map((e) => (e.id === "x" ? { ...e, sets: [{ ...made, duration_right_s: 20, duration_s: 20, right_since: "2026-12-29T17:59:00.000Z" }] } : e)) };
  expect(applyChange(half, change({ sets: { n: { duration_s: 45 } } }), known, 120, NOW).exercises.at(-1)!.sets[0]).toMatchObject({ duration_s: 20, duration_right_s: 20, duration_left_s: 45 });
});

test("two exercises that change places keep notes, goals and their link to the routine", () => {
  const w = workout();
  const plan = { set_type: "normal" as const, reps_min: 6, reps_max: 10 };
  const [bench, row] = w.exercises as [Workout["exercises"][0], Workout["exercises"][0]];
  Object.assign(bench, { notes: "Elbows in", planned_key: "k1", sets: [set("a", false, { rest_planned_s: 75, planned: plan })] });
  Object.assign(row, { notes: "Slow", session_notes: "Left grip", planned_key: "k2", sets: [set("d", false, { planned: { ...plan, reps_min: 10, reps_max: 12 } })] });
  const c = change({
    add_exercises: [
      { id: "x", exercise_id: "row", in_place_of: "e1", rest_s: 90, sets: [{ id: "x1", reps: 10, load_kg: 50 }] },
      { id: "y", exercise_id: "bench", in_place_of: "e2", session_notes: "After the row", sets: [{ id: "y1", reps: 5, load_kg: 60 }] },
    ],
  });
  const after = apply(w, c);
  expect(after.exercises).toMatchObject([
    { id: "x", notes: "Slow", session_notes: "Left grip", planned_key: "k2", sets: [{ rest_planned_s: 90, planned: { reps_min: 10, reps_max: 12 } }] },
    // Fewer reps than its range: what was approved is the goal of today.
    { id: "y", notes: "Elbows in", session_notes: "After the row", planned_key: "k1", sets: [{ rest_planned_s: 90, planned: { reps_min: 5, reps_max: 5 } }] },
  ]);
  expect(apply(after, c)).toEqual(after);
});

test("another exercise starts without the notes of the one it replaces, with its goal", () => {
  const w = workout();
  Object.assign(w.exercises[1]!, { notes: "Slow", planned_key: "k2", sets: [set("d", false, { planned: { set_type: "normal", reps_min: 8, reps_max: 12 } })] });
  const after = apply(w, change({ add_exercises: [{ id: "x", exercise_id: "curl", in_place_of: "e2", sets: [{ id: "x1", reps: 10, load_kg: 12 }] }] }));
  expect(after.exercises[1]).toMatchObject({ notes: null, planned_key: null, sets: [{ rest_planned_s: 90, planned: { reps_min: 8, reps_max: 12 } }] });
});

test("rest and note of an exercise that is there", () => {
  const w = workout();
  w.exercises[1]!.session_notes = "Mine";
  const c = change({ exercises: [{ id: "e1", rest_s: 150 }, { id: "e2", session_notes: "Mine, with the straps", was: "Mine" }] });
  const after = apply(w, c);
  expect(after.exercises[0]!.sets.map((s) => s.rest_planned_s)).toEqual([150, 150, 150]);
  expect(after.exercises[1]!.session_notes).toBe("Mine, with the straps");
  expect(difference(w, after, text)).toMatchObject([
    { is: "there", sets: [], rest: { before: 90, after: 150 }, note: null },
    { is: "there", sets: [], rest: null, note: { before: "Mine", after: "Mine, with the straps" } },
  ]);
  expect(apply(after, c)).toEqual(after);
});

test("a session note written while the change waited stays", () => {
  const w = workout();
  w.exercises[0]!.session_notes = "Shoulder fine";
  const c = change({ exercises: [{ id: "e1", session_notes: "Pause at the bottom", was: "" }] });
  const after = apply(w, c);
  expect(after.exercises[0]!.session_notes).toBe("Shoulder fine\nPause at the bottom");
  expect(apply(after, c)).toEqual(after);
  expect(apply(w, change({ exercises: [{ id: "e1", session_notes: "", was: "Shoulder fine" }] })).exercises[0]!.session_notes).toBeUndefined();
});

const three = () => {
  const w = workout();
  w.exercises.push({ id: "e3", position: 3, exercise: { id: "curl", name: "curl", source: "builtin" }, notes: "Slow", sets: [set("f", false), set("g", false)] });
  return w;
};
const layout = (w: Workout) => w.exercises.map((e) => `${e.id}:${e.superset_group ?? "-"}`).join(" ");

test("another order, a superset made and undone", () => {
  const w = three();
  const c = change({ order: [["e1"], ["e3", "e2"]], exercises: [{ id: "e2", rest_s: 100 }] });
  const pair = apply(w, c);
  expect(layout(pair)).toBe("e1:- e3:1 e2:1");
  expect(pair.exercises.map((e) => e.sets.at(-1)!.rest_planned_s)).toEqual([90, 0, 100]);
  expect(pair.exercises[1]!.notes).toBe("Slow");
  expect(newOrder(w, pair)).toMatchObject({ exercises: [{ id: "e1" }, { id: "e3" }, { id: "e2" }], regrouped: true });
  expect(apply(pair, c)).toEqual(pair);
  const alone = apply(pair, change({ order: [["e1"], ["e2"], ["e3"]] }));
  expect(layout(alone)).toBe("e1:- e2:- e3:-");
  expect(alone.exercises[2]!.sets[0]!.rest_planned_s).toBe(100);
  expect(newOrder(pair, alone)?.regrouped).toBe(true);
  expect(newOrder(w, apply(w, change({ order: [["e1"], ["e3"], ["e2"]] })))?.regrouped).toBe(false);
  expect(newOrder(w, w)).toBeNull();
  expect(newOrder(w, apply(w, change({ sets: { b: { reps: 5 } } })))).toBeNull();
});

test("a new order with one replaced, one added and one the person added meanwhile", () => {
  const w = three();
  const c = change({
    add_exercises: [
      { id: "x", exercise_id: "curl", in_place_of: "e1", sets: [{ id: "x1", reps: 10, load_kg: 10 }] },
      { id: "y", exercise_id: "row", in_place_of: null, sets: [{ id: "y1", reps: 10, load_kg: 40 }] },
    ],
    order: [["e2"], ["e1", "y"], ["e3"]],
  });
  w.exercises.push({ id: "mine", position: 4, exercise: { id: "bench", name: "bench", source: "builtin" }, notes: null, sets: [set("m", false)] });
  const after = apply(w, c);
  // The set done of the first one stands on its own, before what took its place.
  expect(layout(after)).toBe("e2:- e1:- x:1 y:1 e3:- mine:-");
  expect(apply(after, c)).toEqual(after);
});

test("an exercise to do before the one that was begun", () => {
  const w = three();
  const c = change({ next: "e3" });
  const after = apply(w, c);
  expect(nextSet(after)?.exercise.id).toBe("e3");
  expect(newNext(w, after)?.id).toBe("e3");
  expect(newNext(w, w)).toBeNull();
  expect(apply(after, c)).toEqual(after);
});

test("reps for each side, and the rest between warm-ups", () => {
  const w = workout();
  w.exercises[1]!.sets.unshift(set("w1", false, { set_type: "warmup", rest_planned_s: 60 }), set("w2", false, { set_type: "warmup", rest_planned_s: 90 }));
  const c = change({ exercises: [{ id: "e2", per_side: true, warmup_rest_s: 45 }] });
  const after = apply(w, c);
  expect(after.exercises[1]!.sets.map((s) => [s.reps_left, s.reps_right, s.rest_planned_s])).toEqual([[8, 8, 45], [8, 8, 90], [8, 8, 90], [8, 8, 90]]);
  expect(difference(w, after, text)[0]!.warmupRest).toEqual({ before: 60, after: 45 });
  expect(apply(after, c)).toEqual(after);
});
