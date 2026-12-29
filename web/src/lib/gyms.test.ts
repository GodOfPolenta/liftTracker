// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { canEdit, copyOf, freeName, isMine, itemText } from "./gyms";
import type { Gym } from "./types";

const gym: Gym = { id: "g", name: "Garage", shared: true, owner_user_id: "a", group_ids: ["x"], stations: [{ id: "s", name: "Rack" }], equipment: [], updated_at: "t1" };

test("only the owner changes a gym, unless the others may", () => {
  expect([isMine(gym, "a"), canEdit(gym, "a")]).toEqual([true, true]);
  expect([isMine(gym, "b"), canEdit(gym, "b")]).toEqual([false, false]);
  expect(canEdit({ ...gym, others_can_edit: true }, "b")).toBe(true);
  // Without a server nobody else is there.
  expect(canEdit({ ...gym, owner_user_id: undefined }, "b")).toBe(true);
});

test("a copy is private, belongs to who makes it and keeps what is in the gym", () => {
  const copy = copyOf(gym, "new", "Mine", "t2");
  expect(copy).toEqual({ id: "new", name: "Mine", shared: false, others_can_edit: false, stations: gym.stations, equipment: [], updated_at: "t2", deleted_at: null });
  expect(isMine(copy, "b")).toBe(true);
});

test("two gyms do not get the same name", () => {
  expect(freeName("Garage (copy)", ["Garage"])).toBe("Garage (copy)");
  expect(freeName("Garage (copy)", ["Garage (copy)", "Garage (copy) 2"])).toBe("Garage (copy) 3");
});

test("equipment in one line", () => {
  const load = (kg: number) => `${kg} kg`;
  const item = (kind: string, name: string, attributes = {}, quantity = 1) => itemText({ id: "x", kind, name, quantity, attributes }, load, "as many as needed");
  expect(item("barbell", "Olympic bar", { bar_kg: 20 })).toBe("Olympic bar · 20 kg");
  expect(item("plate", "20 kg", { mass_kg: 20 }, 4)).toBe("4 × 20 kg");
  expect(item("plate", "20 kg", { mass_kg: 20, unlimited: true }, 8)).toBe("20 kg · as many as needed");
  expect(item("adjustable_dumbbell", "Dumbbells", { min_kg: 2, max_kg: 24, increment_kg: 2 }, 2)).toBe("Dumbbells · 2 kg – 24 kg (+2 kg)");
  expect(item("rack", "Rack")).toBe("Rack");
  expect(item("machine", "Leg press", { max_kg: 200 })).toBe("Leg press · 200 kg");
});
