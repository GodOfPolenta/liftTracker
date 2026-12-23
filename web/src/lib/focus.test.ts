// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { focus } from "./focus";
import { FIGURE } from "./muscles";

test("the icon follows the area with the most sets", () => {
  expect(focus({ chest: 6, shoulders: 5, triceps: 4 })).toEqual({ side: "front", zone: "upper" });
  expect(focus({ lats: 7, "middle back": 5, biceps: 6 })).toEqual({ side: "back", zone: "upper" });
  expect(focus({ hamstrings: 9, glutes: 6, quadriceps: 7, "lower back": 3 })).toEqual({ side: "back", zone: "lower" });
  expect(focus({ quadriceps: 8, glutes: 3 })).toEqual({ side: "front", zone: "lower" });
});

test("a push day shows the chest even when shoulders and triceps get more sets", () => {
  expect(focus({ chest: 4, shoulders: 8, triceps: 6.5 })).toEqual({ side: "front", zone: "upper" });
});

test("work on the upper and the lower body shows the whole figure", () => {
  expect(focus({ chest: 6, quadriceps: 6 })?.zone).toBe("full");
});

test("no known muscle, no figure", () => {
  expect(focus({})).toBeNull();
  expect(focus({ unknown: 3 })).toBeNull();
});

test("every muscle of the map has a place", () => {
  for (const muscle of Object.keys(FIGURE)) expect(focus({ [muscle]: 1 }), muscle).not.toBeNull();
});
