// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { scale, ticks } from "./chart";

test("ticks are round and cover the data", () => {
  expect(ticks(93.3, 98.7)).toEqual([92, 94, 96, 98, 100]);
  expect(ticks(3, 17, true)).toEqual([0, 5, 10, 15, 20]);
  expect(ticks(80, 80)).toEqual([79, 79.5, 80, 80.5, 81]);
  expect(ticks(0, 0, true)).toEqual([0, 0.25, 0.5, 0.75, 1]);
});

test("scale places values inside the plot", () => {
  const s = scale([0, 10, 20], 300, 100, true);
  expect(s.y(0)).toBe(100);
  expect(s.y(20)).toBe(0);
  expect(s.x(0)).toBe(50);
  expect(s.x(2)).toBe(250);
});

test("a small difference is not drawn as a cliff", () => {
  const s = scale([121, 122], 300, 100, false, 10);
  expect(s.ticks[0]).toBeLessThanOrEqual(117);
  expect(s.ticks[s.ticks.length - 1]).toBeGreaterThanOrEqual(126);
  // Nothing goes below zero, and data wider than the span keep their own axis.
  expect(scale([0, 1], 300, 100, false, 10).ticks[0]).toBe(0);
  expect(scale([80, 160], 300, 100, false, 10).ticks).toEqual(scale([80, 160], 300, 100).ticks);
});
