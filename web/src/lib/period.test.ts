// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { earlier, setsPerWeek, totals, type WeekTotals, weeksIn } from "./period";

const NOW = new Date(2026, 11, 24, 10); // a Thursday

const week = (start: string, chest: number): WeekTotals => ({
  start,
  workouts: 1,
  duration_s: 3600,
  volume_kg: 1000,
  sets_per_muscle: { chest },
  cardio_sessions: 0,
  cardio_duration_s: 0,
  cardio_distance_m: 0,
});
const WEEKS = [week("2026-11-23", 6), week("2026-11-30", 10), week("2026-12-07", 12), week("2026-12-14", 14), week("2026-12-21", 4)];

test("a period adds up its weeks and leaves the others out", () => {
  expect(totals(WEEKS, { span: 4, end: 1 }, NOW)).toMatchObject({ workouts: 4, duration_s: 14_400, sets_per_muscle: { chest: 42 } });
  expect(totals(WEEKS, { span: 1, end: 9 }, NOW)).toMatchObject({ workouts: 0, sets_per_muscle: {} });
});

test("sets are per week, and of one week as they are", () => {
  expect(setsPerWeek(WEEKS, { span: 4, end: 1 }, 4, NOW)).toEqual({ chest: 10.5 });
  expect(setsPerWeek(WEEKS, { span: 1, end: 0 }, 4, NOW)).toEqual({ chest: 4 });
});

test("the week in progress counts for its days, the time before the first week does not", () => {
  expect(weeksIn({ span: 4, end: 0 }, 60, NOW)).toBeCloseTo(3 + 4 / 7);
  expect(weeksIn({ span: 12, end: 2 }, 4, NOW)).toBe(3);
});

test("a week is compared with the four before, a longer period with one as long", () => {
  expect(earlier({ span: 1, end: 0 }, 4)).toEqual({ end: 1, weeks: 4 });
  expect(earlier({ span: 1, end: 2 }, 4)).toEqual({ end: 3, weeks: 2 });
  expect(earlier({ span: 1, end: 4 }, 4)).toBeNull();
  expect(earlier({ span: 4, end: 0 }, 7)).toEqual({ end: 4, weeks: 4 });
  expect(earlier({ span: 4, end: 0 }, 6)).toBeNull();
});
