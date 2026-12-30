// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { afterSaving, countPlates, fromForm, hasGear, incomplete, inUnit, nextRange, takeAway, toggleGear, written, type OtherKind, OTHER_KINDS, plateSizes, togglePlate, toForm } from "./gymform";
import { GEAR, known, searchGear } from "./gear";
import { barbellTotals, dumbbellLoads } from "./plates";

const gear = (en: string) => GEAR.find((g) => g.en === en)!;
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

test("kettlebells and accessories: those of an assistant are there to change and take away too", () => {
  let form = toForm(undefined);
  form.name = "Home";
  form.kettlebells.push({ id: "k24", kg: 24, count: 1 }, { id: "k16", kg: 16, count: 2 }, { id: "kx", kg: null, count: 1 });
  expect(incomplete(form)).toEqual(["kettlebells"]);
  form = toggleGear(undefined, form, gear("Rings"), "Rings");
  let gym = fromForm(form, undefined, "g", "t1", names, load);
  expect(gym.equipment.map((e) => [e.kind, e.name, e.quantity, e.attributes])).toEqual([
    ["fixed_weight", "Kettlebell", 1, { mass_kg: 24, subkind: "kettlebell" }],
    ["fixed_weight", "Kettlebell", 2, { mass_kg: 16, subkind: "kettlebell" }],
    ["other", "Rings", 1, {}],
  ]);
  gym.equipment.push({ id: "w", kind: "other", name: "ruota per addominali", quantity: 1, attributes: { description: "x" } });
  let back = toForm(gym);
  expect(back.kettlebells.map((k) => k.kg)).toEqual([16, 24]);
  expect(hasGear(gym, back, gear("Ab wheel"))).toBe(true);
  expect(fromForm(back, gym, "g", "t2", names, load).equipment.find((e) => e.id === "w")!.attributes).toEqual({ description: "x" });
  back = toggleGear(gym, toggleGear(gym, back, gear("Ab wheel"), "x"), gear("Rings"), "x");
  back.kettlebells.pop();
  gym = fromForm(back, gym, "g", "t2", names, load);
  expect(gym.equipment.map((e) => e.id)).toEqual(["k16"]);
});

test("what was written one by one is shown by name and taken away one at a time", () => {
  const form = toForm(undefined);
  form.others.push("machine", "rack");
  const gym = fromForm(form, undefined, "g", "t1", names, load);
  expect(written(gym, form, "machine")).toEqual([]);
  gym.equipment.push({ id: "p", kind: "machine", name: "Leg press", quantity: 1, attributes: {} }, { id: "d", kind: "fixed_weight", name: "Dumbbell", quantity: 2, attributes: { mass_kg: 10 } });
  let back = toForm(gym);
  expect(written(gym, back, "machine")).toHaveLength(2);
  expect(written(gym, back, "dumbbells").map((e) => e.id)).toEqual(["d"]);
  for (const e of written(gym, back, "machine")) back = takeAway(gym, back, e);
  expect(back.others).toEqual(["rack"]);
  expect(fromForm(back, gym, "g", "t2", names, load).equipment.map((e) => e.kind).sort()).toEqual(["fixed_weight", "rack"]);
});

test("the search finds equipment in both languages, by its start and by other words", () => {
  const names = (q: string) => searchGear(q).map((g) => g.en);
  for (const q of ["rings", "ring", "Anelli", "anel"]) expect(names(q)).toEqual(["Rings"]);
  expect(names("sbarra")).toEqual(["Pull-up bar"]);
  expect(names("pressa gambe")).toEqual(["Leg press"]);
  expect(names("panca")[0]).toBe("Bench");
  expect(names("ghiria")).toEqual(["Kettlebell"]);
  expect(names(" - ")).toEqual([]);
  const typos: Record<string, string> = { bilancere: "Barbell", dumbell: "Dumbbells", "kettle bell": "Kettlebell", "pullup bar": "Pull-up bar", tapirulan: "Treadmill", barbells: "Barbell", "leg curls": "Leg curl", "half rack": "Rack", "manubri regolabili": "Dumbbells" };
  for (const [q, en] of Object.entries(typos)) expect(names(q), q).toContain(en);
  expect(names("xyzxyz")).toEqual([]);
  expect([known("manubrio"), known("pull up bar"), known("leg pr"), known("palla medica 5 kg")]).toEqual([true, true, false, false]);
  expect(new Set(GEAR.map((g) => g.en)).size).toBe(GEAR.length);
  expect(new Set(GEAR.map((g) => g.it)).size).toBe(GEAR.length);
});

