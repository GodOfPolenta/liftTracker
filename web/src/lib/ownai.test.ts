// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import rules from "../assets/own-ai.md?raw";
import { askAgain, readAnswer, textFor } from "./ownai";
import { fitted } from "./shared";
import type { Exercise, Gym, Measurement, Routine, Workout } from "./types";
import { unitsOf } from "./units";

const catalog = JSON.parse(readFileSync("../backend/src/lifttracker_backend/catalog.json", "utf8")).exercises as Exercise[];
const own: Exercise = { id: "11111111-1111-4111-8111-111111111111", source: "custom", name_en: "Belt squat", name_it: null, equipment_kinds: ["machine"], primary_muscles: ["quadriceps"], secondary_muscles: [], tracking_type: "weight_reps", category: "strength", default_load_mode: "per_side" };
const exercises = new Map([...catalog, own].map((e) => [e.id, e]));
const ref = (name: string) => catalog.find((e) => e.source_ref === name)!;
const bench = ref("Barbell_Bench_Press_-_Medium_Grip");
const kg = unitsOf({}, "en");
const lb = unitsOf({ unit_system: "imperial" }, "en");
const read = (text: string, u = kg) => readAnswer(text, exercises, u);
const reply = (exercise: string, more = "") => `{"routines":[{"name":"A","exercises":[{"exercise":"${exercise}","rest_s":90,"sets":[{"times":3,"set_type":"normal","reps_min":6,"reps_max":8,"rir":2${more}}]}]}]}`;

const workout = {
  schema: "lifttracker.workout/1", id: "w", name: "Push", started_at: "2026-12-28T10:00:00Z", ended_at: "2026-12-28T11:00:00Z", time_zone: "UTC", notes: "slept badly", feedback: { pain: 3, pain_where: "left shoulder", energy: 2 },
  source: "manual", app_version: "", recordings: [], updated_at: "",
  exercises: [{ id: "x", position: 0, exercise: { id: bench.id, name: bench.name_en, source: "builtin" }, notes: null, sets: [1, 2].map((n) => ({ id: `s${n}`, position: n, set_type: "normal", load_kg: 80, load_mode: "total", reps: 8, completed: true, started_at: null, ended_at: null, origin: "manual" })) }],
} as Workout;
const routine: Routine = { id: "r", name: "Push", updated_at: "", content: { notes: "private words", exercises: [{ key: "a", exercise_id: bench.id, rest_s: 120, notes: "", sets: [1, 2].map(() => ({ set_type: "normal" as const, reps_min: 6, reps_max: 8, load_kg: 80 })) }] } };
const gym = { id: "g", name: "Home", shared: false, stations: [], updated_at: "", equipment: [{ id: "b", kind: "barbell", name: "Barbell", quantity: 1, attributes: { bar_kg: 20 } }] } as Gym;
const weight = { id: "m", kind: "body_mass", value: 77, measured_at: "2026-12-20T08:00:00Z" } as Measurement;
const state = { profile: { default_gym_id: "g" }, gyms: new Map([["g", gym]]), exercises, workouts: new Map([["w", workout]]), routines: new Map([["r", routine]]), measurements: new Map([["m", weight]]) };
const asked = { request: "Two days a week", personal: false, locale: "it" as const, now: Date.parse("2026-12-30T12:00:00Z") };

test("the example of the instructions is an answer the app reads", () => {
  const answer = read(rules);
  expect(answer).toMatchObject({ unknown: [], routines: [{ name: "Upper body A", unknown: 0 }] });
  const [a, b, c] = (answer as Exclude<typeof answer, "cut" | null>).routines[0]!.content.exercises;
  expect(a!.sets).toHaveLength(5);
  expect([b!.superset_group, c!.superset_group, b!.rest_s]).toEqual([1, 1, 0]);
  expect(b).toMatchObject({ estimated: true, sets: [{ load_kg: 8 }, {}, {}] });
  expect(c!.sets[0]).toMatchObject({ duration_s: 45 });
});

