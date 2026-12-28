// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { byWeek, plannedMuscles, routinesInTurn, weekDays, weeksAgo } from "./plan";
import type { Exercise, Routine, Workout } from "./types";

const now = Date.parse("2026-12-23T12:00:00Z");
const routine = (id: string, position = 0, more = {}) => ({ id, name: id, position, content: { exercises: [] }, updated_at: "", ...more }) as Routine;
const workout = (routine_id: string, day: string) => ({ routine_id, started_at: `${day}T18:00:00Z`, ended_at: `${day}T19:00:00Z` }) as Workout;

test("the routine done longest ago is next; unused and deleted ones do not push in", () => {
  const done = [workout("legs", "2026-12-21"), workout("pull", "2026-12-19"), workout("push", "2026-12-17"), workout("old", "2026-10-01")];
  const all = [routine("legs"), routine("old", 2), routine("new", 1), routine("push"), routine("pull"), routine("gone", 0, { deleted_at: "x" })];
  expect(routinesInTurn(all, done, now).map((r) => r.id)).toEqual(["push", "pull", "legs", "new", "old"]);
});

test("a routine made for one workout comes first for a few days, then after the others", () => {
  const once = (updated_at: string) => routine("today", 9, { content: { exercises: [], once: true }, updated_at });
  const done = [workout("legs", "2026-12-21")];
  expect(routinesInTurn([routine("legs"), once("2026-12-23T08:00:00Z")], done, now).map((r) => r.id)).toEqual(["today", "legs"]);
  expect(routinesInTurn([routine("legs"), routine("new"), once("2026-12-10T08:00:00Z")], done, now).map((r) => r.id)).toEqual(["legs", "new", "today"]);
});

test("with no history the user's order holds", () => {
  expect(routinesInTurn([routine("b", 2), routine("a", 1)], [], now).map((r) => r.id)).toEqual(["a", "b"]);
});

test("a routine's planned sets per muscle leave warm-ups out", () => {
  const squat = { id: "s", primary_muscles: ["quadriceps"], secondary_muscles: ["glutes"] } as Exercise;
  const r = routine("legs", 0, { content: { exercises: [{ key: "e1", exercise_id: "s", sets: [{ set_type: "warmup" }, { set_type: "normal" }, { set_type: "drop" }] }] } });
  expect(plannedMuscles(r, new Map([["s", squat]]))).toEqual({ quadriceps: 2, glutes: 1 });
});

test("weeks start on Monday, also across the end of the year", () => {
  expect(weekDays(new Date(2027, 0, 1)).map((d) => d.getDate())).toEqual([28, 29, 30, 31, 1, 2, 3]);
  const groups = byWeek([{ started_at: "2026-12-20T12:00:00" }, { started_at: "2026-12-21T12:00:00" }, { started_at: "2026-12-14T12:00:00" }]);
  expect(groups.map((g) => [g.monday.getDate(), g.items.length])).toEqual([[21, 1], [14, 2]]);
});

test("weeks are counted from Monday to Monday, also across a clock change", () => {
  const wednesday = new Date(2026, 11, 23, 9);
  expect(weeksAgo(new Date(2026, 11, 21), wednesday)).toBe(0);
  expect(weeksAgo(new Date(2026, 11, 20, 23), wednesday)).toBe(1);
  expect(weeksAgo(new Date(2026, 6, 15), wednesday)).toBe(23);
  expect(weeksAgo(new Date(2027, 0, 2), wednesday)).toBe(0);
});
