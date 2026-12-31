// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { howTo } from "./howto";
import { READY, readyRoutine, ROWS } from "./ready";
import type { Exercise } from "./types";

const file = JSON.parse(readFileSync(new URL("../../../backend/src/lifttracker_backend/catalog.json", import.meta.url), "utf8"));
const catalog = new Map(((Array.isArray(file) ? file : file.exercises) as Exercise[]).map((e) => [e.id, { ...e, source: "builtin" as const }]));

test.each(READY)("the ready routine %s is whole, without loads and only with exercises that are explained", (id) => {
  const { content, unknown, name } = readyRoutine(id, catalog, (key) => key);
  expect([unknown, name]).toEqual([0, `ready.${id}Name`]);
  expect(content.exercises).toHaveLength(ROWS[id].length);
  for (const e of content.exercises) {
    const known = catalog.get(e.exercise_id)!;
    expect(howTo(known, "it").length, known.name_en).toBeGreaterThan(2);
    for (const s of e.sets) {
      expect([s.set_type, s.load_kg]).toEqual(["normal", null]);
      // Held for a time or counted, as the exercise is.
      expect(Boolean(s.duration_s)).toBe(known.tracking_type === "duration");
      expect(Boolean(s.reps_min)).toBe(known.tracking_type !== "duration");
    }
  }
});

test("without equipment means without any", () => {
  for (const e of readyRoutine("bodyweight", catalog, (key) => key).content.exercises) expect(catalog.get(e.exercise_id)!.equipment_kinds).toEqual([]);
});
