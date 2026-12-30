// SPDX-License-Identifier: AGPL-3.0-or-later
// The page with a watch app around it: routines out, workouts started there in (docs/watch-protocol.md).
import { beforeEach, expect, test, vi } from "vitest";
import type { Exercise, Routine } from "./types";

const stored = vi.hoisted(() => new Map<string, unknown>());
const broken = vi.hoisted(() => ({ now: false }));
vi.mock("./idb", () => ({
  idb: {
    get: async (_: string, key: string) => {
      if (broken.now) throw new Error("storage");
      return structuredClone(stored.get(key));
    },
    set: async (_: string, key: string, value: unknown) => void stored.set(key, structuredClone(value)),
    delete: async (_: string, key: string) => void stored.delete(key),
    entries: async () => [],
  },
}));
const told = vi.hoisted(() => [] as string[]);
vi.mock("./events", () => ({ reportEvent: (_: unknown, event: string) => void told.push(event) }));

const NOW = Date.parse("2026-12-30T17:00:00Z");
const MIN = 60_000;
const press: Exercise = {
  id: "press", source: "builtin", name_en: "Press", name_it: "Panca", equipment_kinds: ["barbell"], primary_muscles: [],
  secondary_muscles: [], tracking_type: "weight_reps", default_load_mode: "total",
};
const routine = {
  id: "r", name: "Push", revision: 1, position: 0, updated_at: "2026-12-01T10:00:00Z",
  content: { exercises: [{ key: "k", exercise_id: "press", superset_group: null, rest_s: 90, notes: null, sets: [1, 2].map(() => ({ set_type: "normal", load_kg: 40, reps_min: 8, reps_max: 8 })) }] },
} as unknown as Routine;

async function page() {
  vi.resetModules();
  const out = { snapshots: [] as any[], routines: [] as any[] };
  Object.assign(globalThis, {
    LiftTrackerHost: {
      watchPublish: (j: string) => void out.snapshots.push(JSON.parse(j)),
      watchRoutines: (j: string) => void out.routines.push(JSON.parse(j)),
    },
    document: { addEventListener: () => undefined, visibilityState: "visible" },
  });
  const store = await import("./store");
  store.getState().exercises.set("press", press);
  store.getState().routines.set("r", routine);
  await (await import("./watch-link")).startWatch();
  await vi.advanceTimersByTimeAsync(3_000);
  const send = (events: object[], routines?: number) =>
    (globalThis as any).LiftTrackerWatch.receive(JSON.stringify({ schema: "lifttracker.watch-events/1", watch: "aa", events, ...(routines ? { routines } : {}) }));
  return { store, out, send, last: () => out.snapshots.at(-1) };
}

const begin = (seq: number, workout: string, from: string, at: number) => ({ seq, workout, type: "begin", from, sets: [`${workout}-1`, `${workout}-2`], at_ms: at });
const done = (seq: number, workout: string, n: number, at: number) => ({ seq, workout, set: `${workout}-${n}`, type: "done", load: 42.5, reps: 8, at_ms: at });
const end = (seq: number, workout: string, at: number) => ({ seq, workout, type: "end", at_ms: at });

beforeEach(() => {
  stored.clear();
  told.length = 0;
  broken.now = false;
  delete (globalThis as any).LiftTrackerWatch;
  vi.useFakeTimers({ now: NOW });
});

