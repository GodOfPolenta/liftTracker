// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { exerciseName, searchExercises } from "./search";
import type { Exercise } from "./types";

function ex(id: string, name_en: string, kinds: string[], name_it: string | null = null): Exercise {
  return {
    id,
    source: "builtin",
    name_en,
    name_it,
    equipment_kinds: kinds,
    primary_muscles: [],
    secondary_muscles: [],
    tracking_type: "weight_reps",
    default_load_mode: "total",
  };
}

const all = [
  ex("1", "Barbell Bench Press - Medium Grip", ["barbell"], "Panca piana"),
  ex("2", "Machine Bench Press", ["machine"]),
  ex("3", "Bench Press - Powerlifting", ["barbell"]),
  ex("4", "Push-Ups", []),
  { ...ex("5", "Bench Press Archived", ["barbell"]), archived: true },
];

test("every word must match, in English or Italian, ignoring accents and case", () => {
  expect(searchExercises(all, "press bench").map((e) => e.id)).toEqual(["2", "3", "1"]);
  expect(searchExercises(all, "PANCA").map((e) => e.id)).toEqual(["1"]);
  expect(searchExercises(all, "curl")).toEqual([]);
});

test("recent exercises come first, then those the gym allows", () => {
  expect(searchExercises(all, "bench", new Map([["1", 5]])).map((e) => e.id)).toEqual(["1", "2", "3"]);
  expect(searchExercises(all, "bench", new Map(), new Set(["barbell"])).map((e) => e.id)).toEqual(["3", "1", "2"]);
  expect(searchExercises(all, "", new Map(), new Set(["barbell"]))[0]!.id).toBe("4");
});

test("names follow the locale when a translation exists", () => {
  expect(exerciseName(all[0]!, "it")).toBe("Panca piana");
  expect(exerciseName(all[1]!, "it")).toBe("Machine Bench Press");
  expect(exerciseName({ name: "Squat", name_it: "Squat con bilanciere" }, "en")).toBe("Squat");
});
