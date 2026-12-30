// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { iconFor } from "./art";
import { gearOf, VERSIONS } from "./versions";

test("the version chosen for an exercise wins over the one of the profile, for that exercise only", () => {
  const profile = { animation_gear: "gym", animation_gears: { Leverage_Chest_Press: "home" } } as const;
  expect(gearOf(profile, { source_ref: "Leverage_Chest_Press" })).toBe("home");
  expect(gearOf(profile, { source_ref: "Leg_Press" })).toBe("gym");
  expect(gearOf(profile)).toBe("gym");
  expect(gearOf({}, { source_ref: "Leg_Press" })).toBe("home");
});

test("the two versions of an exercise never have the same icon", () => {
  for (const source_ref of Object.keys(VERSIONS)) {
    expect(iconFor({ source_ref }), source_ref).not.toBeNull();
    expect(iconFor({ source_ref }, false, true), source_ref).not.toBe(iconFor({ source_ref }));
  }
  // No machine drawn yet: better none than the wrong one.
  expect(iconFor({ source_ref: "Leverage_Incline_Chest_Press" }, false, true)).toBeNull();
});
