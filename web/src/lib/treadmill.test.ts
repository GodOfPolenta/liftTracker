// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, expect, test } from "vitest";
import { onRecorded, recordedNow, recordingOf, startTreadmill } from "./treadmill";
import type { Exercise, Workout } from "./types";

const g = globalThis as { LiftTrackerHost?: object; LiftTrackerTreadmill?: { changed: () => void } };
afterEach(() => {
  delete g.LiftTrackerHost;
  delete g.LiftTrackerTreadmill;
});

const item = (id: string, name: string, done: boolean[]) => ({
  id, position: 1, exercise: { id: name, name, source: "custom" }, notes: null,
  sets: done.map((completed, n) => ({ id: `${id}${n}`, position: n + 1, set_type: "normal", completed })),
});
const workout = { id: "w", exercises: [item("t", "Tapis roulant", [true, false]), item("b", "Cyclette", [false]), item("q", "Squat", [false])] } as unknown as Workout;
const none = new Map<string, Exercise>();

test("a recording leads back to its own set and machine, not to the next one", () => {
  const calls: unknown[] = [];
  g.LiftTrackerHost = { machineOpen: (...a: unknown[]) => calls.push(a) };
  const found = recordingOf(workout, { workout: "w", set: "b0" }, none)!;
  expect([found.exercise.id, found.set.id]).toEqual(["b", "b0"]);
  found.open();
  expect(calls).toEqual([["w", "b0", "bike"]]);
});

test("there is no way back without a recording of this workout, or once its set is ticked", () => {
  g.LiftTrackerHost = { machineOpen: () => undefined };
  expect(recordingOf(workout, null, none)).toBeNull();
  expect(recordingOf(workout, { workout: "other", set: "b0" }, none)).toBeNull();
  expect(recordingOf(workout, { workout: "w", set: "gone" }, none)).toBeNull();
  expect(recordingOf(workout, { workout: "w", set: "t0" }, none)).toBeNull();
  expect(recordingOf(workout, { workout: "w", set: "q0" }, none)).toBeNull();
  delete g.LiftTrackerHost;
  expect(recordingOf(workout, { workout: "w", set: "b0" }, none)).toBeNull();
});

test("the page hears when a recording starts and ends, once each", () => {
  let recording = "";
  g.LiftTrackerHost = { treadmillTake: () => "", treadmillRecording: () => recording };
  let heard = 0;
  const stop = onRecorded(() => heard++);
  startTreadmill(() => undefined);
  expect([recordedNow(), heard]).toEqual([null, 0]);
  recording = JSON.stringify({ workout: "w", set: "t1" });
  g.LiftTrackerTreadmill!.changed();
  g.LiftTrackerTreadmill!.changed();
  expect([recordedNow(), heard]).toEqual([{ workout: "w", set: "t1" }, 1]);
  recording = "";
  g.LiftTrackerTreadmill!.changed();
  expect([recordedNow(), heard]).toEqual([null, 2]);
  stop();
});
