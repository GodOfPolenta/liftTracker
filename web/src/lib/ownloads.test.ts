// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ownLoads } from "./ownloads";
import type { Exercise, LoadMode, RoutineSet, SetType, Workout, WorkoutSet } from "./types";

const press: Exercise = { id: "press", source: "builtin", name_en: "Bench press", equipment_kinds: ["barbell"], primary_muscles: [], secondary_muscles: [], tracking_type: "weight_reps", default_load_mode: "total" };
const others: Exercise[] = [{ ...press, id: "help", name_en: "Assisted pull-up" }, { ...press, id: "push", tracking_type: "reps_only" }];
const exercises = new Map([press, ...others].map((e) => [e.id, e]));
const NOW = Date.parse("2026-12-30T10:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const did = (days: number, sets: [number | null, number, SetType?, LoadMode?][], id = "press"): Workout =>
  ({ id: `w${days}`, started_at: ago(days), ended_at: ago(days), exercises: [{ id: "e", exercise: { id }, sets: sets.map(([load_kg, reps, set_type = "normal", load_mode = "total"], i) => ({ id: `${i}`, position: i, set_type, load_kg, load_mode, reps, completed: true }) as WorkoutSet) }] }) as unknown as Workout;
const plan = (sets: Partial<RoutineSet>[], id = "press") => ({ exercises: [{ key: "a", exercise_id: id, estimated: true, sets: sets.map((s) => ({ set_type: "normal" as const, load_kg: 999, load_mode: "total" as const, ...s })) }] });
const run = (content: ReturnType<typeof plan>, workouts: Workout[], loads: number[] = []) => ownLoads(content, { exercises, workouts, loadsFor: () => loads, stepFor: () => 2.5, now: NOW });
const loadsOf = (...a: Parameters<typeof run>) => run(...a).content.exercises[0]!.sets.map((s) => s.load_kg);
const for6 = plan([{ reps_min: 6, reps_max: 6 }]);

test("60 kg for 10 reps are 65 kg for 6", () => {
  expect(loadsOf(for6, [did(3, [[60, 10]])])).toEqual([65]);
});

test("never above what is possible, down to what the gym can make", () => {
  expect(loadsOf(for6, [did(3, [[60, 10]])], [20, 40, 62, 66])).toEqual([62]);
  expect(loadsOf(for6, [did(3, [[60, 10]])], [80, 100])).toEqual([null]);
});

test("the same reps as last time give a little less, not more", () => {
  expect(loadsOf(plan([{ reps_min: 8, reps_max: 10 }]), [did(3, [[60, 10]])])).toEqual([57.5]);
});

test("many reps do not promise a heavy load for few", () => {
  // 40 kg for 30 reps would be 65 kg for 6 by the formula alone.
  expect(loadsOf(for6, [did(3, [[40, 30]])])).toEqual([45]);
  expect(loadsOf(plan([{ reps_min: 30, reps_max: 30 }]), [did(3, [[40, 30]])], [39, 40])).toEqual([39]);
});

test("the best of the last three times counts, and an old one less", () => {
  expect(loadsOf(for6, [did(2, [[40, 10]]), did(9, [[60, 10]])])).toEqual([65]);
  expect(loadsOf(for6, [did(2, [[40, 10]]), did(5, [[40, 10]]), did(8, [[40, 10]]), did(11, [[90, 10]])])).toEqual([42.5]);
  expect(loadsOf(for6, [did(120, [[60, 10]])])).toEqual([57.5]);
});

test("warm-ups are left to the app, a drop set is lighter than the set before", () => {
  expect(loadsOf(plan([{ set_type: "warmup", reps_max: 8 }, { reps_max: 6 }, { set_type: "drop", reps_max: 12 }]), [did(3, [[60, 10], [90, 3, "warmup"]])])).toEqual([null, 65, 50]);
});

test("reps kept in reserve ask for less", () => {
  expect(loadsOf(plan([{ reps_max: 6, rir: 4 }]), [did(3, [[60, 10]])])).toEqual([57.5]);
});

test("one never done is missing; help of a machine and body weight stay as the last time", () => {
  expect(run(for6, []).missing).toEqual(["press"]);
  expect(loadsOf(for6, [])).toEqual([null]);
  expect(run(for6, [did(3, [[null, 10]])])).toMatchObject({ missing: [], content: { exercises: [{ sets: [{ load_kg: null }] }] } });
  expect(run(plan([{ reps_max: 6 }], "help"), [did(3, [[20, 10]], "help")]).missing).toEqual([]);
  expect(loadsOf(plan([{ reps_max: 6 }], "help"), [did(3, [[20, 10]], "help")])).toEqual([null]);
  expect(run(plan([{ reps_max: 6 }], "push"), []).missing).toEqual([]);
});

test("the way the load was written stays with it, and an old guess is no longer one", () => {
  const { content } = run(for6, [did(3, [[60, 10, "normal", "per_side"]])], [1, 2]);
  expect(content.exercises[0]!.sets[0]).toMatchObject({ load_kg: 65, load_mode: "per_side" });
  expect("estimated" in content.exercises[0]!).toBe(false);
});
