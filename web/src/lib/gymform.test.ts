// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { countPlates, fromForm, incomplete, inUnit, nextRange, type OtherKind, OTHER_KINDS, plateSizes, togglePlate, toForm } from "./gymform";
import { barbellTotals, dumbbellLoads } from "./plates";

const load = (kg: number) => `${kg} kg`;
const names = Object.fromEntries(OTHER_KINDS.map((k) => [k, k])) as Record<OtherKind, string>;

test("the form builds a gym the plate maths understands, and reads it back", () => {
  const form = toForm(undefined);
  form.name = " Home ";
  form.bars.push({ id: "b", name: "", kg: 20 });
  form.plates.push({ id: "p5", kg: 5, count: 2, unlimited: false }, { id: "p20", kg: 20, count: 4, unlimited: false }, { id: "px", kg: null, count: 2, unlimited: false });
  form.dumbbells.push({ id: "d", from: 2, to: 30, step: 2 });
  form.others.push("rack", "bench");
  const gym = fromForm(form, undefined, "g", "2026-12-22T10:00:00Z", names, load);
  expect(gym.name).toBe("Home");
  // Others on the server see and change a shared gym: only if asked.
  expect(gym.shared).toBe(false);
  expect(barbellTotals(gym)).toEqual([20, 30, 60, 70, 100, 110]);
  expect(dumbbellLoads(gym)).toHaveLength(15);
  const back = toForm(gym);
  expect(back.plates.map((p) => p.kg)).toEqual([20, 5]);
  expect(back.others).toEqual(["bench", "rack"]);
  expect(back.bars[0]).toEqual({ id: "b", name: "20 kg", kg: 20 });
});

test("equipment the form does not know survives, and unticking removes only what the form added", () => {
  const form = toForm(undefined);
  form.name = "Home";
  form.others.push("rack", "cable_stack");
  let gym = fromForm(form, undefined, "g", "t1", names, load);
  gym.equipment.push({ id: "x", kind: "cable_stack", name: "Lat machine", quantity: 1, attributes: { ratio: 1 } });
  gym.equipment.push({ id: "k", kind: "fixed_weight", name: "Kettlebell", quantity: 1, attributes: { mass_kg: 16, subkind: "kettlebell" } });
  const edited = toForm(gym);
  edited.others = edited.others.filter((k) => k !== "cable_stack" && k !== "rack");
  gym = fromForm(edited, gym, "g", "t2", names, load);
  expect(gym.equipment.map((e) => e.name).sort()).toEqual(["Kettlebell", "Lat machine"]);
});

test("a shared gym remembers the groups chosen for it", () => {
  const form = toForm(undefined);
  form.shared = true;
  form.groups = ["friends"];
  const gym = fromForm(form, undefined, "g", "t1", names, load);
  expect(gym.group_ids).toEqual(["friends"]);
  const again = toForm(gym);
  again.groups = ["friends", "family"];
  expect(fromForm(again, gym, "g", "t2", names, load).group_ids).toEqual(["friends", "family"]);
});

test("a commercial gym: sizes with a tap, nobody counts them, and back to counting", () => {
  let form = toForm(undefined);
  expect(form.counted).toBeNull();
  form.bars.push({ id: "b", name: "", kg: 20 });
  form = togglePlate(togglePlate(togglePlate(countPlates(form, false), 20), 5), 25);
  form = togglePlate(form, 25);
  const gym = fromForm(form, undefined, "g", "t1", names, load);
  expect(gym.equipment.filter((e) => e.kind === "plate").map((e) => [e.quantity, e.attributes])).toEqual([
    [8, { mass_kg: 20, unlimited: true }],
    [8, { mass_kg: 5, unlimited: true }],
  ]);
  expect(barbellTotals(gym).slice(0, 4)).toEqual([20, 30, 40, 50]);
  const back = toForm(gym);
  expect(back.counted).toBe(false);
  const counted = fromForm(countPlates(back, true), gym, "g", "t2", names, load);
  expect(counted.equipment.find((e) => e.kind === "plate")!.attributes).toEqual({ mass_kg: 20 });
});

test("each part has its unit: written numbers are read in the new one, and found again", () => {
  let form = countPlates(toForm(undefined), true);
  form.plates.push({ id: "p", kg: 45, count: 4, unlimited: false });
  form.dumbbells.push({ id: "d", from: 2, to: 30, step: 2 });
  form = inUnit(form, "plates", "imperial");
  expect(form.plates[0]!.kg).toBe(20.41166);
  // What is empty follows, what is written stays.
  expect(form.units).toEqual({ bars: "imperial", plates: "imperial", dumbbells: "metric", cable_stack: "imperial", machine: "imperial" });
  expect(inUnit(form, "plates", "metric").plates[0]!.kg).toBe(45);
  const back = toForm(fromForm(form, undefined, "g", "t1", names, load));
  expect([back.units.plates, back.units.dumbbells]).toEqual(["imperial", "metric"]);
  expect(plateSizes(back)).toContain(20.41166);
  expect(plateSizes(back)).toHaveLength(8);
  expect(toForm(undefined, "imperial").units.bars).toBe("imperial");
});

test("the step of cables and machines is kept, and left alone when they differ", () => {
  const form = toForm(undefined);
  form.others.push("cable_stack");
  form.steps.cable_stack.kg = 5;
  const gym = fromForm(form, undefined, "g", "t1", names, load);
  expect(gym.equipment[0]!.attributes.increment_kg).toBe(5);
  gym.equipment.push({ id: "y", kind: "cable_stack", name: "Row", quantity: 1, attributes: { increment_kg: 2.5 } });
  const back = toForm(gym);
  expect(back.steps.cable_stack.several).toBe(true);
  expect(fromForm(back, gym, "g", "t2", names, load).equipment.map((e) => e.attributes.increment_kg)).toEqual([5, 2.5]);
});

test("what cannot be saved is said, a second range starts after the first, the usual bar follows its unit", () => {
  const form = toForm(undefined);
  form.dumbbells.push({ id: "d", from: 1, to: 10, step: 1 });
  form.dumbbells.push(nextRange(form));
  expect(form.dumbbells[1]).toMatchObject({ from: 11, to: null, step: 1 });
  expect(incomplete(form)).toEqual(["dumbbells"]);
  form.dumbbells[1]!.to = 5;
  expect(incomplete(form)).toEqual(["dumbbells"]);
  form.dumbbells[1]!.to = 20;
  expect(incomplete(form)).toEqual([]);
  form.bars.push({ id: "b", name: "", kg: 20 });
  expect(inUnit(form, "bars", "imperial").bars[0]!.kg).toBe(20.41166);
});
