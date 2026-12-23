// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { mainRecords } from "./records";

test("each exercise keeps its most telling record", () => {
  const r = (exercise_id: string, kind: string) => ({ exercise_id, kind });
  expect(mainRecords([r("squat", "set_volume"), r("squat", "max_load"), r("curl", "session_volume"), r("squat", "e1rm")])).toEqual([r("squat", "max_load"), r("curl", "session_volume")]);
  expect(mainRecords([])).toEqual([]);
});
