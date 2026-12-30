// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { cleanShared, dataOf, fitted, fromDigits, fromWorkout, pack, toDigits, toKeep, toShare, unpack } from "./shared";
import type { Exercise, Routine, RoutineSet, Workout } from "./types";

const catalog = JSON.parse(readFileSync("../backend/src/lifttracker_backend/catalog.json", "utf8")).exercises as Exercise[];
const own: Exercise = { id: "11111111-1111-4111-8111-111111111111", source: "custom", name_en: "Belt squat", name_it: "Squat alla cintura", equipment_kinds: ["machine"], primary_muscles: ["quadriceps"], secondary_muscles: [], tracking_type: "weight_reps", category: "strength", default_load_mode: "total" };
const exercises = new Map([...catalog, own].map((e) => [e.id, e]));
const [squat, bench, plank] = ["Barbell_Squat", "Barbell_Bench_Press_-_Medium_Grip", "Plank"].map((ref) => catalog.find((e) => e.source_ref === ref)!) as [Exercise, Exercise, Exercise];

const set = (reps_min: number, reps_max: number, more: Partial<RoutineSet> = {}): RoutineSet => ({ set_type: "normal", reps_min, reps_max, load_kg: 100, load_mode: "total", ...more });
const routine: Routine = {
  id: "r", name: "Gambe – “forti” 💪", updated_at: "2026-12-30T10:00:00Z",
  received: { from: "Someone", at: "2026-12-01" },
  content: {
    notes: "Il lunedì",
    once: true,
    exercises: [
      { key: "a", exercise_id: squat.id, rest_s: 180, notes: "Scendi piano", sets: [{ set_type: "warmup", reps_min: 5, reps_max: 5 }, set(5, 8, { rir: 2 }), set(5, 8, { rir: 2 }), set(12, 12, { set_type: "drop", rest_s: 0 })] },
      { key: "b", exercise_id: own.id, superset_group: 4, rest_s: 0, sets: [set(10, 10), set(10, 10)] },
      { key: "c", exercise_id: plank.id, superset_group: 4, rest_s: 60, sets: [{ set_type: "normal", duration_s: 45 }] },
    ],
  },
};

test("the short ids of the catalog are all different", () => {
  expect(new Set(catalog.map((e) => e.id.slice(0, 8))).size).toBe(catalog.length);
});

test("a link and a code give back the same routine, without loads and without what is private", async () => {
  const packed = await pack(toShare(routine, exercises, true), "Anna");
  const [a, b] = [await unpack(dataOf(packed.link)!, exercises), await unpack(dataOf(packed.before + packed.digits)!, exercises)];
  expect(a).toEqual(b);
  expect(a).toMatchObject({ name: routine.name, from: "Anna", unknown: 0, content: { notes: "Il lunedì" } });
  expect(a!.content.exercises.map((e) => [e.exercise_id, e.sets.length, e.rest_s, e.superset_group, e.notes])).toEqual([
    [squat.id, 4, 180, null, "Scendi piano"],
    ["own0", 2, 0, 4, ""],
    [plank.id, 1, 60, 4, ""],
  ]);
  expect(a!.content.exercises[0]!.sets[1]).toEqual({ set_type: "normal", reps_min: 5, reps_max: 8, load_kg: null, load_mode: null, rir: 2 });
  expect(a!.content.exercises[0]!.sets[3]).toMatchObject({ set_type: "drop", rest_s: 0 });
  expect(a!.own.get("own0")).toMatchObject({ name_en: "Belt squat", name_it: "Squat alla cintura" });
  expect(JSON.stringify([a, [...a!.own]])).not.toMatch(/Someone|once|100/);
});

test("without notes there are none", () => {
  expect(JSON.stringify(toShare(routine, exercises, false))).not.toMatch(/lunedì|piano/);
});

test("the data are found in what was pasted", () => {
  expect(dataOf("Guarda: https://polentalabs.github.io/liftTracker/app/#/routine/zAb-_9 ")).toBe("zAb-_9");
  expect(dataOf("https://x.y/#/routine/12345678")).toBe("12345678");
  for (const no of ["", "ciao", "https://example.org/", "z".repeat(70_000)]) expect(dataOf(no) === null || dataOf(no) === "z").toBe(true);
});

