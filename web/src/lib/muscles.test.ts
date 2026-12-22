// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { FIGURE, figureLevels, muscleSets } from "./muscles";
import type { Exercise, Workout } from "./types";

const bench = { id: "b", primary_muscles: ["chest"], secondary_muscles: ["triceps", "shoulders"] } as Exercise;
const set = (completed: boolean, set_type = "normal") => ({ completed, set_type });
const workout = { exercises: [{ exercise: { id: "b" }, sets: [set(true, "warmup"), set(true), set(true), set(false)] }, { exercise: { id: "?" }, sets: [set(true)] }] } as unknown as Workout;

test("counted sets give 1 to primary and 0.5 to secondary muscles; warm-ups and unknown exercises give none", () => {
  expect(muscleSets([workout, workout], new Map([["b", bench]]))).toEqual({ chest: 4, triceps: 2, shoulders: 2 });
});

test("levels go from 0 to 1 and a muscle shown by two names takes the higher", () => {
  expect(figureLevels({ chest: 5, traps: 2, "middle back": 20, unknown: 3 }, 10)).toEqual({
    pectoralis: 0.5,
    trapezius: 1,
    infraspinatus: 1,
  });
});

test("every muscle the map names exists in the figure", () => {
  const svg = readFileSync("src/assets/body-front.svg", "utf8") + readFileSync("src/assets/body-back.svg", "utf8");
  for (const part of Object.values(FIGURE).flat()) expect(svg, part).toContain(`data-muscle="${part}"`);
});
