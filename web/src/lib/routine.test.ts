// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { addRoutineExercise, changeRoutineExercise, moveRoutineExercise, nextKey, normalizeContent, repsText } from "./routine";
import type { Exercise, RoutineContent } from "./types";

const curl: Exercise = {
  id: "curl",
  source: "builtin",
  name_en: "Curl",
  equipment_kinds: ["fixed_weight"],
  primary_muscles: [],
  secondary_muscles: [],
  tracking_type: "weight_reps",
  default_load_mode: "per_hand",
};
const plank: Exercise = { ...curl, id: "plank", name_en: "Plank", tracking_type: "duration" };

test("keys stay unique after removing and adding", () => {
  let c: RoutineContent = { exercises: [] };
  c = addRoutineExercise(c, curl, 90);
  c = addRoutineExercise(c, plank, 90);
  expect(c.exercises.map((e) => e.key)).toEqual(["e1", "e2"]);
  c = changeRoutineExercise(c, "e1", () => null);
  expect(nextKey(c)).toBe("e3");
  c = addRoutineExercise(c, curl, 90);
  expect(c.exercises.map((e) => e.key)).toEqual(["e2", "e3"]);
  expect(c.exercises[1]!.sets).toHaveLength(3);
  expect(c.exercises[1]!.sets[0]!.load_mode).toBe("per_hand");
  expect(c.exercises[0]!.sets[0]!.load_mode).toBeNull();
});

test("moving and normalising", () => {
  let c: RoutineContent = { exercises: [] };
  c = addRoutineExercise(addRoutineExercise(c, curl, 90), plank, 90);
  expect(moveRoutineExercise(c, "e2", -1).exercises.map((e) => e.key)).toEqual(["e2", "e1"]);
  expect(moveRoutineExercise(c, "e1", -1)).toBe(c);
  c = changeRoutineExercise(c, "e1", (e) => ({
    ...e,
    sets: [
      { set_type: "normal", load_kg: 12, load_mode: null, reps_min: 12, reps_max: 8 },
      { set_type: "normal", load_kg: null, load_mode: "per_hand", reps_max: 10 },
    ],
  }));
  const sets = normalizeContent(c, () => "per_hand").exercises[0]!.sets;
  expect(sets[0]).toMatchObject({ load_kg: 12, load_mode: "per_hand", reps_min: 8, reps_max: 12 });
  expect(sets[1]).toMatchObject({ load_kg: null, load_mode: null, reps_min: 10, reps_max: 10 });
});

test("planned reps read as a range or a single number", () => {
  expect(repsText({ reps_min: 8, reps_max: 10 })).toBe("8–10");
  expect(repsText({ reps_min: 5, reps_max: 5 })).toBe("5");
  expect(repsText({ reps_max: 12 })).toBe("12");
  expect(repsText(null)).toBe("");
});
