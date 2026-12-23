// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { ART_FILES, artFor, ICON_FILES, iconFor } from "./art";

test("an exercise finds its drawing by catalog reference or by name", () => {
  expect(artFor({ source_ref: "Barbell_Squat", name: "Barbell Squat" })).toBe("/exercise-art/back-squat.svg");
  expect(artFor({ source_ref: null, name_en: "Bird-Dog" })).toBe("/exercise-art/bird-dog.svg");
  expect(artFor({ name: "x", name_it: "Plank laterale" })).toBe("/exercise-art/side-plank.svg");
  expect(artFor({ source_ref: "Landmine_180s", name: "Landmine 180's" })).toBeNull();
});

test("every drawing in the table is shipped, and every shipped drawing is used", () => {
  const shipped = readdirSync("public/exercise-art").filter((f) => f.endsWith(".svg")).map((f) => f.slice(0, -4)).sort();
  expect(ART_FILES).toEqual(shipped);
  expect(existsSync("public/exercise-art/LICENSE-ARTWORK.md") && existsSync("public/exercise-art/ATTRIBUTION.md")).toBe(true);
});

test("an exercise finds its rendered icon, and table and files match", () => {
  expect(iconFor({ source_ref: "Barbell_Squat" })).toBe("/exercise-icons/back-squat.webp");
  expect(iconFor({ name: "x", name_it: "Trazioni alla sbarra" })).toBe("/exercise-icons/pull-up-bar.webp");
  expect(iconFor({ name: "Something else" })).toBeNull();
  const shipped = readdirSync("public/exercise-icons").map((f) => f.replace(".webp", "")).sort();
  expect(ICON_FILES).toEqual(shipped);
});
