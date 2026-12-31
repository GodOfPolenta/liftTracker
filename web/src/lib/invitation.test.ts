// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { cleanGym, forget, isSecret, keepNew, kept, markInstalling, packJoin, unpackJoin } from "./invitation";

const SECRET = "kT3vQ9xZ1mB7wLr2_-aB4c";
const GYM = {
  name: "City Gym",
  stations: [{ id: "s1", name: "Rack" }],
  equipment: [
    { id: "e1", kind: "barbell", name: "Bar", quantity: 1, station_id: "s1", attributes: { bar_kg: 20 } },
    { id: "e2", kind: "cable_stack", name: "Cable", quantity: 2, station_id: null, attributes: { max_kg: 90, addon_kg: [2.5], unlimited: true } },
  ],
};

function memory() {
  const all = new Map<string, string>();
  return { getItem: (k: string) => all.get(k) ?? null, setItem: (k: string, v: string) => void all.set(k, v), removeItem: (k: string) => void all.delete(k) };
}

test("the page of an invitation remembers who came in with that one only", () => {
  const store = memory();
  const made = keepNew(SECRET, "Marco", store);
  expect(made.key.length).toBeGreaterThanOrEqual(20);
  expect(kept(SECRET, store)).toEqual(made);
  // No answer, and the button again: the same key, or there would be two profiles.
  expect(keepNew(SECRET, "Marco Rossi", store).key).toBe(made.key);
  markInstalling(SECRET, store);
  expect(kept(SECRET, store)).toEqual({ ...made, name: "Marco Rossi", installing: true });
  expect(kept(SECRET.replace("k", "K"), store)).toBeNull();
  forget(store);
  expect(kept(SECRET, store)).toBeNull();
  store.setItem("lifttracker.invitation", "{");
  expect(kept(SECRET, store)).toBeNull();
});

test("the gym travels to the app, with its stations", async () => {
  const data = await packJoin({ secret: SECRET, server: "https://gym.example.org", gym: GYM });
  expect(data).toMatch(/^z[\w-]+$/);
  expect(isSecret(data)).toBe(false);
  const join = (await unpackJoin(data))!;
  expect([join.secret, join.server, join.gym.name]).toEqual([SECRET, "https://gym.example.org", "City Gym"]);
  expect(join.gym.equipment.map((e) => e.attributes)).toEqual(GYM.equipment.map((e) => e.attributes));
  expect(join.gym.equipment[0]!.station_id).toBe(join.gym.stations[0]!.id);
  expect(join.gym.stations[0]!.id).not.toBe("s1");
});

test("a link cut in half or that holds something else gives nothing", async () => {
  const data = await packJoin({ secret: SECRET, server: "https://gym.example.org", gym: GYM });
  expect(await unpackJoin(data.slice(0, -10))).toBeNull();
  expect(await unpackJoin(SECRET)).toBeNull();
  expect(await unpackJoin(await packJoin({ secret: "x", server: "https://gym.example.org", gym: GYM }))).toBeNull();
  expect(await unpackJoin(await packJoin({ secret: SECRET, server: "javascript:alert(1)", gym: GYM }))).toBeNull();
});

test("a gym from a link is made again from what is known", () => {
  expect(cleanGym({ name: " " })).toBeNull();
  const gym = cleanGym({
    name: "A\u202egym\nhere",
    owner_user_id: "someone",
    shared: true,
    stations: "no",
    equipment: [
      { kind: "weapon", name: "No" },
      { kind: "plate", name: "Plate", quantity: 1e9, station_id: "nowhere", attributes: { mass_kg: 20, diameter_m: -1, "BAD KEY": 1, addon_kg: [1, "x"], deep: { a: 1 } } },
    ],
  })!;
  expect(Object.keys(gym).sort()).toEqual(["equipment", "name", "stations"]);
  expect(gym.name).toBe("Agym here");
  expect(gym.equipment).toHaveLength(1);
  expect(gym.equipment[0]).toMatchObject({ kind: "plate", quantity: 1, station_id: null, attributes: { mass_kg: 20, addon_kg: [1] } });
});
