// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { animationFile, type AnimationIndex, animationOf, filesAhead } from "./animations";
import type { Exercise, Routine } from "./types";

const index: AnimationIndex = {
  squat: { main: "back", free_exercise_db: ["Barbell_Squat"] },
  "walk-up": { free_exercise_db: ["Walking"] },
  "walk-flat": { gear: "gym", free_exercise_db: ["Walking"] },
  bird: { exercise_ids: ["x"], names: ["bird dog"] },
};
const exercise = (more: Partial<Exercise>) => ({ id: "1", source: "builtin", name_en: "Any", ...more }) as Exercise;

test("a catalog exercise is found by its source, one's own by its name", () => {
  expect(animationOf(index, exercise({ source_ref: "Barbell_Squat" }), "home")).toBe("squat");
  expect(animationOf(index, exercise({ source: "custom", name_en: " Bird Dog" }), "home")).toBe("bird");
  expect(animationOf(index, exercise({ id: "x" }), "gym")).toBe("bird");
  expect(animationOf(index, exercise({ name_en: "Bird dog" }), "home")).toBeNull();
});

test("an exercise of the project's own is found by the name of its animation", () => {
  expect(animationOf(index, exercise({ source_ref: "bird" }), "gym")).toBe("bird");
});

test("the equipment chosen decides between two", () => {
  expect(["home", "gym"].map((gear) => animationOf(index, exercise({ source_ref: "Walking" }), gear as "home" | "gym"))).toEqual(["walk-up", "walk-flat"]);
  // Marked "home", it is not sent to whoever uses the machine.
  const only: AnimationIndex = { levers: { gear: "home", free_exercise_db: ["Incline"], names: ["press on levers"] } };
  expect(["home", "gym"].map((gear) => animationOf(only, exercise({ source_ref: "Incline" }), gear as "home" | "gym"))).toEqual(["levers", null]);
  expect(animationOf(only, exercise({ source: "custom", name_en: "Press on levers" }), "gym")).toBe("levers");
});

test("ahead of time only the main side of what is in a routine", () => {
  const exercises = new Map([exercise({ id: "s", source_ref: "Barbell_Squat" }), exercise({ id: "n" })].map((e) => [e.id, e]));
  const routine = (ids: string[], deleted_at?: string) => ({ id: "r", deleted_at, content: { exercises: ids.map((exercise_id) => ({ exercise_id })) } }) as unknown as Routine;
  expect(filesAhead(index, [routine(["s", "n", "s", "gone"]), routine(["s"])], exercises, () => "home", "woman")).toEqual(["3d-woman/squat-back.webp"]);
  expect(filesAhead(index, [routine(["s"], "2026-01-01")], exercises, () => "home", "man")).toEqual([]);
  expect(animationFile("squat", "front", "man")).toBe("3d/squat-front.webp");
});