test("digits hold every byte", () => {
  for (let n = 0; n < 40; n++) {
    const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n * 251) % 256);
    expect(fromDigits(toDigits(bytes))).toEqual(bytes);
    expect(fromDigits(toDigits(new Uint8Array(n).fill(255)))).toEqual(new Uint8Array(n).fill(255));
  }
});

test("a broken link gives nothing, and one made to grow too much neither", async () => {
  const { link } = await pack(toShare(routine, exercises, true), null);
  const data = dataOf(link)!;
  for (const bad of ["", "z", "zz", "123", data.slice(0, 40), `${data}!`, "9".repeat(29)]) expect(await unpack(bad, exercises)).toBeNull();
  const bomb = await pack({ ...toShare(routine, exercises, true), name: "x".repeat(5_000_000) }, null);
  expect(bomb.link.length).toBeLessThan(20_000);
  expect(await unpack(dataOf(bomb.link)!, exercises)).toBeNull();
});

test("what a stranger wrote is read value by value", () => {
  const raw = {
    name: "  A\u202eB\n\nC ",
    from: "<b>x</b>",
    message: "ciao\u0000",
    exercises: [{ id: "OWN", name_en: "  ", name_it: "Mio", tracking_type: "evil", primary_muscles: ["chest", "<img>", 3], __proto__: { x: 1 } }, { id: "n" }, 5],
    gym: { name: "Casa", loads: [[20, -1, "x", 5000, 10], 7] },
    content: {
      once: true,
      notes: { a: 1 },
      exercises: [
        { exercise_id: "own", load: 1, superset_group: 9, rest_s: 1e9, notes: "n".repeat(9000), sets: [{ set_type: "normal", reps_min: 9, reps_max: 3, load_kg: 500, extra: 1 }, { set_type: "x" }, null, { set_type: "normal", reps_min: NaN, reps_max: "8" }] },
        { exercise_id: "nobody", sets: [] },
        "x",
        { exercise_id: bench.id, sets: Array(99).fill({ set_type: "normal", reps_max: 5 }) },
      ],
    },
  };
  const s = cleanShared(raw, exercises)!;
  expect(s).toMatchObject({ name: "AB C", from: "<b>x</b>", message: "ciao", unknown: 2, gym: { name: "Casa", loads: [[10, 20], []] } });
  expect(s.content.once).toBeUndefined();
  expect(s.content.notes).toBe("");
  const [mine, press] = s.content.exercises;
  expect(mine!.sets).toEqual([
    { set_type: "normal", reps_min: 3, reps_max: 9, load_kg: null, load_mode: null },
    { set_type: "normal", reps_min: null, reps_max: null, load_kg: null, load_mode: null },
  ]);
  expect([mine!.superset_group, mine!.rest_s, mine!.notes!.length, press!.sets.length]).toEqual([null, undefined, 2000, 30]);
  expect(s.own.get("own")).toMatchObject({ name_en: "Mio", tracking_type: "weight_reps", primary_muscles: ["chest"] });
  for (const no of [null, 3, {}, { name: "x", content: {} }, { name: "", content: raw.content }, { name: "x", content: { exercises: [{ exercise_id: "nobody", sets: [] }] } }]) expect(cleanShared(no, exercises)).toBeNull();
});

test("kept, it uses the exercise of the same name or brings its own", () => {
  const shared = cleanShared({ ...toShare(routine, exercises, true), from: "Anna" }, exercises)!;
  const mine = toKeep(shared, shared.content, exercises, { once: false, received: true });
  expect(mine.exercises).toEqual([]);
  expect(mine.routine.content.exercises[1]!.exercise_id).toBe(own.id);
  expect(mine.routine.received).toMatchObject({ from: "Anna" });
  const without = new Map([...exercises].filter(([id]) => id !== own.id));
  const theirs = toKeep(shared, shared.content, without, { once: true, received: true });
  expect(theirs.exercises.map((e) => [e.name_en, e.source, e.id === own.id])).toEqual([["Belt squat", "custom", false]]);
  expect(theirs.routine.content.exercises[1]!.exercise_id).toBe(theirs.exercises[0]!.id);
  expect(theirs.routine.content.once).toBe(true);
});

