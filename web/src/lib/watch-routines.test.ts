// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Exercise, Routine, Workout } from "./types";
import { unitsOf } from "./units";
import { applyWatchEvent, type WatchEvent } from "./watch";
import { begunWorkout, contentOf, endedWorkout, keptLists, prepareRoutines } from "./watch-routines";
import { setsInOrder, updateSet } from "./workout";

const NOW = new Date(2026, 11, 30, 18, 5).getTime();
const HOUR = 3_600_000;

const catalog = new Map(
  ["press", "row"].map((id): [string, Exercise] => [
    id,
    { id, source: "builtin", name_en: id, name_it: `${id} it`, equipment_kinds: ["barbell"], primary_muscles: [], secondary_muscles: [], tracking_type: "weight_reps", default_load_mode: "total" },
  ]),
);
const plan = (exercise_id: string, group: number | null = null) => ({
  key: exercise_id, exercise_id, superset_group: group, rest_s: 90, notes: null,
  sets: [{ set_type: "normal" as const, load_kg: 40, reps_min: 8, reps_max: 10 }, { set_type: "normal" as const, load_kg: 40, reps_min: 8, reps_max: 10 }],
});
const routine = (id: string, more: object = {}, exercises = [plan("press", 1), plan("row", 1)]) =>
  ({ id, name: id.toUpperCase(), revision: 1, position: 0, updated_at: "2026-12-01T10:00:00Z", content: { exercises, ...more } }) as unknown as Routine;

const prepare = (routines: Routine[], workouts: Workout[] = [], now = NOW) =>
  prepareRoutines(
    { routines, workouts, exercises: catalog, gym: undefined, locale: "it", naming: "it", units: unitsOf({}, "it"), start: { timeZone: "Europe/Rome" } },
    now,
  );
const event = (more: Partial<WatchEvent>): WatchEvent => ({ seq: 1, workout: "new", type: "begin", at_ms: NOW, ...more });

test("every routine is ready to show, with the order and the reason of each of the next days", () => {
  // Wednesday the 30th; "legs" was planned for last Friday.
  const { message, prepared } = prepare([routine("push", { weekdays: [3] }), routine("legs", { weekdays: [5] }), routine("empty", {}, [])]) as any;
  expect(message.routines.map((r: any) => r.workout.name)).toEqual(["PUSH", "LEGS"]);
  expect(message.routines[0].about).toMatch(/^2 esercizi, circa \d+ min$/);
  expect(message.routines[0].workout.sets.map((s: any) => [s.ex, s.done])).toEqual([[0, false], [1, false], [0, false], [1, false]]);
  expect(Object.keys(message.days)).toHaveLength(7);
  expect(message.days["2026-12-30"]).toEqual([[0, "In programma oggi"], [1, "Era in programma venerdì"]]);
  expect(message.days["2027-01-01"][0]).toEqual([1, "In programma oggi"]);
  expect(prepared.workouts.map((w: Workout) => w.id)).toEqual(message.routines.map((r: any) => r.workout.id));
});

test("the same routines give the same content, whatever the ids", () => {
  const list = [routine("push")];
  expect(contentOf(prepare(list))).toBe(contentOf(prepare(list, [], NOW + 60_000)));
  // Also what the watch does not show.
  const noted = structuredClone(list);
  noted[0]!.content.exercises[0]!.notes = "Slowly";
  expect(contentOf(prepare(list))).not.toBe(contentOf(prepare(noted)));
  expect(contentOf(prepare(list))).not.toBe(contentOf(prepare([routine("push", {}, [plan("press")])])));
});

