// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { barbellTotals, dumbbellLoads, kindsIn, loadsFor, machineStep, platesPerSide, possibleWith, stepLoad } from "./plates";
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

const KG = 0.45359237;
const lb = (v: number) => Math.round(v * KG * 1e5) / 1e5;
const endless = (bar: number, masses: number[], more: Gym["equipment"] = []): Gym =>
  ({
    id: "g",
    name: "Gym",
    stations: [],
    equipment: [
      { id: "b", kind: "barbell", name: "Bar", quantity: 1, attributes: { bar_kg: bar } },
      ...masses.map((m) => ({ id: `u${m}`, kind: "plate", name: "", quantity: 8, attributes: { mass_kg: m, unlimited: true } })),
      ...more,
    ],
  }) as unknown as Gym;

test("plates that never run out make every step up to 250 kg a side", () => {
  const gym = endless(20, [20, 15, 10, 5, 2.5, 1.25]);
  const totals = barbellTotals(gym);
  expect(totals.slice(0, 3)).toEqual([20, 22.5, 25]);
  expect(totals).toHaveLength(201);
  expect(totals.at(-1)).toBe(520);
  expect(stepLoad(totals, 100, 1)).toBe(102.5);
  expect(platesPerSide(gym, 182.5, 20)).toEqual([20, 20, 20, 20, 1.25]);
  expect(platesPerSide(gym, 181, 20)).toBeNull();
});

test("the same in pounds, without doubles from rounding", () => {
  const gym = endless(lb(45), [45, 35, 25, 10, 5, 2.5].map(lb));
  const totals = barbellTotals(gym);
  expect(totals.map((v) => Math.round((v / KG) * 100) / 100).slice(0, 4)).toEqual([45, 50, 55, 60]);
  expect(totals).toHaveLength(221);
  for (const total of totals) expect(platesPerSide(gym, total, lb(45))).not.toBeNull();
});

test("plates of the two units are not mixed, counted ones go with both", () => {
  const gym = endless(20, [20, lb(45)], [{ id: "c", kind: "plate", name: "", quantity: 2, station_id: null, attributes: { mass_kg: 5 } }]);
  const totals = barbellTotals(gym);
  expect(totals.slice(0, 5)).toEqual([20, 30, 60, 60.82332, 70]);
  expect(totals).not.toContain(20 + 2 * (20 + lb(45)));
});

test("kettlebells are not dumbbells: what can be done with them, and their loads", () => {
  const item = (mass_kg: number, subkind?: string) => ({ id: `${mass_kg}`, kind: "fixed_weight", name: "", quantity: 1, attributes: { mass_kg, ...(subkind && { subkind }) } });
  const swing = { source_ref: "kettlebell-swing", equipment_kinds: ["fixed_weight"], default_load_mode: "total" } as Exercise;
  const curl = { equipment_kinds: ["fixed_weight", "dumbbell_handle", "adjustable_dumbbell"], default_load_mode: "per_hand" } as Exercise;
  const bells = { ...gym, equipment: [item(24, "kettlebell"), item(16, "kettlebell")] };
  expect([possibleWith(kindsIn(bells), swing), possibleWith(kindsIn(bells), curl)]).toEqual([true, false]);
  const dumbbells = { ...gym, equipment: [item(10)] };
  expect([possibleWith(kindsIn(dumbbells), swing), possibleWith(kindsIn(dumbbells), curl)]).toEqual([false, true]);
  expect(loadsFor(bells, swing)).toEqual([16, 24]);
  expect(loadsFor(bells, { ...swing, source_ref: "Double_Kettlebell_Jerk" })).toEqual([]);
});
