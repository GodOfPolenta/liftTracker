// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { gearFor, similarTo } from "./similar";
import type { Exercise } from "./types";

const catalog = JSON.parse(readFileSync("../backend/src/lifttracker_backend/catalog.json", "utf8")).exercises as Exercise[];
const by = (ref: string) => catalog.find((e) => e.source_ref === ref)!;
const home = new Set(["barbell", "adjustable_dumbbell", "cable_stack", "bench"]);
const refs = (ref: string, kinds: Set<string> | null = home, recent = new Map<string, number>(), taken = new Set<string>()) => similarTo(by(ref), catalog, recent, kinds, taken).map((e) => e.source_ref!);
const BENCH = "Barbell_Bench_Press_-_Medium_Grip";

test("lifts of another sport are not offered, those hard on the neck come last", () => {
  expect(refs("Romanian_Deadlift").filter((r) => /Clean|Snatch/.test(r))).toEqual([]);
  expect(refs(BENCH).indexOf("Neck_Press")).toBeGreaterThan(refs(BENCH).indexOf("Cable_Chest_Press"));
});

test("equipment as people name it", () => {
  expect([BENCH, "Dumbbell_Bench_Press", "Seated_Cable_Rows", "Leg_Press", "Pushups"].map((r) => gearFor(by(r)))).toEqual(["barbell", "dumbbells", "cables", "machine", "body"]);
  expect(gearFor({ ...by(BENCH), equipment_kinds: ["fixed_weight"] })).toBe("kettlebell");
});

test("for the bench: presses for the chest that the gym allows, with a load before push-ups", () => {
  const found = refs(BENCH);
  expect(found).toContain("Dumbbell_Bench_Press");
  for (const not of [BENCH, "Machine_Bench_Press", "Dumbbell_Flyes", "Barbell_Squat"]) expect(found).not.toContain(not);
  expect(found.indexOf("Dumbbell_Bench_Press")).toBeLessThan(found.indexOf("Pushups"));
  const all = found.map(by);
  expect(all.every((e) => e.primary_muscles.includes("chest") && !["stretching", "plyometrics", "cardio"].includes(e.category!))).toBe(true);
  expect(refs(BENCH, null)).toContain("Machine_Bench_Press");
});

test("what the person does often comes first, what is in the workout does not come", () => {
  const often = by("Incline_Dumbbell_Press");
  expect(refs(BENCH, home, new Map([[often.id, 5]]))[0]).toBe("Incline_Dumbbell_Press");
  expect(refs(BENCH, home, new Map(), new Set([often.id]))).not.toContain("Incline_Dumbbell_Press");
});

test("for body weight, body weight first; nothing similar is an empty list", () => {
  expect(gearFor(by(refs("Pushups")[0]!))).toBe("body");
  expect(refs("Leg_Extensions", new Set(["barbell"])).every((r) => by(r).mechanic === "isolation")).toBe(true);
  expect(similarTo({ ...by(BENCH), primary_muscles: [] }, catalog, new Map(), home)).toEqual([]);
});

test("one's own exercise says only its muscle, and is offered for it", () => {
  const mine = { ...by(BENCH), id: "mine", source: "custom", source_ref: null, mechanic: null, force: null } as Exercise;
  expect(similarTo(by(BENCH), [...catalog, mine], new Map(), home)).toContain(mine);
  expect(similarTo(mine, catalog, new Map(), home)).not.toEqual([]);
});
