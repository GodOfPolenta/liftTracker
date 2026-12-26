// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { exerciseName, searchExercises, timesUsed } from "./search";
import type { Exercise, Workout } from "./types";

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
  expect(searchExercises(all, "press bench").map((e) => e.id)).toEqual(["1", "2", "3"]);
  expect(searchExercises(all, "PANCA").map((e) => e.id)).toEqual(["1", "2", "3"]);
  expect(searchExercises(all, "curl")).toEqual([]);
});

test("recent exercises come first, then those the gym allows", () => {
  expect(searchExercises(all, "bench", new Map([["1", 5]])).map((e) => e.id)).toEqual(["1", "2", "3"]);
  expect(searchExercises(all, "bench", new Map(), new Set(["barbell"])).map((e) => e.id)).toEqual(["1", "3", "2"]);
  expect(searchExercises(all, "", new Map(), new Set(["cable_stack"]))[0]!.id).toBe("4");
});

test("words of the gym and muscles find what no name says, after the names that do", () => {
  const more = [
    { ...ex("a", "Lunge Machine", []), primary_muscles: ["quadriceps"] },
    { ...ex("b", "Romanian Deadlift", ["barbell"], "Stacco rumeno"), primary_muscles: ["hamstrings"] },
    ex("c", "Stacco Hold", []),
  ];
  const ids = (q: string) => searchExercises(more, q).map((e) => e.id);
  expect(ids("affondi")).toEqual(["a"]);
  expect(ids("Quadricipiti")).toEqual(["a"]);
  expect(ids("hamstrings")).toEqual(["b"]);
  expect(ids("rdl")).toEqual(["b"]);
  expect(ids("stacco")).toEqual(["b", "c"]);
  expect(ids("deadlift")).toEqual(["b"]);
  expect(ids("affondi femorali")).toEqual([]);
});

test("names follow the locale when a translation exists", () => {
  expect(exerciseName(all[0]!, "it")).toBe("Panca piana");
  expect(exerciseName(all[1]!, "it")).toBe("Machine Bench Press");
  expect(exerciseName({ name: "Squat", name_it: "Squat con bilanciere" }, "en")).toBe("Squat");
});

test("a deleted workout does not make its exercises recent", () => {
  const workout = (id: string, exercise: string, deleted_at: string | null) =>
    ({ id, deleted_at, exercises: [{ exercise: { id: exercise } }] }) as unknown as Workout;
  const counts = timesUsed([workout("a", "1", null), workout("b", "1", "2026-01-01T10:00:00Z"), workout("c", "2", "2026-01-01T10:00:00Z")]);
  expect([...counts]).toEqual([["1", 1]]);
});

test("an exercise with an animation comes before one that only has an Italian name", () => {
  const squats = [ex("a", "Box Squat", ["barbell"], "Box squat"), { ...ex("b", "Barbell Squat", ["barbell"], "Squat"), source_ref: "Barbell_Squat" }];
  expect(searchExercises(squats, "squat").map((e) => e.id)).toEqual(["b", "a"]);
});
