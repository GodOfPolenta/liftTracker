// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, it } from "vitest";
import { fitted } from "./pictures";

it("makes a picture smaller and never larger", () => {
  expect(fitted(4000, 3000)).toEqual([2000, 1500]);
  expect(fitted(1080, 2400)).toEqual([900, 2000]);
  expect(fitted(800, 600)).toEqual([800, 600]);
  expect(fitted(9000, 2)).toEqual([2000, 1]);
});