test("a workout started, done and finished on the watch arrives whole, and only once", async () => {
  const { store, out, send, last } = await page();
  const from = out.routines[0].routines[0].workout.id;
  const events = [begin(1, "w", from, NOW - 60 * MIN), done(2, "w", 1, NOW - 50 * MIN), done(3, "w", 2, NOW - 45 * MIN), end(4, "w", NOW - 40 * MIN)];
  send(events);
  send(events);
  expect(last()).toMatchObject({ workout: null, acks: { aa: 4 } });
  const w = store.getState().workouts.get("w")!;
  expect(w).toMatchObject({ routine_id: "r", started_at: new Date(NOW - 60 * MIN).toISOString(), ended_at: new Date(NOW - 40 * MIN).toISOString() });
  expect(w.exercises[0]!.sets.map((s) => [s.id, s.load_kg, s.completed])).toEqual([["w-1", 42.5, true], ["w-2", 42.5, true]]);
  expect(store.getState().pending).toContain("workout:w");
  expect(store.getState().activeWorkoutId).toBeNull();
  // Long over: no lamp has to switch on now.
  expect(told).toEqual([]);
  // Done with other loads, the next time starts from another list.
  await vi.advanceTimersByTimeAsync(3_000);
  expect(out.routines).toHaveLength(2);
});

test("one still going on becomes the workout of the phone, which says where it began", async () => {
  const { store, out, send, last } = await page();
  send([begin(1, "w", out.routines[0].routines[0].workout.id, NOW), done(2, "w", 1, NOW)]);
  expect(store.getState().activeWorkoutId).toBe("w");
  expect(last().workout).toMatchObject({ id: "w", can_end: true, begun_on: "aa", started_ms: NOW });
  expect(last().workout.sets.map((s: any) => [s.id, s.done])).toEqual([["w-1", true], ["w-2", false]]);
  expect(told).toEqual(["workout.started"]);
  send([end(3, "w", Date.now())]);
  expect(store.getState().workouts.get("w")!.ended_at).not.toBeNull();
  expect(told).toEqual(["workout.started", "workout.ended"]);
});

test("started by mistake and deleted, nothing stays", async () => {
  const { store, out, send, last } = await page();
  send([begin(1, "w", out.routines[0].routines[0].workout.id, NOW), end(2, "w", NOW)]);
  expect(store.getState().workouts.size).toBe(0);
  expect(last()).toMatchObject({ workout: null, acks: { aa: 2 } });
});

test("the workout started last goes on, the other is closed with what was done", async () => {
  const { store, out, send } = await page();
  const from = out.routines[0].routines[0].workout.id;
  send([begin(1, "old", from, NOW - 30 * MIN), done(2, "old", 1, NOW - 20 * MIN)]);
  send([begin(3, "new", from, NOW - 5 * MIN)]);
  expect(store.getState().activeWorkoutId).toBe("new");
  expect(store.getState().workouts.get("old")!.ended_at).toBe(new Date(NOW - 20 * MIN).toISOString());
  // Begun earlier than the one on the phone, but heard of only now.
  send([begin(4, "late", from, NOW - 60 * MIN), done(5, "late", 1, NOW - 55 * MIN)]);
  expect(store.getState().activeWorkoutId).toBe("new");
  expect(store.getState().workouts.get("late")!.ended_at).toBe(new Date(NOW - 55 * MIN).toISOString());
  expect([...store.getState().workouts.keys()]).toEqual(["old", "new", "late"]);
});

test("a workout closed for a later one still gets the sets that come in another message", async () => {
  const { store, out, send } = await page();
  const from = out.routines[0].routines[0].workout.id;
  send([begin(1, "new", from, NOW - 5 * MIN)]);
  send([begin(2, "old", from, NOW - 60 * MIN)]);
  expect(store.getState().workouts.has("old")).toBe(false);
  send([done(3, "old", 1, NOW - 50 * MIN)]);
  send([done(4, "old", 2, NOW - 45 * MIN), end(5, "old", NOW - 40 * MIN)]);
  const old = store.getState().workouts.get("old")!;
  expect(old.exercises[0]!.sets.map((x) => x.completed)).toEqual([true, true]);
  expect(old.ended_at).toBe(new Date(NOW - 40 * MIN).toISOString());
  expect(store.getState().activeWorkoutId).toBe("new");
});

test("after a new start of the page a workout can still begin from the list the watch holds", async () => {
  const first = await page();
  const list = first.out.routines[0];
  first.send([], list.made_ms);
  const second = await page();
  // Nothing changed: the same list, not a new one.
  expect(second.out.routines[0].made_ms).toBe(list.made_ms);
  second.send([begin(1, "w", list.routines[0].workout.id, NOW)]);
  expect(second.store.getState().activeWorkoutId).toBe("w");
});