test("a workout begun on the watch is the prepared one, with the ids of the watch in the order of the sets", () => {
  const { prepared } = prepare([routine("push")]);
  const from = prepared.workouts[0]!;
  const sets = ["s1", "s2", "s3", "s4"];
  const w = begunWorkout(event({ from: from.id, sets }), [prepared], NOW + HOUR)!;
  expect(setsInOrder(w).map(({ set }) => set.id)).toEqual(sets);
  expect(w).toMatchObject({ id: "new", name: "PUSH", routine_id: "push", started_at: new Date(NOW).toISOString(), ended_at: null });
  expect(w.exercises[0]!.id).not.toBe(from.exercises[0]!.id);
  const sided = ["s1:right", "s1:left", "s2", "s3", "s4"];
  expect(setsInOrder(begunWorkout(event({ from: from.id, sets: sided }), [prepared], NOW)!).map(({ set }) => set.id)).toEqual(sets);
  // Never later than now; a list no longer here, or another number of sets, starts nothing.
  expect(begunWorkout(event({ from: from.id, sets, at_ms: NOW + 9 * HOUR }), [prepared], NOW)!.started_at).toBe(new Date(NOW).toISOString());
  expect(begunWorkout(event({ from: "gone", sets }), [prepared], NOW)).toBeNull();
  expect(begunWorkout(event({ from: from.id, sets: ["s1"] }), [prepared], NOW)).toBeNull();
});

test("it ends when it was finished, with the last set when it was forgotten, and without sets it is nothing", () => {
  const { prepared } = prepare([routine("push")]);
  const w = begunWorkout(event({ from: prepared.workouts[0]!.id, sets: ["s1", "s2", "s3", "s4"] }), [prepared], NOW)!;
  const later = NOW + 24 * HOUR;
  expect(endedWorkout(w, NOW + HOUR, undefined, null, later)).toBeNull();
  const set = new Date(NOW + HOUR).toISOString();
  const one = updateSet(w, w.exercises[0]!.id, "s1", { completed: true, ended_at: set }, "total", NOW + HOUR);
  expect(endedWorkout(one, NOW + 2 * HOUR, undefined, null, later)).toMatchObject({ ended_at: new Date(NOW + 2 * HOUR).toISOString(), exercises: [{ sets: [{ id: "s1" }] }] });
  expect(endedWorkout(one, NOW + 5 * HOUR, undefined, null, later)!.ended_at).toBe(set);
  expect(endedWorkout(one, NOW, undefined, null, later)!.ended_at).toBe(set);
});

test("the lists a watch may still start from are kept", () => {
  const lists = Array.from({ length: 30 }, (_, i) => ({ made: i, workouts: [] }));
  expect(keptLists(lists, {}).map((l) => l.made)).toEqual(lists.slice(10).map((l) => l.made));
  expect(keptLists(lists, { a: 28 }).map((l) => l.made)).toEqual([28, 29]);
  expect(keptLists(lists, { a: 2, b: 28 }).map((l) => l.made)).toEqual([2, ...lists.slice(10).map((l) => l.made)]);
});

test("a set held on each side is begun on the watch as two entries of one set", () => {
  catalog.set("bridge", { ...catalog.get("row")!, id: "bridge", tracking_type: "duration", unilateral: true });
  const held = { ...plan("bridge"), sets: [{ set_type: "normal" as const, duration_s: 45 }] };
  const { message, prepared } = prepare([routine("core", {}, [held as never, plan("row")])]) as any;
  const from = prepared.workouts[0] as Workout;
  const ids = message.routines[0].workout.sets.map((s: any) => s.id);
  const [first] = setsInOrder(from).map(({ set }) => set.id);
  expect(ids.slice(0, 2)).toEqual([`${first}:right`, `${first}:left`]);
  let w = begunWorkout(event({ from: from.id, sets: ["s1:right", "s1:left", "s2", "s3"] }), [prepared], NOW)!;
  w = applyWatchEvent(w, event({ type: "done", set: "s1:right", duration_s: 41, at_ms: NOW + 60_000 }), () => "total", NOW + HOUR);
  w = applyWatchEvent(w, event({ type: "done", set: "s1:left", duration_s: 44, at_ms: NOW + 120_000 }), () => "total", NOW + HOUR);
  expect(w.exercises[0]!.sets[0]).toMatchObject({ completed: true, duration_right_s: 41, duration_left_s: 44, duration_s: 41 });
});
