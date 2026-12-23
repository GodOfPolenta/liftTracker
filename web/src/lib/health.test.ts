// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { activityKey, activityName, type HealthDay, type HealthSummary, hours, points, silent } from "./health";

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

  it("writes minutes as hours", () => {
    expect(hours(425)).toBe("7 h 05");
    expect(hours(419.6)).toBe("7 h 00");
  });

  it("names what never arrived and what stopped", () => {
    const summary = { missing: ["sleep"], stale: [{ type: "body_mass", last_at: "" }] } as unknown as HealthSummary;
    expect(silent(summary)).toEqual(["sleep", "body_mass"]);
  });

  it("translates the common activities and spells out the others", () => {
    expect(activityKey("walking")).toBe("activity.walking");
    expect(activityKey("rock_climbing")).toBeNull();
    expect(activityName("rock_climbing")).toBe("Rock climbing");
  });
});
