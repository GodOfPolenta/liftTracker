// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { mainSide } from "./focus";
import { FIGURE } from "./muscles";

test("the icon shows the side with the most sets", () => {
  expect(mainSide({ chest: 6, shoulders: 5, triceps: 4 })).toBe("front");
  expect(mainSide({ lats: 7, "middle back": 5, biceps: 6 })).toBe("back");
  expect(mainSide({ hamstrings: 9, glutes: 6, quadriceps: 7, "lower back": 3 })).toBe("back");
  expect(mainSide({ quadriceps: 8, glutes: 3 })).toBe("front");
});

test("a push day shows the chest even when shoulders and triceps get more sets", () => {
  expect(mainSide({ chest: 4, shoulders: 8, triceps: 6.5 })).toBe("front");
});

test("no known muscle, no figure", () => {
  expect(mainSide({})).toBeNull();
  expect(mainSide({ unknown: 3 })).toBeNull();
});

test("every muscle of the map has a side", () => {
  for (const muscle of Object.keys(FIGURE)) expect(mainSide({ [muscle]: 1 }), muscle).not.toBeNull();
});
