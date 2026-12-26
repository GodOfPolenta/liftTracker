// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { fromForm, type OtherKind, OTHER_KINDS, toForm } from "./gymform";
import { barbellTotals, dumbbellLoads } from "./plates";

const load = (kg: number) => `${kg} kg`;
const names = Object.fromEntries(OTHER_KINDS.map((k) => [k, k])) as Record<OtherKind, string>;

test("the form builds a gym the plate maths understands, and reads it back", () => {
  const form = toForm(undefined);
  form.name = " Home ";
  form.bars.push({ id: "b", name: "", kg: 20 });
  form.plates.push({ id: "p5", kg: 5, count: 2 }, { id: "p20", kg: 20, count: 4 }, { id: "px", kg: null, count: 2 });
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
