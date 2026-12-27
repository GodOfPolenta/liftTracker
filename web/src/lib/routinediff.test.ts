// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { diffRoutine, setsText } from "./routinediff";
import { unitsOf } from "./units";
import type { RoutineExercise, RoutineSet } from "./types";

const en = unitsOf({}, "en");
const set = (reps: number, load: number | null, type: RoutineSet["set_type"] = "normal"): RoutineSet => ({ set_type: type, reps_min: reps, reps_max: reps + 2, load_kg: load });
const ex = (key: string, id: string, sets: RoutineSet[], rest = 120): RoutineExercise => ({ key, exercise_id: id, rest_s: rest, notes: "", sets });

test("equal sets read together", () => {
  expect(setsText([set(6, 80), set(6, 80), set(10, 72.5)], unitsOf({}, "it"))).toBe("2 × 6–8 · 80 kg, 1 × 10–12 · 72,5 kg");
  expect(setsText([{ set_type: "normal", duration_s: 30 }], en)).toBe("1 × 0:30");
});

test("only what changes is told, before and after", () => {
  const before = { exercises: [ex("e1", "squat", [set(5, 40, "warmup"), set(6, 80), set(6, 80)]), ex("e2", "curl", [set(8, 20)]), ex("e3", "plank", [set(8, null)])] };
  const after = { exercises: [ex("e1", "squat", [set(5, 40, "warmup"), set(6, 82.5), set(6, 82.5)], 180), ex("e2", "curl", [set(8, 20)]), ex("e4", "row", [set(8, 50)])] };
  const d = diffRoutine(before, after, en);
  expect(d.same).toBe(1);
  expect(d.reordered).toBe(false);
  expect(d.changes.map((c) => [c.kind, c.exercise_id])).toEqual([["changed", "squat"], ["added", "row"], ["removed", "plank"]]);
  expect(d.changes[0]!.lines).toEqual([
    { what: "sets", before: "2 × 6–8 · 80 kg", after: "2 × 6–8 · 82.5 kg" },
    { what: "rest", before: "2:00", after: "3:00" },
  ]);
});

test("new keys, another order and an exercise in the place of another are recognised", () => {
  const before = { exercises: [ex("e1", "squat", [set(6, 80)]), ex("e2", "curl", [set(8, 20)])] };
  expect(diffRoutine(before, { exercises: [ex("a", "curl", [set(8, 20)]), ex("b", "squat", [set(6, 80)])] }, en)).toEqual({ changes: [], same: 2, reordered: true, regrouped: false });
  const swapped = diffRoutine(before, { exercises: [ex("e1", "squat", [set(6, 80)]), ex("e2", "hammer", [set(8, 20)])] }, en);
  expect(swapped.changes).toEqual([{ kind: "changed", exercise_id: "hammer", instead_of: "curl", lines: [] }]);
});

test("a change of the supersets is seen even when no exercise changes", () => {
  const plan = (...groups: (number | null)[]) => ({ exercises: groups.map((superset_group, i) => ({ ...ex(`e${i}`, `x${i}`, [set(8, 20)]), superset_group })) });
  expect(diffRoutine(plan(null, null, null), plan(1, 1, null), en)).toMatchObject({ changes: [], regrouped: true });
  expect(diffRoutine(plan(1, 1, 2, 2), plan(3, 3, 1, 1), en).regrouped).toBe(false);
  expect(diffRoutine(plan(1, 1, 2, 2), plan(1, 1, 1, 1), en).regrouped).toBe(true);
});
