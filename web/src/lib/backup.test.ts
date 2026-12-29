// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { backupDue, type Documents, makeBackup, parseBackup, toAdd, toRestore } from "./backup";
import examples from "./stats-examples.json";
import type { Exercise, Gym, Measurement, Routine, Workout } from "./types";

const NOW = "2026-12-27T10:00:00.000Z";
const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`;
const workout = (id: string, day: number, more: Partial<Workout> = {}) => ({ ...examples.workouts[0], schema: "lifttracker.workout/1", id, started_at: at(day), ended_at: at(day), updated_at: at(day), ...more }) as unknown as Workout;
const routine = { id: "r1", name: "A", content: { exercises: [] }, updated_at: at(1) } as Routine;
const gym = { id: "g1", name: "Home", shared: true, group_ids: ["x"], stations: [], equipment: [], updated_at: at(1) } as Gym;
const own = { ...examples.exercises[0], id: "e1", updated_at: at(1) } as unknown as Exercise;
const weight = { id: "m1", kind: "body_mass", value: 80, measured_at: at(1), updated_at: at(1) } as Measurement;
const documents = (more: Partial<Documents> = {}): Documents => ({ workouts: new Map(), routines: new Map(), gyms: new Map(), exercises: new Map(), measurements: new Map(), ...more });
const by = <T extends { id: string }>(...docs: T[]) => new Map(docs.map((d) => [d.id, d]));

const full = documents({
  workouts: by(workout("w1", 1), workout("gone", 2, { deleted_at: at(3) }), workout("now", 4, { ended_at: null })),
  routines: by(routine),
  gyms: by(gym),
  measurements: by(weight),
  exercises: by(own, { ...own, id: "shipped", source: "builtin" }),
});
const backup = makeBackup({ ...full, profile: { locale: "it" }, reopened: null }, "Alex", NOW);

test("a backup holds what is finished, not deleted, and one's own", () => {
  expect(backup.workouts.map((w) => w.id)).toEqual(["w1"]);
  expect(backup.exercises.map((e) => e.id)).toEqual(["e1"]);
  // The gym goes without whom it is shared with.
  expect(backup.gyms).toEqual([{ id: "g1", name: "Home", shared: false, stations: [], equipment: [], updated_at: at(1) }]);
});

test("a file made before there were measurements is still good", () => {
  const { measurements: _, ...old } = backup;
  expect(parseBackup(JSON.stringify(old))).toEqual(old);
  expect(toRestore(old, documents(), NOW)).toHaveLength(4);
  expect(parseBackup(JSON.stringify({ ...backup, measurements: [{ ...weight, value: "80" }] }))).toBeNull();
});

test("a finished workout being corrected goes in as it was", () => {
  const before = workout("now", 4);
  expect(makeBackup({ ...full, profile: {}, reopened: before }, "", NOW).workouts).toContainEqual(before);
});

test("what is written is read again, and anything else is refused", () => {
  expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
  const broken = [{ ...backup, schema: "other" }, { ...backup, workouts: [{ id: "w1" }] }, { ...backup, routines: undefined }, { ...backup, gyms: [{ ...gym, updated_at: "soon" }] }, []];
  for (const file of ["", "null", ...broken.map((b) => JSON.stringify(b))]) expect(parseBackup(file)).toBeNull();
});

test("an empty device takes everything, and the groups of a gym stay behind", () => {
  const taken = toRestore(backup, documents(), NOW);
  expect(taken.map(([kind, doc]) => `${kind}:${doc.id}`)).toEqual(["exercise:e1", "gym:g1", "routine:r1", "workout:w1", "measurement:m1"]);
  expect(taken[1]![1]).not.toHaveProperty("group_ids");
});

test("the newer copy stays, and what was deleted comes back", () => {
  expect(toRestore(backup, full, NOW)).toEqual([]);
  expect(toRestore(backup, { ...full, workouts: by(workout("w1", 1, { updated_at: at(9) })) }, NOW)).toEqual([]);
  expect(toRestore(backup, { ...full, workouts: by(workout("w1", 1, { updated_at: "2026-11-01T10:00:00Z" })) }, NOW)).toHaveLength(1);
  const [[, back]] = toRestore(backup, { ...full, workouts: by(workout("w1", 1, { updated_at: at(9), deleted_at: at(9) })) }, NOW) as [["workout", Workout]];
  expect([back.updated_at, back.deleted_at]).toEqual([NOW, undefined]);
});

test("the workout in progress or being corrected is left alone", () => {
  expect(toRestore(backup, { ...full, workouts: by(workout("w1", 1, { updated_at: "2026-11-01T10:00:00Z", ended_at: null })) }, NOW, "w1")).toEqual([]);
});

test("reminds after three workouts and a week, and not after a backup", () => {
  const three = [workout("a", 1), workout("b", 3), workout("c", 5)];
  expect(backupDue(three, null, Date.parse(at(9)))).toBe(true);
  expect(backupDue(three, null, Date.parse(at(6)))).toBe(false);
  expect(backupDue(three.slice(1), null, Date.parse(at(20)))).toBe(false);
  expect(backupDue(three, Date.parse(at(4)), Date.parse(at(20)))).toBe(false);
});

test("what the app adds by itself brings nothing back and takes nobody's gym", () => {
  const gone = documents({ workouts: by(workout("w1", 1, { deleted_at: at(2) })), routines: by({ ...routine, deleted_at: at(2) } as Routine) });
  expect(toAdd(backup, gone, NOW, null, "me").map(([, d]) => d.id)).toEqual(["e1", "g1", "m1"]);
  const later = { ...backup, gyms: [{ ...backup.gyms[0]!, updated_at: at(9) }] };
  const here = (owner?: string) => documents({ gyms: by({ ...gym, owner_user_id: owner }) });
  const gyms = (owner?: string) => toAdd(later, here(owner), NOW, null, "me").filter(([kind]) => kind === "gym").map(([, d]) => d);
  // Still shared with the groups of the server.
  expect(gyms("me")).toEqual([{ ...later.gyms[0], shared: true }]);
  expect(gyms("someone")).toEqual([]);
});
