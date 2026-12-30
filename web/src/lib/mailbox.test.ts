// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiFailure } from "./api";
import { AFTER_END_MS, type Answer, LOOK_EVERY_MS, LOOK_IDLE_MS, Mailbox } from "./mailbox";

function setup(begun = false) {
  const w = {
    time: 0,
    visible: true,
    calls: [] as string[],
    received: [] as string[],
    answer: (): Answer => ({ connected: true, messages: [] }),
    onReceive: () => {},
    timers: [] as { at: number; run: () => void }[],
    /** Lets time pass, with the answers of the server in between. */
    async pass(ms: number) {
      const end = w.time + ms;
      for (;;) {
        for (let i = 0; i < 5; i++) await Promise.resolve();
        const due = w.timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        w.timers = w.timers.filter((t) => t !== due);
        w.time = due.at;
        due.run();
      }
      w.time = end;
    },
  };
  const box = new Mailbox({
    begun,
    wanted: () => void w.calls.push("wanted"),
    give: async (body) => void w.calls.push(`give ${JSON.stringify(body)}`),
    async call(method, workout, snapshot) {
      w.calls.push([method, workout ?? "none", snapshot].filter(Boolean).join(" "));
      return w.answer();
    },
    receive: (m) => {
      w.received.push(m);
      w.onReceive();
    },
    visible: () => w.visible,
    now: () => w.time,
    later: (run, ms) => {
      const t = { at: w.time + ms, run };
      w.timers.push(t);
      return () => void (w.timers = w.timers.filter((x) => x !== t));
    },
  });
  return { w, box };
}

test("without a watch the server is asked once, and again when the page comes back", async () => {
  const { w, box } = setup();
  w.answer = () => ({ connected: false, messages: [] });
  box.offer(null, "none");
  await w.pass(60_000);
  expect(w.calls).toEqual([]);
  box.offer("w1", "s1");
  await w.pass(60_000);
  box.offer("w1", "s2");
  await w.pass(60_000);
  expect(w.calls).toEqual(["GET w1"]);
  w.answer = () => ({ connected: true, messages: [] });
  box.back();
  await w.pass(0);
  expect(w.calls).toEqual(["GET w1", "GET w1", "PUT w1 s2"]);
});

test("with a watch every change goes out, and what the watch sent comes in and is acknowledged", async () => {
  const { w, box } = setup();
  box.offer("w1", "s1");
  await w.pass(0);
  expect(w.calls).toEqual(["GET w1", "PUT w1 s1"]);
  w.calls.length = 0;
  await w.pass(LOOK_EVERY_MS);
  expect(w.calls).toEqual(["GET w1"]);

  w.onReceive = () => box.offer("w1", "s2");
  w.answer = () => ({ connected: true, messages: w.received.length ? [] : [{ n: 1 }] });
  await w.pass(LOOK_EVERY_MS);
  expect(w.received).toEqual(['{"n":1}']);
  expect(w.calls).toEqual(["GET w1", "GET w1", "PUT w1 s2"]);
});

test("a hidden page sleeps", async () => {
  const { w, box } = setup();
  box.offer("w1", "s1");
  await w.pass(0);
  w.visible = false;
  w.calls.length = 0;
  await w.pass(60_000);
  expect(w.calls).toEqual([]);
  w.visible = true;
  box.back();
  await w.pass(0);
  expect(w.calls).toEqual(["GET w1"]);
});

test("after the end it says so and waits a little for the last sets", async () => {
  const { w, box } = setup();
  box.offer("w1", "s1");
  await w.pass(0);
  w.calls.length = 0;
  box.offer(null, "none");
  await w.pass(AFTER_END_MS + LOOK_EVERY_MS);
  expect(w.calls[0]).toBe("PUT w1 none");
  const asked = w.calls.length;
  expect(asked).toBeGreaterThan(40);
  await w.pass(600_000);
  expect(w.calls.length).toBe(asked);
});

test("a new workout takes the place of the one before, an old one is asked for once", async () => {
  const { w, box } = setup();
  box.follow("w0");
  box.offer(null, "none");
  await w.pass(0);
  expect(w.calls).toEqual(["GET w0", "PUT w0 none"]);
  w.calls.length = 0;
  await w.pass(60_000);
  expect(w.calls).toEqual([]);
  box.offer("w1", "s1");
  await w.pass(0);
  expect(w.calls).toEqual(["GET w1", "PUT w1 s1"]);
});

test("offline it tries again, an old server is left alone", async () => {
  const { w, box } = setup();
  w.answer = () => {
    throw new ApiFailure(null, "offline", "");
  };
  box.offer("w1", "s1");
  await w.pass(10_000);
  expect(w.calls).toEqual(["GET w1", "GET w1"]);
  w.answer = () => {
    throw new ApiFailure(404, "not_found", "");
  };
  await w.pass(600_000);
  expect(w.calls).toEqual(["GET w1", "GET w1", "GET w1"]);
});

test("a phone looks for workouts begun on the watch, and gives it the routines once", async () => {
  const { w, box } = setup(true);
  w.answer = () => ({ connected: true, messages: [], routines: 5 });
  box.offer(null, "empty");
  await w.pass(0);
  expect(w.calls).toEqual(["GET none", "wanted", "PUT none empty"]);
  w.calls.length = 0;
  box.offerRoutines(7, () => ({ n: 7 }));
  await w.pass(LOOK_IDLE_MS);
  // The server goes on saying 5: a later one, of another page, is not fought.
  expect(w.calls).toEqual(["GET none", 'give {"n":7}', "GET none"]);
  w.calls.length = 0;
  box.offer("w1", "s1");
  await w.pass(LOOK_EVERY_MS);
  expect(w.calls).toEqual(["GET w1", "wanted", "PUT w1 s1", "GET w1"]);
  box.offer(null, "empty");
  await w.pass(AFTER_END_MS + 2 * LOOK_IDLE_MS);
  expect(w.calls.at(-1)).toBe("GET none");
});

test("a phone without a watch asks once", async () => {
  const { w, box } = setup(true);
  w.answer = () => ({ connected: false, messages: [] });
  box.offer(null, "empty");
  await w.pass(600_000);
  box.offer(null, "other");
  await w.pass(600_000);
  expect(w.calls).toEqual(["GET none"]);
});
