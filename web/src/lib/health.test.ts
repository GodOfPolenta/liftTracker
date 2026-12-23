// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { activityKey, activityName, type HealthDay, type HealthSummary, points, silent } from "./health";

const day = (date: string, steps: number | null): HealthDay => ({
  date,
  partial: false,
  steps,
  sleep: null,
  resting_hr_bpm: null,
  hrv_ms: null,
  body_mass_kg: null,
});

describe("health page", () => {
  it("draws the days oldest first and skips the ones without data", () => {
    const days = [day("2026-03-03", 300), day("2026-03-02", null), day("2026-03-01", 0)];
    expect(points(days, (d) => d.steps)).toEqual([
      { date: "2026-03-01", value: 0 },
      { date: "2026-03-03", value: 300 },
    ]);
    expect(points(days, (d) => d.sleep?.asleep_min)).toEqual([]);
  });

  it("names what never arrived and what stopped, and never asks for sleep", () => {
    const summary = { missing: ["sleep", "steps"], stale: [{ type: "body_mass", last_at: "" }] } as unknown as HealthSummary;
    expect(silent(summary)).toEqual(["steps", "body_mass"]);
  });

  it("translates the common activities and spells out the others", () => {
    expect(activityKey("walking")).toBe("activity.walking");
    expect(activityKey("rock_climbing")).toBeNull();
    expect(activityName("rock_climbing")).toBe("Rock climbing");
  });
});
