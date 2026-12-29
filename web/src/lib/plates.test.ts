// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { barbellTotals, dumbbellLoads, machineStep, platesPerSide, stepLoad } from "./plates";
import type { Exercise, Gym } from "./types";

const gym: Gym = {
  id: "g",
  name: "Home",
  shared: true,
  stations: [],
  updated_at: "2026-12-22T10:00:00Z",
  equipment: [
    { id: "b", kind: "barbell", name: "Bar", quantity: 1, attributes: { bar_kg: 20 } },
    { id: "p20", kind: "plate", name: "20", quantity: 4, attributes: { mass_kg: 20 } },
    { id: "p5", kind: "plate", name: "5", quantity: 2, attributes: { mass_kg: 5 } },
    { id: "p1", kind: "plate", name: "1.25", quantity: 1, attributes: { mass_kg: 1.25 } },
    { id: "d", kind: "adjustable_dumbbell", name: "DB", quantity: 2, attributes: { min_kg: 2, max_kg: 30, increment_kg: 2 } },
  ],
};

test("barbell totals use plate pairs only (same numbers as the backend test)", () => {
  expect(barbellTotals(gym)).toEqual([20, 30, 60, 70, 100, 110]);
});

test("dumbbell loads follow the selector range", () => {
  const loads = dumbbellLoads(gym);
  expect(loads.slice(0, 3)).toEqual([2, 4, 6]);
  expect(loads.at(-1)).toBe(30);
});

test("plates per side, heaviest first, or null when impossible", () => {
  expect(platesPerSide(gym, 110, 20)).toEqual([20, 20, 5]);
  expect(platesPerSide(gym, 30, 20)).toEqual([5]);
  expect(platesPerSide(gym, 20, 20)).toEqual([]);
  expect(platesPerSide(gym, 72.5, 20)).toBeNull();
  expect(platesPerSide(gym, 10, 20)).toBeNull();
});

test("stepping moves to the next achievable load", () => {
  const totals = barbellTotals(gym);
  expect(stepLoad(totals, 60, 1)).toBe(70);
  expect(stepLoad(totals, 60, -1)).toBe(30);
  expect(stepLoad(totals, 110, 1)).toBe(110);
  expect(stepLoad(totals, null, 1)).toBe(20);
  expect(stepLoad([], 40, 1)).toBe(42.5);
  expect(stepLoad([], 1, -1)).toBe(0);
});

test("the step of a machine, only when the gym says a single one", () => {
  const stack = (increment_kg?: number) => ({ id: "c", kind: "cable_stack", name: "Cable", quantity: 1, attributes: { increment_kg } });
  const row = { equipment_kinds: ["cable_stack"] } as Exercise;
  const withStacks = (...steps: (number | undefined)[]) => ({ ...gym, equipment: [...gym.equipment, ...steps.map(stack)] });
  expect(machineStep(withStacks(5), row)).toBe(5);
  expect(machineStep(withStacks(5, 2.5), row)).toBeNull();
  expect(machineStep(withStacks(undefined), row)).toBeNull();
  expect(machineStep(withStacks(5), { equipment_kinds: ["barbell"] } as Exercise)).toBeNull();
  expect(machineStep(undefined, row)).toBeNull();
});
