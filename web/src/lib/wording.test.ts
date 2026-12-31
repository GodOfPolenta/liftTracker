// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { metricText } from "./wording";

test("measures become round metric ones", () => {
  expect(metricText("A 150 lb person will burn about 150 calories")).toBe("A 70 kg person will burn about 150 calories");
  expect(metricText("small plates (25-lb ones) as opposed to larger plates (like 35-45lb ones)")).toBe("small plates (10 kg ones) as opposed to larger plates (like 15–20 kg ones)");
  expect(metricText("Place a block about 12 inches in front of a flat bench")).toBe("Place a block about 30 cm in front of a flat bench");
  expect(metricText("one 12 to 16 inches high")).toBe("one 30–40 cm high");
  expect(metricText("feet three to four inches apart")).toBe("feet 8–10 cm apart");
  expect(metricText("three and a half inches away")).toBe("9 cm away");
  expect(metricText("running 8 miles per hour for 30 minutes")).toBe("running 13 km/h for 30 minutes");
  expect(metricText("sprinting for 10 yards")).toBe("sprinting for 9 m");
  expect(metricText("Kneel 1-2 feet in front")).toBe("Kneel 30–60 cm in front");
  expect(metricText("typically 30-50 feet.")).toBe("typically 9–15 m.");
  expect(metricText("circles of about 1 foot in diameter")).toBe("circles of about 30 cm in diameter");
  expect(metricText("a bench about 2 feet in front")).toBe("a bench about 60 cm in front");
});

test("measures without a number too, and parts of the body are left alone", () => {
  expect(metricText("Stand a couple feet back")).toBe("Stand about 60 cm back");
  expect(metricText("lower it about a few inches")).toBe("lower it about a few centimetres");
  for (const same of ["Move one foot forward", "Place your feet shoulder width apart", "Do 10 to 12 reps", "Lift both feet, 2 seconds up"]) expect(metricText(same)).toBe(same);
});

test("no imperial measure is left in the catalog", () => {
  const catalog = JSON.parse(readFileSync("../backend/src/lifttracker_backend/catalog.json", "utf8"));
  const exercises: { name_en: string; instructions_en: string | null }[] = Array.isArray(catalog) ? catalog : catalog.exercises;
  const left = exercises.flatMap((e) => (metricText(e.instructions_en ?? "").match(/.{0,30}\b(inch(es)?|lbs?|pounds?|miles?|mph|yards?|\d+ (feet|foot|ft))\b.{0,20}/gi) ?? []).map((m) => `${e.name_en}: ${m}`));
  expect(left).toEqual([]);
});
