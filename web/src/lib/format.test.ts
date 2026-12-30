// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { capital, clock, dateRange, day, kg, minutes, parseNumber, pastDay, time, untilStep } from "./format";

test("English dates are written day first with a 24-hour clock", () => {
  expect(day("2026-12-21T19:05:00Z", "en", "UTC")).toBe("Mon, 21 Dec 2026");
  expect(time("2026-12-21T19:05:00Z", "en", "UTC")).toBe("19:05");
});

test("clock", () => {
  expect(clock(0)).toBe("0:00");
  expect(clock(125)).toBe("2:05");
  expect(clock(-61)).toBe("-1:01");
  expect(clock(5756)).toBe("1:35:56");
});

test("a past day is named by how near it is", () => {
  const now = new Date(2026, 11, 23, 8, 0);
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
  expect(pastDay(at(23, 7), "it", now)).toBe("oggi");
  expect(pastDay(at(22, 23), "it", now)).toBe("ieri");
  expect(pastDay(at(22, 23), "en", now)).toBe("yesterday");
  expect(pastDay(at(17, 7), "en", now)).toBe("Thursday");
  expect(pastDay(at(16, 20), "en", now)).toBe("16 Dec");
});

test("numbers typed with a comma or a dot", () => {
  expect(parseNumber("72,5")).toBe(72.5);
  expect(parseNumber(" 100 ")).toBe(100);
  expect(parseNumber("")).toBeNull();
  expect(parseNumber("abc")).toBeNull();
  expect(parseNumber("-5")).toBeNull();
  expect(kg(72.5, "it")).toBe("72,5");
  expect(kg(6025, "it")).toBe("6.025");
  expect(kg(null, "it")).toBe("");
});

test("lengths of time and capitals for summaries", () => {
  expect(minutes(2757)).toBe("46 min");
  expect(minutes(3900)).toBe("1 h 05");
  expect(minutes(3590)).toBe("1 h 00");
  expect(capital("lunedì")).toBe("Lunedì");
});

test("the days of a range have no leading zero", () => {
  const range = (locale: string, ...days: [number, number]) =>
    dateRange(new Date(2026, 11, days[0]), new Date(2026, 11, days[1]), locale, { day: "numeric", month: "long" }).replace(/\s*[–-]\s*/, "–");
  expect(range("it", 7, 13)).toBe("7–13 dicembre");
  expect(range("it", 10, 20)).toBe("10–20 dicembre");
  expect(range("en", 7, 13)).toBe("7–13 December");
});

test("a countdown changes at whole steps from its start", () => {
  expect([10_000, 10_001, 10_400, 10_999, 9_700].map((now) => untilStep(10_000, 1000, now))).toEqual([1000, 999, 600, 1, 300]);
});