test("a machine found takes the place of \"machines\", keeps the step, and goes away again", () => {
  let form = toForm(undefined);
  form.others.push("machine");
  form.steps.machine.kg = 5;
  let gym = fromForm(form, undefined, "g", "t1", names, load);
  form = toggleGear(gym, form, gear("Leg press"), "Leg press");
  expect(hasGear(gym, form, gear("Leg press"))).toBe(true);
  gym = fromForm(form, gym, "g", "t2", names, load);
  expect(gym.equipment.map((e) => [e.name, e.attributes])).toEqual([["Leg press", { increment_kg: 5 }]]);
  // The page goes on with the same form after saving.
  form = afterSaving(form, gym);
  expect(written(gym, form, "machine")).toHaveLength(1);
  expect(fromForm(form, gym, "g", "t3", names, load).equipment).toHaveLength(1);
  form = toggleGear(gym, form, gear("Leg press"), "Leg press");
  expect(form.others).toEqual([]);
  expect(fromForm(form, gym, "g", "t4", names, load).equipment).toEqual([]);
});

test("what somebody else writes while the page is open stays, also when it is not complete", () => {
  const item = (id: string, kind: string, name: string, attributes = {}) => ({ id, kind, name, quantity: 1, attributes });
  const bare = { ...item("k", "fixed_weight", "Kettlebell"), quantity: undefined as unknown as number };
  const open = { ...fromForm({ ...toForm(undefined), name: "Home" }, undefined, "g", "t1", names, load), equipment: [item("a", "other", "Rings"), bare] };
  let form = toForm(open);
  const meanwhile = { ...open, equipment: [bare, item("b", "other", "Sled"), item("c", "fixed_weight", "", { mass_kg: 16, subkind: "kettlebell" }), item("d", "barbell", "Bar", { bar_kg: 20 })] };
  let gym = fromForm(form, meanwhile, "g", "t2", names, load);
  expect(gym.equipment.map((e) => e.id).sort()).toEqual(["b", "c", "d", "k"]);
  form = toggleGear(gym, afterSaving(form, gym), gear("Jump box"), "Jump box");
  gym = fromForm({ ...form, others: ["rack"] }, gym, "g", "t3", names, load);
  form = afterSaving({ ...form, others: ["rack"] }, gym);
  form = { ...toggleGear(gym, form, gear("Jump box"), "Jump box"), others: [] };
  expect(fromForm(form, gym, "g", "t4", names, load).equipment.map((e) => e.id).sort()).toEqual(["b", "c", "d", "k"]);
});

test("a machine chosen and taken back leaves \"machines\" as it was", () => {
  const form = toForm(undefined);
  form.others.push("machine");
  const gym = fromForm(form, undefined, "g", "t1", names, load);
  let back = toggleGear(gym, toForm(gym), gear("Leg press"), "Leg press");
  back = toggleGear(gym, back, gear("Leg press"), "Leg press");
  expect(fromForm(back, gym, "g", "t2", names, load).equipment).toEqual(gym.equipment);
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
  expect(form.units).toEqual({ bars: "imperial", plates: "imperial", dumbbells: "metric", kettlebells: "imperial", cable_stack: "imperial", machine: "imperial" });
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
