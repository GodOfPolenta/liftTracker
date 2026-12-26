// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { databaseOf, isDatabaseOfOther, other, otherHeader, parseOther } from "./other";

test("without a person chosen, requests and data are one's own", () => {
  expect(other()).toBeNull();
  expect(otherHeader()).toEqual({});
  expect(databaseOf(null)).toBe("lifttracker");
});

test("what was kept is read again, and anything else is nobody", () => {
  expect(parseOther('{"id":"a","name":"Carla","level":"coach"}')).toEqual({ id: "a", name: "Carla", level: "coach" });
  // In doubt, the level that shows and writes less.
  expect(parseOther('{"id":"a","name":"Carla"}')?.level).toBe("friend");
  for (const text of [null, "", "{", "null", '{"id":1,"name":"x"}', '{"name":"x"}']) expect(parseOther(text)).toBeNull();
});

test("the data of a person never lands in one's own database", () => {
  const theirs = databaseOf({ id: "a", name: "Carla", level: "friend" });
  expect(theirs).not.toBe(databaseOf(null));
  expect(isDatabaseOfOther(theirs)).toBe(true);
  expect(isDatabaseOfOther(databaseOf(null))).toBe(false);
});
