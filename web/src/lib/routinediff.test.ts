// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { en as words, type MessageKey } from "./messages";
import { diffRoutine, setsText } from "./routinediff";
import { unitsOf } from "./units";
import type { RoutineExercise, RoutineSet } from "./types";

const en = unitsOf({}, "en");
const say = (key: MessageKey) => words[key];
const set = (reps: number, load: number | null, type: RoutineSet["set_type"] = "normal"): RoutineSet => ({ set_type: type, reps_min: reps, reps_max: reps + 2, load_kg: load });
const ex = (key: string, id: string, sets: RoutineSet[], rest = 120): RoutineExercise => ({ key, exercise_id: id, rest_s: rest, notes: "", sets });

test("equal sets read together", () => {
  expect(setsText([set(6, 80), set(6, 80), set(10, 72.5)], unitsOf({}, "it"), say)).toBe("2 × 6–8 reps · 80 kg, 1 × 10–12 reps · 72,5 kg");
  expect(setsText([{ set_type: "normal", duration_s: 30 }], en, say)).toBe("1 × 0:30");
});

test("fixed days that change are told; none and an empty list are the same", () => {
  const same = [ex("e1", "squat", [set(6, 80)])];
  expect(diffRoutine({ exercises: same }, { exercises: same, weekdays: [1, 4] }, en, say).days).toEqual({ before: [], after: [1, 4] });
  expect(diffRoutine({ exercises: same }, { exercises: same, weekdays: [] }, en, say).days).toBeUndefined();
});

test("only what changes is told, before and after", () => {
  const before = { exercises: [ex("e1", "squat", [set(5, 40, "warmup"), set(6, 80), set(6, 80)]), ex("e2", "curl", [set(8, 20)]), ex("e3", "plank", [set(8, null)])] };
  const after = { exercises: [ex("e1", "squat", [set(5, 40, "warmup"), set(6, 82.5), set(6, 82.5)], 180), ex("e2", "curl", [set(8, 20)]), ex("e4", "row", [set(8, 50)])] };
  const d = diffRoutine(before, after, en, say);
  expect(d.same).toBe(1);
  expect(d.reordered).toBe(false);
  expect(d.changes.map((c) => [c.kind, c.exercise_id])).toEqual([["changed", "squat"], ["added", "row"], ["removed", "plank"]]);
  expect(d.changes[0]!.lines).toEqual([
    { what: "sets", before: "2 × 6–8 reps · 80 kg", after: "2 × 6–8 reps · 82.5 kg" },
    { what: "rest", before: "2:00", after: "3:00" },
  ]);
});

test("new keys, another order and an exercise in the place of another are recognised", () => {
  const before = { exercises: [ex("e1", "squat", [set(6, 80)]), ex("e2", "curl", [set(8, 20)])] };
  expect(diffRoutine(before, { exercises: [ex("a", "curl", [set(8, 20)]), ex("b", "squat", [set(6, 80)])] }, en, say)).toEqual({ changes: [], same: 2, reordered: true, regrouped: false });
  const swapped = diffRoutine(before, { exercises: [ex("e1", "squat", [set(6, 80)]), ex("e2", "hammer", [set(8, 20)])] }, en, say);
  expect(swapped.changes).toEqual([{ kind: "changed", exercise_id: "hammer", instead_of: "curl", lines: [] }]);
});

test("a change of the supersets is seen even when no exercise changes", () => {
  const plan = (...groups: (number | null)[]) => ({ exercises: groups.map((superset_group, i) => ({ ...ex(`e${i}`, `x${i}`, [set(8, 20)]), superset_group })) });
  expect(diffRoutine(plan(null, null, null), plan(1, 1, null), en, say)).toMatchObject({ changes: [], regrouped: true });
  expect(diffRoutine(plan(1, 1, 2, 2), plan(3, 3, 1, 1), en, say).regrouped).toBe(false);
  expect(diffRoutine(plan(1, 1, 2, 2), plan(1, 1, 1, 1), en, say).regrouped).toBe(true);
});

test("whatever the workout follows is told when it changes", () => {
  const plan = (change: Partial<RoutineSet>, notes = "") => ({ notes, exercises: [ex("e1", "squat", [{ ...set(5, 70), load_mode: "total", ...change }])] });
  const after = (change: Partial<RoutineSet>) => diffRoutine(plan({}), plan(change), en, say).changes[0]?.lines[0]?.after;
  expect(after({ load_mode: "per_side" })).toBe("1 × 5–7 reps · 70 kg per side of the bar");
  expect(after({ set_type: "failure" })).toBe("1 × 5–7 reps · 70 kg · Failure");
  expect(after({ rest_s: 0 })).toBe("1 × 5–7 reps · 70 kg · Rest 0:00");
  expect(diffRoutine(plan({}), plan({}, "slow"), en, say)).toMatchObject({ changes: [], notes: { before: "", after: "slow" } });
  expect(diffRoutine(plan({}), plan({}), en, say)).toEqual({ changes: [], same: 1, reordered: false, regrouped: false });
});

test("a time of one side says so", () => {
  const sets: RoutineSet[] = [1, 2].map(() => ({ set_type: "normal", duration_s: 45 }));
  const say = (key: MessageKey) => words[key];
  const u = unitsOf({}, "en");
  expect(setsText(sets, u, say, true)).toBe("2 × 0:45 each side");
  expect(setsText(sets, u, say)).toBe("2 × 0:45");
});

test("the smallest increase of an exercise is said only where there is one", () => {
  const item = { key: "a", exercise_id: "x", sets: [] };
  const lines = (a: number | null | undefined, b: number | null | undefined) =>
    diffRoutine({ exercises: [{ ...item, increase_kg: a }] }, { exercises: [{ ...item, increase_kg: b }] }, en, say).changes.flatMap((c) => c.lines);
  expect(lines(undefined, null)).toEqual([]);
  expect(lines(undefined, 5)).toEqual([{ what: "increase", before: "automatic", after: "at least 5 kg" }]);
  expect(lines(5, 0)).toEqual([{ what: "increase", before: "at least 5 kg", after: "never" }]);
});
