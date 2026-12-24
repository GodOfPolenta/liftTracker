// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ICON_FILES } from "./art";
import { HOW_TO, howTo } from "./howto";

test("every exercise with an animation has its points in both languages, short enough to read at a glance", () => {
  expect(Object.keys(HOW_TO).sort()).toEqual(ICON_FILES);
  for (const [slug, texts] of Object.entries(HOW_TO)) {
    for (const p of [...texts.en, ...texts.it]) expect(p.length, `${slug}: ${p}`).toBeLessThanOrEqual(95);
  }
});

test("points are found by catalog reference and by the name of the user's own exercise", () => {
  expect(howTo({ source_ref: "Barbell_Squat" }, "it")).toBe(HOW_TO["back-squat"]!.it);
  expect(howTo({ source_ref: null, name_en: "Bird Dog" }, "en")).toBe(HOW_TO["bird-dog"]!.en);
  expect(howTo({ name: "Something else" }, "it")).toEqual([]);
});
