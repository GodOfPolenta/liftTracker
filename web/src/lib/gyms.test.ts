// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { canEdit, copyOf, freeName, isMine } from "./gyms";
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
  const copy = copyOf({ ...gym, others_can_edit: true }, "new", "Mine", "t2");
  expect(copy).toEqual({ id: "new", name: "Mine", shared: false, others_can_edit: false, stations: gym.stations, equipment: [], updated_at: "t2", deleted_at: null });
  expect(isMine(copy, "b")).toBe(true);
});

test("two gyms do not get the same name", () => {
  expect(freeName("Garage (copy)", ["Garage"])).toBe("Garage (copy)");
  expect(freeName("Garage (copy)", ["Garage (copy)", "Garage (copy) 2"])).toBe("Garage (copy) 3");
});
