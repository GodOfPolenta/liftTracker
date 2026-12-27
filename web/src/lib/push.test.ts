// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { measuresSpeed, pushSummary } from "./push";
import type { Push } from "./types";

const push = (speed: number, stroke = 0.4): Push => ({ started_at: "2026-01-01T10:00:00.000Z", concentric_s: stroke / speed, rom_m: stroke, mean_velocity_mps: speed });

test("only the barbell lifts of the catalog are measured", () => {
  const ref = (source_ref: string, source: "builtin" | "custom" = "builtin") => measuresSpeed({ id: "x", name: "x", source, source_ref });
  expect([ref("Barbell_Squat"), ref("Dumbbell_Squat"), ref("Barbell_Squat", "custom")]).toEqual([true, false, false]);
});

test("slowdown is the last push against the fastest", () => {
  expect(pushSummary(undefined)).toBeNull();
  const s = pushSummary([push(0.4), push(0.5), push(0.3)])!;
  expect(s.fastest).toBe(0.5);
  expect(s.slowdown).toBeCloseTo(0.4);
  expect(pushSummary([push(0.4), push(0.4), push(0.5)])!.slowdown).toBe(0);
});

test("a push cut short by racking the bar is left out", () => {
  expect(pushSummary([push(0.5), push(0.5), push(0.4), push(0.1, 0.2)])!.slowdown).toBeCloseTo(0.2);
  expect(pushSummary([push(0.5), push(0.5), push(0.4), push(0.1, 0.2)])!.speeds).toEqual([0.5, 0.5, 0.4, null]);
});

test("a first push that holds the unrack is left out", () => {
  const s = pushSummary([push(0.9, 0.58), push(0.5), push(0.5), push(0.4)])!;
  expect(s.fastest).toBe(0.5);
  expect(s.slowdown).toBeCloseTo(0.2);
});

test("a very slow push before the last one counts, even with a short stroke", () => {
  expect(pushSummary([push(0.4), push(0.4), push(0.4), push(0.1, 0.2), push(0.12, 0.2)])!.slowdown).toBeCloseTo(0.75);
});

test("two pushes too different to tell which is whole give nothing", () => {
  expect(pushSummary([push(0.5, 0.2), push(0.5, 0.6)])).toBeNull();
});
