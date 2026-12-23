// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { canReload, scriptOf } from "./update";

test("the version of a page is the name of its script", () => {
  expect(scriptOf('<script type="module" crossorigin src="/assets/index-Ab_1-x.js"></script>')).toBe("/assets/index-Ab_1-x.js");
  expect(scriptOf('<script type="module" src="/src/main.tsx"></script>')).toBeNull();
});

test("a new version is taken only where nothing can be lost", () => {
  const home = { hash: "#/", workout: false, busy: false };
  expect(canReload(home)).toBe(true);
  expect(canReload({ ...home, hash: "" })).toBe(true);
  expect(canReload({ ...home, hash: "#/routines" })).toBe(true);
  expect(canReload({ ...home, hash: "#/routines/1" })).toBe(false);
  expect(canReload({ ...home, workout: true })).toBe(false);
  expect(canReload({ ...home, busy: true })).toBe(false);
});