test("with the clock set back a new list still counts as later", async () => {
  const first = await page();
  const list = first.out.routines[0];
  first.send([], list.made_ms);
  vi.setSystemTime(NOW - 24 * 60 * MIN);
  const second = await page();
  const next = second.out.routines.at(-1);
  expect(next.made_ms).toBe(list.made_ms + 1);
  second.send([begin(1, "w", next.routines[0].workout.id, NOW)]);
  expect(second.store.getState().activeWorkoutId).toBe("w");
});

test("a workout being corrected cannot be finished on the watch, and is kept when another one starts there", async () => {
  const { store, out, send, last } = await page();
  const from = out.routines[0].routines[0].workout.id;
  send([begin(1, "w", from, NOW - 60 * MIN), done(2, "w", 1, NOW - 50 * MIN), end(3, "w", NOW - 40 * MIN)]);
  store.reopenWorkout(store.getState().workouts.get("w")!);
  expect(last().workout.can_end).toBeUndefined();
  send([end(4, "w", NOW)]);
  expect(store.getState().activeWorkoutId).toBe("w");
  send([begin(5, "x", from, NOW)]);
  expect(store.getState().activeWorkoutId).toBe("x");
  expect(store.getState().reopened).toBeNull();
  expect(store.getState().workouts.get("w")!.ended_at).toBe(new Date(NOW - 40 * MIN).toISOString());
});

test("when the storage cannot be read nothing is said to the watch, which keeps its workout", async () => {
  broken.now = true;
  const { out } = await page();
  expect(out.snapshots).toEqual([]);
  expect((globalThis as any).LiftTrackerWatch).toBeUndefined();
});

test("on an iPhone a workout begun on a Garmin watch comes through the server, also from a list of another page", async () => {
  vi.resetModules();
  delete (globalThis as any).LiftTrackerHost;
  vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Safari", maxTouchPoints: 5, languages: ["en"] });
  Object.assign(globalThis, { document: { addEventListener: () => undefined, visibilityState: "visible" } });
  const calls: { method: string; path: string; body: any }[] = [];
  let mail: object = { messages: [], prepared: [] };
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    calls.push({ method: init.method!, path, body: init.body ? JSON.parse(init.body as string) : null });
    if (path.endsWith("/watch-routines")) return new Response(null, { status: 204 });
    return new Response(JSON.stringify({ connected: true, routines: null, ...mail }), { headers: { "Content-Type": "application/json" } });
  });
  const store = await import("./store");
  store.getState().token = "t";
  store.getState().exercises.set("press", press);
  store.getState().routines.set("r", routine);
  await (await import("./watch-link")).startWatch();
  await vi.advanceTimersByTimeAsync(5_000);
  const given = calls.find((c) => c.path.endsWith("/watch-routines"))!.body;
  expect(calls[0]!.path).toBe("/api/v1/watch-workout/none?begun=true");
  expect(given.list.routines[0].workout.id).toBe(given.workouts[0].id);
  // As if another page of the person had prepared it.
  const other = { ...given.workouts[0], id: "elsewhere" };
  mail = { prepared: [other], messages: [{ schema: "lifttracker.watch-events/1", watch: "gg", events: [begin(1, "w", "elsewhere", Date.now()), done(2, "w", 1, Date.now())] }] };
  await vi.advanceTimersByTimeAsync(15_000);
  expect(store.getState().activeWorkoutId).toBe("w");
  expect(store.getState().workouts.get("w")!.exercises[0]!.sets.map((x) => x.completed)).toEqual([true, false]);
  expect(calls.findLast((c) => c.method === "PUT")).toMatchObject({ path: "/api/v1/watch-workout/w?begun=true", body: { acks: { gg: 2 }, workout: { id: "w", can_end: true } } });
  vi.unstubAllGlobals();
});
