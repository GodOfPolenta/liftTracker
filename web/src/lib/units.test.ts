// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { barbellTotals, dumbbellLoads, platesPerSide, stepLoad } from "./plates";
import type { Gym, WorkoutSet } from "./types";
import { unitsOf } from "./units";
import { storedLoads } from "./watch";
import { warmupRamp } from "./workout";

const metric = unitsOf({}, "it");
const lb = unitsOf({ unit_system: "imperial" }, "en");
const kgOf = (pounds: number) => lb.storedLoad(pounds);

const gym = {
  id: "g", name: "", shared: false, stations: [], updated_at: "",
  equipment: [
    { id: "b", kind: "barbell", name: "", quantity: 1, attributes: { bar_kg: kgOf(45) } },
    ...[45, 25, 10, 5, 2.5].map((m) => ({ id: `p${m}`, kind: "plate", name: "", quantity: 4, attributes: { mass_kg: kgOf(m) } })),
    { id: "d", kind: "adjustable_dumbbell", name: "", quantity: 2, attributes: { min_kg: kgOf(5), max_kg: kgOf(50), increment_kg: kgOf(5) } },
  ],
} as Gym;

test("metric shows and keeps the stored numbers as they are", () => {
  expect([0, 1.125, 72.5, 61.23497].map(metric.shownLoad)).toEqual([0, 1.125, 72.5, 61.23]);
  expect(metric.storedLoad(72.5)).toBe(72.5);
  // A gym with plates in pounds, used by someone who reads kg.
  expect(metric.storedLoad(61.23, [kgOf(135)])).toBe(kgOf(135));
  expect([metric.load(72.5), metric.total(1234.4), metric.far(3104), metric.fast(1.3889), metric.high(120)]).toEqual(["72,5 kg", "1.234 kg", "3,1 km", "5 km/h", "120 m"]);
});

test("every load typed in pounds comes back as typed, and every distance in miles", () => {
  for (let tenths = 0; tenths <= 10_000; tenths++) expect(lb.shownLoad(lb.storedLoad(tenths / 10))).toBe(tenths / 10);
  for (let quarters = 0; quarters <= 4000; quarters++) expect(lb.shownLoad(lb.storedLoad(quarters / 4))).toBe(quarters / 4);
  for (let cents = 0; cents <= 3000; cents++) expect(lb.shownDistance(lb.storedDistance(cents / 100))).toBe(cents / 100);
});

test("loads logged in kg read in pounds without being changed", () => {
  expect([lb.load(60), lb.load(20), lb.load(kgOf(47.5))]).toEqual(["132.3 lb", "44.1 lb", "47.5 lb"]);
  expect([lb.total(13_000), lb.far(5000), lb.fast(1.3889), lb.high(120)]).toEqual(["28,660 lb", "3.11 mi", "3.1 mph", "394 ft"]);
  expect([lb.weight(77), lb.weight(57.5)]).toEqual(["169.8 lb", "126.8 lb"]);
  // The gym's own load is meant when the number typed reads like it.
  expect(lb.storedLoad(132.3, [50, 60, 70])).toBe(60);
});

test("plates and dumbbells in pounds add up", () => {
  const totals = barbellTotals(gym).map(lb.shownLoad);
  expect(totals).toContain(135);
  expect(totals.every((v) => v % 5 === 0)).toBe(true);
  for (const total of totals) expect(platesPerSide(gym, kgOf(total), kgOf(45))).not.toBeNull();
  expect(platesPerSide(gym, kgOf(135), kgOf(45))!.map(lb.shownLoad)).toEqual([45]);
  expect(platesPerSide(gym, kgOf(136), kgOf(45))).toBeNull();
  expect(dumbbellLoads(gym).map(lb.shownLoad)).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
  expect(lb.shownLoad(stepLoad(dumbbellLoads(gym), kgOf(25), 1))).toBe(30);
});

test("without the gym's loads the steps are of 5 lb", () => {
  let load = 0;
  for (let i = 1; i <= 60; i++) {
    load = stepLoad([], load, 1, lb.stepKg);
    expect(lb.shownLoad(load)).toBe(5 * i);
  }
  for (const step of warmupRamp(kgOf(225), [], 3, lb.stepKg)) expect(lb.shownLoad(step.load_kg) % 5).toBe(0);
});

test("a load confirmed on the watch as it was shown is not rewritten", () => {
  const stored = storedLoads(lb, () => []);
  const set = { load_kg: 60 } as WorkoutSet;
  expect(stored(132.3, set, "x")).toBe(60);
  expect(lb.shownLoad(stored(135, set, "x"))).toBe(135);
});

test("the volume of several weeks is shortened from ten thousand on", () => {
  const metric = unitsOf({ unit_system: "metric" }, "en");
  const imperial = unitsOf({ unit_system: "imperial" }, "en");
  expect(metric.sum(9999)).toBe(metric.total(9999));
  expect(metric.sum(86_400)).toBe("86.4 t");
  expect(imperial.sum(20_000)).toBe("44.1k lb");
  expect(imperial.sum(86_400)).toBe("190k lb");
});

test("equipment is written as it is marked, whatever the person reads", () => {
  const kg = unitsOf({ unit_system: "metric" }, "en");
  expect([kg.marked(20), kg.marked(20.41166), kg.marked(1.13398), kg.marked(1.25)]).toEqual(["20 kg", "45 lb", "2.5 lb", "1.25 kg"]);
  expect(unitsOf({ unit_system: "imperial" }, "en").marked(20)).toBe("20 kg");
});
