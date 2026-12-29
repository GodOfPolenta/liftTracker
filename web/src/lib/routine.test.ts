// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { addRoutineExercise, removeRoutineExercise, arrangeRoutine, changeRoutineExercise, nextKey, normalizeContent, repsText, routineFollowers } from "./routine";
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
  c = removeRoutineExercise(c, "e1");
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
  expect(arrangeRoutine(c, "e2", "up").exercises.map((e) => e.key)).toEqual(["e2", "e1"]);
  expect(arrangeRoutine(c, "e1", "up")).toBe(c);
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

test("rests follow the place in a superset", () => {
  let c: RoutineContent = { exercises: [] };
  c = addRoutineExercise(addRoutineExercise(addRoutineExercise(c, curl, 180), plank, 90), curl, 60);
  const rests = () => c.exercises.map((e) => [e.key, e.rest_s]);
  c = arrangeRoutine(c, "e1", "link");
  expect(rests()).toEqual([["e1", 0], ["e2", 90], ["e3", 60]]);
  c = changeRoutineExercise(c, "e1", (e) => ({ ...e, rest_s: 75 }));
  c = arrangeRoutine(c, "e1", "down");
  expect(rests()).toEqual([["e2", 75], ["e1", 90], ["e3", 60]]);
  // The whole group moves: its rests stay as they are.
  c = arrangeRoutine(c, "e1", "down");
  expect(rests()).toEqual([["e3", 60], ["e2", 75], ["e1", 90]]);
  expect(removeRoutineExercise(c, "e1").exercises.map((e) => e.rest_s)).toEqual([60, 90]);
  c = arrangeRoutine(c, "e2", "unlink");
  expect(rests()).toEqual([["e3", 60], ["e2", 90], ["e1", 90]]);
});

test("planned reps read as a range or a single number", () => {
  expect(repsText({ reps_min: 8, reps_max: 10 })).toBe("8–10");
  expect(repsText({ reps_min: 5, reps_max: 5 })).toBe("5");
  expect(repsText({ reps_max: 12 })).toBe("12");
  expect(repsText(null)).toBe("");
});

test("a number changed in a routine goes down to the sets that had the same one", () => {
  const set = (reps_min: number, set_type: "normal" | "warmup" = "normal") => ({ set_type, reps_min, reps_max: 8, load_kg: null });
  const sets = [set(6, "warmup"), set(6), set(6), set(5), set(6)];
  expect(routineFollowers(sets, 1, "reps_min")).toEqual([2, 4]);
  expect(routineFollowers(sets, 0, "reps_min")).toEqual([]);
  expect(routineFollowers(sets, 2, "load_kg")).toEqual([3, 4]);
  // While 6 becomes 5 on the way to 50, the set that had its own 5 stays out.
  const typing = sets.map((s, i) => ([1, 2, 4].includes(i) ? { ...s, reps_min: 5 } : s));
  expect(routineFollowers(typing, 1, "reps_min", [2, 4])).toEqual([2, 4]);
});
