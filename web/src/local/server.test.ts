// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import examples from "../lib/stats-examples.json";
import type { Exercise, Workout } from "../lib/types";
import { answer } from "./server";

const workouts = examples.workouts as unknown as Workout[];
const deleted = { ...workouts[0]!, id: "deleted", deleted_at: "2026-01-01T00:00:00Z" };
const running = { ...workouts[0]!, id: "running", ended_at: null };
const data = {
  me: { id: "me", name: "Alex", token: { scope: "read_write", actor: "user" } },
  profile: { locale: "it" as const },
  workouts: new Map([...workouts, deleted, running].map((w) => [w.id, w])),
  exercises: new Map((examples.exercises as unknown as Exercise[]).map((e) => [e.id, e])),
};
const get = (path: string) => answer(data, "GET", `/api/v1${path}`, Date.parse(examples.now));
const { answers } = examples;

test("answers the pages as a server would, without deleted workouts and the one in progress", () => {
  const zone = "time_zone=Europe%2FRome";
  expect(get(`/stats/periods?group=week&${zone}`)).toEqual({ group: "week", periods: answers.weeks });
  expect(get(`/stats/periods?group=day&${zone}`)).toEqual({ group: "day", periods: answers.days });
  expect(get(`/stats/progress?weeks=12&${zone}`)).toEqual(answers.progress["12"]);
  expect(get(`/stats/activity?${zone}`)).toEqual(answers.activity);
  expect(get(`/stats/lifts?${zone}`)).toEqual(answers.lifts);
  const [id, records] = Object.entries(answers.records)[0]!;
  expect(get(`/stats/exercises/${id}`)).toMatchObject({ exercise_id: id, records });
  const [workout, one] = Object.entries(answers.workouts)[0]!;
  expect(get(`/stats/workouts/${workout}?v=1`)).toEqual(one);
  expect(get("/me")).toEqual({ ...data.me, profile: data.profile, animation_styles: ["3d"] });
});

test("says no to what needs a server", () => {
  for (const path of ["/health/summary?days=30", "/me/groups", "/coach/notes", "/stats/heart"]) expect(get(path)).toBeNull();
  expect(answer(data, "PUT", "/api/v1/me", 0)).toBeNull();
});
