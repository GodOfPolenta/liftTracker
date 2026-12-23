// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { customExercise, KINDS } from "./custom";
import { fieldsOf } from "./tracking";

test("an exercise of the user is logged with the fields of its kind", () => {
  const fields = KINDS.map((k) => fieldsOf(customExercise(" Sled push ", k, "quadriceps")));
  expect(fields.map((f) => [f.weight, f.reps, f.duration])).toEqual([[true, true, null], [true, true, null], [false, true, null], [false, false, "s"]]);
  expect(customExercise(" Sled push ", "per_hand", null)).toMatchObject({ name_en: "Sled push", source: "custom", default_load_mode: "per_hand", primary_muscles: [] });
  expect(customExercise("Tapis roulant", "time", null).category).toBe("cardio");
  expect(customExercise("Plank", "time", null).category).toBe("strength");
});