const done = (load_kg: number, reps: number, more = {}) => ({ id: "s", position: 1, set_type: "normal" as const, load_kg, load_mode: "total" as const, reps, completed: true, started_at: null, ended_at: null, origin: "manual" as const, ...more });
const workout: Workout = {
  schema: "lifttracker.workout/1", id: "w", name: "Vecchia", started_at: "2026-12-20T10:00:00Z", ended_at: "2026-12-20T11:00:00Z", time_zone: "Europe/Rome", notes: "private", source: "app", app_version: "x", recordings: [], updated_at: "2026-12-20T11:00:00Z",
  exercises: [
    { id: "1", position: 1, exercise: { id: squat.id, name: "Squat", source: "builtin" }, planned_key: "a", notes: "Piano", session_notes: "stanco", sets: [done(60, 7, { planned: { set_type: "normal", reps_min: 6, reps_max: 8 }, rest_planned_s: 150 }), done(60, 5, { completed: false })] },
    { id: "2", position: 2, exercise: { id: bench.id, name: "Bench", source: "builtin" }, notes: "di quel giorno", sets: [done(50, 10)] },
    { id: "3", position: 3, exercise: { id: "gone", name: "?", source: "custom" }, notes: null, sets: [done(5, 10)] },
    { id: "4", position: 4, exercise: { id: plank.id, name: "Plank", source: "builtin" }, notes: null, sets: [done(5, 10, { completed: false })] },
  ],
};

test("a routine from a workout has its goals, its loads and none of what was said that day", () => {
  const s = fromWorkout(workout, exercises);
  expect(s.unknown).toBe(1);
  expect(s.content.exercises).toEqual([
    { key: "e1", exercise_id: squat.id, superset_group: null, rest_s: 150, notes: "Piano", sets: [{ set_type: "normal", reps_min: 6, reps_max: 8, load_kg: 60, load_mode: "total" }] },
    { key: "e2", exercise_id: bench.id, superset_group: null, notes: "", sets: [{ set_type: "normal", reps_min: 10, reps_max: 10, load_kg: 50, load_mode: "total" }] },
  ]);
});

test("the loads of the gym to train in come before one's own", () => {
  const shared = cleanShared({ ...toShare(routine, exercises, true), gym: { name: "Casa", loads: [[20, 48]] } }, exercises)!;
  const o = { exercises, workouts: [workout], loadsFor: () => [20, 40, 50], stepFor: () => 2.5, now: Date.parse("2026-12-30T00:00:00Z") };
  expect(fitted(shared, o).content.exercises[0]!.sets[1]!.load_kg).toBe(48);
  expect(fitted({ ...shared, gym: null }, o).content.exercises[0]!.sets[1]!.load_kg).toBe(50);
  expect(fitted(shared, o).missing).toEqual([own.id]);
});

test("the loads estimated for a friend count only for what they have never done, and as the gym can make them", () => {
  const content = { exercises: [squat, bench].map((e, i) => ({ key: `e${i}`, exercise_id: e.id, estimated: true, sets: [set(8, 8, { load_kg: 47 })] })) };
  const sent = JSON.parse(JSON.stringify({ ...toShare({ name: "Per te", content }, exercises, true, true), gym: { name: "Casa", loads: [[40, 45, 50], [40, 45, 50]] } }));
  const shared = cleanShared(sent, exercises)!;
  const done = { id: "w", started_at: "2026-12-28T10:00:00Z", ended_at: "2026-12-28T11:00:00Z", exercises: [{ id: "x", exercise: { id: squat.id }, sets: [{ id: "s", set_type: "normal", load_kg: 80, load_mode: "total", reps: 8, completed: true }] }] } as unknown as Workout;
  const mine = fitted(shared, { exercises, workouts: [done], loadsFor: () => [], stepFor: () => 2.5, now: Date.parse("2026-12-30T10:00:00Z") });
  expect(mine.content.exercises.map((e) => [e.sets[0]!.load_kg, e.estimated ?? false])).toEqual([[50, false], [45, true]]);
  expect(mine.missing).toEqual([]);
  // One's own estimates never leave with one's own routine.
  expect(JSON.stringify(toShare({ name: "x", content }, exercises, true))).not.toMatch(/47|estimated/);
  // Nor does anything the app does not show.
  const odd = { exercises: [{ ...content.exercises[0]!, notes: "Slow\u{e0041}\u00ad", sets: [{ ...set(8, 8), comment: "secret" }] }] };
  expect(JSON.stringify(toShare({ name: "x", content: odd }, exercises, true, true))).toMatch(/^(?!.*secret).*"notes":"Slow"/);
});
