// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { ART_FILES, artFor, figureModel, ICON_FILES, iconFor } from "./art";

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

test("an exercise finds its icon in both styles, and table and files match", () => {
  expect(iconFor({ source_ref: "Barbell_Squat" })).toBe("/exercise-icons/back-squat.webp");
  expect(iconFor({ name: "x", name_it: "Trazioni alla sbarra" })).toBe("/exercise-icons/pull-up-bar.webp");
  expect(iconFor({ source_ref: "V-Bar_Pullup" }, true)).toBe("/exercise-icons/drawn/pull-up.webp");
  expect(iconFor({ name: "Something else" })).toBeNull();
  for (const folder of ["public/exercise-icons", "public/exercise-icons/drawn", "public/exercise-icons/woman"]) {
    const shipped = readdirSync(folder).filter((f) => f.endsWith(".webp")).map((f) => f.slice(0, -5)).sort();
    expect(ICON_FILES).toEqual(shipped);
  }
});

test("the figure follows the choice, else the sex of the profile", () => {
  expect(figureModel({})).toBe("man");
  expect(figureModel({ sex: "female" })).toBe("woman");
  expect(figureModel({ sex: "female", figure_model: "man" })).toBe("man");
  expect(iconFor({ source_ref: "Barbell_Squat" }, false, false, true)).toBe("/exercise-icons/woman/back-squat.webp");
  expect(iconFor({ source_ref: "Barbell_Squat" }, true, false, true)).toBe("/exercise-icons/drawn/back-squat.webp");
});

test("an exercise animated at home and on a gym machine has the icon of the equipment chosen", () => {
  expect(iconFor({ source_ref: "Leg_Press" })).toBe("/exercise-icons/jammer-leg-press.webp");
  expect(iconFor({ source_ref: "Leg_Press" }, false, true)).toBe("/exercise-icons/leg-press-45.webp");
  expect(iconFor({ source_ref: "Barbell_Squat" }, false, true)).toBe("/exercise-icons/back-squat.webp");
  expect(iconFor({ source_ref: "Hack_Squat" })).toBe("/exercise-icons/hack-squat.webp");
  expect(iconFor({ source_ref: "Walking_Treadmill" })).toBe("/exercise-icons/incline-treadmill-walk.webp");
  expect(iconFor({ source_ref: "Walking_Treadmill" }, false, true)).toBe("/exercise-icons/treadmill-walk.webp");
});
