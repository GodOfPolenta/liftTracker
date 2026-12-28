// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, expect, test } from "vitest";
import { cameraApart, host, reportRest, type SaveResult, saveWithHost } from "./host";

const g = globalThis as { LiftTrackerHost?: unknown };
afterEach(() => delete g.LiftTrackerHost);

test("without the app around it, reporting a rest does nothing", () => {
  expect(host()).toBeUndefined();
  expect(() => reportRest({ startMs: 0, endMs: 1, title: "a", text: "b" })).not.toThrow();
});

test("the app is told when a rest starts and stops, and its errors stay there", () => {
  const calls: unknown[] = [];
  g.LiftTrackerHost = {
    restSince: (...a: unknown[]) => calls.push(a),
    restStart: (...a: unknown[]) => calls.push(a),
    restStop: () => {
      throw new Error("bridge gone");
    },
  };
  reportRest({ startMs: 2000, endMs: 5000, title: "Squat", text: "100 kg × 5" });
  expect(calls).toEqual([[2000], [5000, "Squat", "100 kg × 5"]]);
  expect(() => reportRest(null)).not.toThrow();
});

test("an app that does not know when a rest began still gets the rest", () => {
  const calls: unknown[] = [];
  g.LiftTrackerHost = { restStart: (...a: unknown[]) => calls.push(a) };
  reportRest({ startMs: 2000, endMs: 5000, title: "Squat", text: "" });
  expect(calls).toEqual([[5000, "Squat", ""]]);
});

test("the camera is a choice of its own only where the app says so", () => {
  expect(cameraApart()).toBe(false);
  g.LiftTrackerHost = {};
  expect(cameraApart()).toBe(false);
  g.LiftTrackerHost = { camera: () => "" };
  expect(cameraApart()).toBe(false);
  g.LiftTrackerHost = { camera: () => "yes" };
  expect(cameraApart()).toBe(true);
});

test("the app saves a file and says whether it did", async () => {
  expect(saveWithHost("a.json", "{}")).toBeNull();
  const calls: unknown[] = [];
  g.LiftTrackerHost = { saveFile: (...a: unknown[]) => calls.push(a) };
  const saved = (r: SaveResult) => (globalThis as unknown as { LiftTrackerFiles: { saved: (r: SaveResult) => void } }).LiftTrackerFiles.saved(r);
  const first = saveWithHost("a.json", "1");
  const second = saveWithHost("b.json", "2");
  saved("saved");
  expect(calls).toEqual([["a.json", "1"], ["b.json", "2"]]);
  expect(await first).toBe("closed");
  expect(await second).toBe("saved");
});
