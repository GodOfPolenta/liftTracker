// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { answered, lastWorkingSet, shouldAsk, withFeedback, withRir } from "./feedback";
import type { Workout, WorkoutSet } from "./types";

const set = (id: string, patch: Partial<WorkoutSet> = {}) => ({ id, set_type: "normal", completed: true, reps: 8, ...patch }) as WorkoutSet;
const END = Date.parse("2026-12-23T19:00:00Z");
const workout = {
  id: "w",
  ended_at: "2026-12-23T19:00:00Z",
  updated_at: "2026-12-23T19:00:00Z",
  exercises: [
    { id: "a", sets: [set("a1", { set_type: "warmup" }), set("a2"), set("a3"), set("a4", { completed: false })] },
    { id: "b", sets: [set("b1", { set_type: "warmup" })] },
  ],
} as Workout;

describe("feedback", () => {
  it("puts the reps in reserve on the last working set done", () => {
    const w = withRir(workout, "a", 2, END + 1000);
    expect(w.exercises[0]!.sets.map((s) => s.rir)).toEqual([undefined, undefined, 2, undefined]);
    expect(w.updated_at).toBe("2026-12-23T19:00:01.000Z");
    expect(lastWorkingSet(workout.exercises[1]!)).toBeUndefined();
    expect(withRir(workout, "b", 2).exercises[1]).toBe(workout.exercises[1]);
  });

  it("keeps zero as an answer and forgets the ones taken back", () => {
    const calm = withFeedback(workout, { pain: 0 });
    expect(calm.feedback).toEqual({ pain: 0 });
    expect(withFeedback(calm, { energy: 3 }).feedback).toEqual({ pain: 0, energy: 3 });
    expect(withFeedback(calm, { pain: null }).feedback).toBeNull();
  });

  it("asks only after a recent workout without answers", () => {
    expect(shouldAsk(workout, END + 3_600_000)).toBe(true);
    expect(shouldAsk(workout, END + 72 * 3_600_000)).toBe(false);
    expect(shouldAsk(withRir(workout, "a", 0), END + 3_600_000)).toBe(false);
    expect(answered(withFeedback(workout, { pain: 0 }))).toBe(true);
    expect(shouldAsk({ ...workout, ended_at: null }, END)).toBe(false);
  });
});
