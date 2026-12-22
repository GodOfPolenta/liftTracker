// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { clock, kg, parseNumber } from "./format";

test("clock", () => {
  expect(clock(0)).toBe("0:00");
  expect(clock(125)).toBe("2:05");
  expect(clock(-61)).toBe("-1:01");
  expect(clock(5756)).toBe("1:35:56");
});

test("numbers typed with a comma or a dot", () => {
  expect(parseNumber("72,5")).toBe(72.5);
  expect(parseNumber(" 100 ")).toBe(100);
  expect(parseNumber("")).toBeNull();
  expect(parseNumber("abc")).toBeNull();
  expect(parseNumber("-5")).toBeNull();
  expect(kg(72.5, "it")).toBe("72,5");
  expect(kg(null, "it")).toBe("");
});
