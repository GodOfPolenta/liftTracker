// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { type Change, endpoint, planPull, pushOutcome } from "./sync";

function change(seq: number, kind: string, id: string, deleted = false): Change {
  return { seq, kind, id, updated_at: "2026-12-22T10:00:00Z", deleted };
}

test("a pull downloads each changed document once and skips those waiting to be pushed", () => {
  const plan = planPull(
    [change(1, "routine", "a"), change(2, "workout", "b"), change(3, "routine", "a", true), change(4, "gym", "g"), change(5, "measurement", "m")],
    new Set(["workout:b"]),
  );
  expect(plan.fetch).toEqual([
    { kind: "routine", id: "a" },
    { kind: "gym", id: "g" },
  ]);
  expect([plan.catalog, plan.proposals, plan.profile]).toEqual([false, false, false]);
});

test("exercise, proposal and profile changes refresh their own lists", () => {
  const plan = planPull([change(1, "exercise", "x"), change(2, "proposal", "p"), change(3, "profile", "u")], new Set());
  expect(plan).toEqual({ fetch: [], catalog: true, proposals: true, profile: true });
  expect(planPull([change(3, "profile", "u")], new Set(["profile:u"])).profile).toBe(false);
});

test("push outcomes", () => {
  expect(pushOutcome(200)).toBe("done");
  expect(pushOutcome(409)).toBe("replace");
  expect(pushOutcome(null)).toBe("retry");
  expect(pushOutcome(503)).toBe("retry");
  expect(pushOutcome(401)).toBe("unauthorized");
  expect(pushOutcome(400)).toBe("failed");
  expect(pushOutcome(403)).toBe("failed");
});

test("endpoints", () => {
  expect(endpoint("workout", "w")).toBe("/api/v1/workouts/w");
  expect(endpoint("profile", "u")).toBe("/api/v1/me/profile");
});
