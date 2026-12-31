// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { byWeek, plannedMuscles, routinesInTurn, turnOf, weekDays, weekdaysOf, weeksAgo } from "./plan";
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

test("fixed days: today first, then the skipped one, the rotation, the next days", () => {
  const on = (id: string, weekdays: number[], more = {}) => routine(id, 0, { content: { exercises: [], weekdays }, updated_at: "2026-12-01T12:00:00Z", ...more });
  // 23 December 2026 is a Wednesday.
  const all = [on("sat", [6]), routine("free"), routine("new"), on("thu", [4]), on("tue", [2]), on("mon", [1, 5]), on("wed", [3])];
  const done = [workout("free", "2026-12-20"), workout("thu", "2026-12-17"), workout("sat", "2026-12-19")];
  const order = (w: Workout[], at = now) => routinesInTurn(all, w, at).map((r) => r.id);
  expect(order(done)).toEqual(["wed", "mon", "tue", "free", "thu", "sat", "new"]);
  // Done today, and Monday's caught up on Tuesday: both wait for their next day.
  expect(order([workout("wed", "2026-12-23"), workout("mon", "2026-12-22"), ...done])).toEqual(["tue", "free", "thu", "mon", "sat", "wed", "new"]);
  expect(turnOf(all[5]!, done, now)).toEqual({ why: "missed", day: new Date(2026, 11, 21) });
  // Days chosen after Monday do not make Monday a skipped one.
  expect(turnOf(on("mon", [1], { updated_at: "2026-12-22T12:00:00Z" }), done, now)).toEqual({ why: "planned", day: new Date(2026, 11, 28) });
  // Done today and planned every week on this day: next week.
  expect(turnOf(all[6]!, [workout("wed", "2026-12-23")], now)).toEqual({ why: "planned", day: new Date(2026, 11, 30) });
});

test("days written badly are left out, and read in order", () => {
  const read = (weekdays: unknown) => weekdaysOf({ exercises: [], weekdays: weekdays as number[] });
  expect([read([4, 1]), read([9, 2]), read(1), read(undefined)]).toEqual([[1, 4], [2], [], []]);
});

test("two routines on the same day: the one done longest ago first; one for a single workout has no days", () => {
  const on = (id: string, more = {}) => routine(id, 0, { content: { exercises: [], weekdays: [3], ...more }, updated_at: "2026-12-01T12:00:00Z" });
  const done = [workout("a", "2026-12-16"), workout("b", "2026-12-09")];
  expect(routinesInTurn([on("a"), on("b"), on("c", { once: true })], done, now).map((r) => r.id)).toEqual(["b", "a", "c"]);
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
