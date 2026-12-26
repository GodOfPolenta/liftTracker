// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, expect, it, vi } from "vitest";
import { reportEvent } from "./events";

afterEach(() => vi.unstubAllGlobals());

it("sends an event once, also when the server is away", async () => {
  const fetched = vi.fn().mockRejectedValue(new TypeError("offline"));
  vi.stubGlobal("fetch", fetched);
  reportEvent("lt_x", "workout.started");
  await new Promise((done) => setTimeout(done));
  expect(fetched).toHaveBeenCalledTimes(1);
  expect(fetched.mock.calls[0]![0]).toBe("/api/v1/events");
  expect(fetched.mock.calls[0]![1]).toMatchObject({ method: "POST", body: '{"event":"workout.started"}' });
});

it("sends nothing before signing in", () => {
  const fetched = vi.fn();
  vi.stubGlobal("fetch", fetched);
  reportEvent(null, "workout.ended");
  expect(fetched).not.toHaveBeenCalled();
});
