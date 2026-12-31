// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { translate } from "../lib/i18n";
import type { Exercise, WorkoutSet } from "../lib/types";
import { unitsOf } from "../lib/units";
import { setsDoneText } from "./setText";

const exercise = { id: "press", tracking_type: "weight_reps" } as Exercise;
const plank = { id: "plank", tracking_type: "duration" } as Exercise;
const did = (sets: Partial<WorkoutSet>[], e = exercise, system: "metric" | "imperial" = "metric") =>
  setsDoneText(
    sets.map((s) => ({ load_kg: null, load_mode: "total", reps: null, set_type: "normal", completed: true, ...s }) as WorkoutSet),
    unitsOf({ unit_system: system }, "it"),
    (key, vars) => translate("it", key, vars),
    e,
  );
const read = (...a: Parameters<typeof did>) => did(...a).replaceAll("\u00a0", " ");

test("a load is written once for the sets in a row that had it", () => {
  expect(read([5, 5, 5, 4].map((reps) => ({ load_kg: 90, reps })))).toBe("90 kg × 5, 5, 5, 4");
  expect(read([15, 15, 15].map((reps) => ({ load_kg: 8, load_mode: "per_hand", reps })))).toBe("8 kg per mano × 15, 15, 15");
});

test("every new load is written with its unit", () => {
  expect(read([{ load_kg: 60, reps: 10 }, { load_kg: 70, reps: 8 }, { load_kg: 70, reps: 7 }, { load_kg: 60, reps: 10 }])).toBe("60 kg × 10 · 70 kg × 8, 7 · 60 kg × 10");
  expect(read([{ load_kg: 20.41, reps: 10 }, { load_kg: 22.68, reps: 8 }], exercise, "imperial")).toBe("45 lb × 10 · 50 lb × 8");
});

test("loads meant in different ways, or missing, are written whole", () => {
  expect(read([{ load_kg: 20, reps: 10 }, { load_kg: 10, load_mode: "per_hand", reps: 8 }])).toBe("20 kg × 10 · 10 kg per mano × 8");
  expect(read([{ reps: 10 }, { load_kg: 5, reps: 8 }, { load_kg: 10, reps: 6 }])).toBe("10 rip. · 5 kg × 8 · 10 kg × 6");
});

test("without a load, each side and held for a time", () => {
  expect(read([12, 10, 8].map((reps) => ({ reps })))).toBe("12, 10, 8 rip.");
  expect(read([{ load_kg: 10, reps: 8, reps_left: 8, reps_right: 8 }, { load_kg: 10, reps: 7, reps_left: 7, reps_right: 7 }])).toBe("10 kg × 8, 7 per lato");
  expect(read([{ duration_s: 45 }, { duration_s: 40 }], plank)).toBe("0:45, 0:40");
});

test("a line never breaks between a load and its reps", () => {
  expect(did([{ load_kg: 60, reps: 10 }, { load_kg: 60, reps: 9 }, { load_kg: 70, reps: 8 }]).split(" ")).toEqual(["60\u00a0kg\u00a0×\u00a010,", "9", "·", "70\u00a0kg\u00a0×\u00a08"]);
});
