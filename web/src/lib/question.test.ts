// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { answer, ask, openQuestion, splitQuestion } from "./question";

test("a question waits for its answer and then is gone", async () => {
  const yes = ask({ text: "Delete it?", action: "Delete", danger: true });
  expect(openQuestion()?.text).toBe("Delete it?");
  answer(true);
  expect(openQuestion()).toBeNull();
  expect(await yes).toBe(true);
});

test("a second question while one is open gets a no and does not replace it", async () => {
  const first = ask({ text: "One?" });
  expect(await ask({ text: "Two?" })).toBe(false);
  expect(openQuestion()?.text).toBe("One?");
  answer(false);
  expect(await first).toBe(false);
  answer(true);
});

test("the question is told apart from what it means", () => {
  expect(splitQuestion("Delete it? It also leaves records.")).toEqual(["Delete it?", "It also leaves records."]);
  expect(splitQuestion("Finish the workout?")).toEqual(["Finish the workout?", ""]);
  expect(splitQuestion("Give the routine a name.")).toEqual(["Give the routine a name.", ""]);
});