test("the text has the request, the gym, the history and only names the app reads", () => {
  const text = textFor(state, asked);
  for (const part of ["Two days a week", "Answer in Italian", "Barbell · 20 kg", "1 times, last 2026-12-28: 2 x (8 reps x 80 kg)", '"times":2', "Belt squat [per side]", "Plank [timed]"]) expect(text).toContain(part);
  expect(text).not.toContain("- Dumbbell Bench Press\n");
  const names = [...text.split("### Exercises you may use")[1]!.matchAll(/^- (.+)$/gm)].map((m) => m[1]!);
  expect(names.length).toBeGreaterThan(100);
  for (const name of names) expect(read(reply(name)), name).toMatchObject({ unknown: [], routines: [{}] });
  expect(text.length).toBeLessThan(30_000);
});

test("how one feels, notes and body weight go along only when asked", () => {
  const words = /slept|left shoulder|private words|77 kg|energy 2/;
  expect(textFor(state, asked).split("# What the person asks")[1]).not.toMatch(words);
  const all = textFor(state, { ...asked, personal: true });
  for (const part of ["slept badly", "pain 3 of 10 (left shoulder)", "private words", "77 kg", "energy 2 of 5"]) expect(all).toContain(part);
});

test("a whole message, curly quotes and commas too many are read", () => {
  const good = reply("Plank").replace('"reps_min":6,"reps_max":8', '"duration_s":"40"');
  for (const text of [`Ecco {la} scheda:\n\`\`\`json\n${good}\n\`\`\`\nBuon lavoro!`, good.replace(/"/g, "”"), good.replace("}]}]", "},]}]"), good.replace(/:/g, ":\u00a0")])
    expect(read(text), text).toMatchObject({ routines: [{ content: { exercises: [{ sets: [{ duration_s: 40 }, {}, {}] }] } }] });
});

test("blocks one after the other are put together, and the last of the same name counts", () => {
  const b = reply("Plank").replace('"A"', '"B"');
  const answer = read(`${reply("Pullups")}\n${b}\n${reply("Barbell Squat")}`);
  expect(answer).toMatchObject({ routines: [{ name: "A", content: { exercises: [{ exercise_id: ref("Barbell_Squat").id }] } }, { name: "B" }] });
});

test("what is cut, empty or something else is told apart", () => {
  expect(read(reply("Plank").slice(0, -20))).toBe("cut");
  for (const no of ["", "ciao", "{}", '{"a":{"b":1}}', "x { y"]) expect(read(no)).toBeNull();
});

test("a name that is not in the app is told, never guessed", () => {
  expect(read(reply("Panca magica"))).toEqual({ routines: [], unknown: ["Panca magica"] });
  expect(read(reply("barbell squat [per side]"))).toMatchObject({ unknown: [] });
  expect(askAgain({ unknown: ["Panca magica"] })).toContain("Panca magica");
});

test("own exercises stay the person's, and loads are read in their unit", () => {
  const answer = read(reply("Belt squat", ',"load":45'), lb) as Exclude<ReturnType<typeof read>, "cut" | null>;
  expect([...answer.routines[0]!.own.keys()]).toEqual([own.id]);
  expect(answer.routines[0]!.content.exercises[0]!.sets[0]!.load_kg).toBeCloseTo(20.41, 2);
});

test("the load of an exercise already done comes from the workouts, whatever the AI wrote", () => {
  const answer = read(reply(bench.name_en, ',"load":300')) as Exclude<ReturnType<typeof read>, "cut" | null>;
  const { content } = fitted(answer.routines[0]!, { exercises, workouts: [workout], loadsFor: () => [], stepFor: () => 2.5, now: asked.now });
  expect(content.exercises[0]!.estimated).toBeUndefined();
  expect(content.exercises[0]!.sets[0]!.load_kg).toBeLessThan(85);
});

test("values out of any limit are left out", () => {
  const answer = read(`{"name":"X","exercises":[{"exercise":"Plank","rest_s":-5,"notes":"a\\u202eb","sets":[{"times":9999,"set_type":"normal","duration_s":1e99},{"set_type":"evil","reps_min":3}]}]}`);
  expect(answer).toMatchObject({ routines: [{ content: { exercises: [{ notes: "ab" }] } }] });
  const [item] = (answer as Exclude<typeof answer, "cut" | null>)!.routines[0]!.content.exercises;
  expect(item!.sets).toHaveLength(30);
  expect(item!.rest_s).toBeUndefined();
  expect(item!.sets[0]!.duration_s).toBeUndefined();
});
