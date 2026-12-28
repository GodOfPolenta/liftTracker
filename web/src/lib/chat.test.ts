// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { blocks, words, gymFor, lastChoice } from "./chat";

const plain = (text: string) => ({ text, bold: false });

test("paragraphs, lists and bold", () => {
  expect(blocks("Ciao\ncome va\n\nEcco:\n- **Squat** 3 serie\n- Panca\nFine")).toEqual([
    { list: false, words: [plain("Ciao"), plain("\ncome va")] },
    { list: false, words: [plain("Ecco:")] },
    { list: true, items: [[{ text: "Squat", bold: true }, plain(" 3 serie")], [plain("Panca")]] },
    { list: false, words: [plain("Fine")] },
  ]);
});

test("everything else stays text", () => {
  for (const text of ["[tap](https://example.org)", "![x](https://example.org/a.png)", "<img src=x onerror=alert(1)>", "# Title", "2 ** 3", "`code`"])
    expect(blocks(text)).toEqual([{ list: false, words: [plain(text)] }]);
});

test("bold without its end", () => {
  expect(words("**a** b **c")).toEqual([{ text: "a", bold: true }, plain(" b **c")]);
});

test("writes for the chosen gym, else for the person's own, else for the only one", () => {
  const gyms = [{ id: "a" }, { id: "b" }];
  expect(gymFor(gyms, "b", "a")).toBe("b");
  expect(gymFor(gyms, "gone", "a")).toBe("a");
  expect(gymFor(gyms, null, "gone")).toBeNull();
  expect(gymFor([{ id: "a" }], null, undefined)).toBe("a");
  expect(gymFor([], "a", "a")).toBeNull();
});

test("the last gym chosen holds for some hours, also after the page is loaded again", () => {
  const at = Date.parse("2026-12-28T10:00:00Z");
  const said = [
    { id: "1", role: "user" as const, text: "", at: "2026-12-28T10:00:00Z", gym_id: "a" },
    { id: "2", role: "assistant" as const, text: "", at: "2026-12-28T10:00:09Z" },
  ];
  const hour = 3_600_000;
  expect(lastChoice(said, null, at + hour)).toBe("a");
  expect(lastChoice(said, { id: "b", at: at + 1 }, at + hour)).toBe("b");
  expect(lastChoice(said, { id: "b", at: at - 1 }, at + hour)).toBe("a");
  expect(lastChoice(said, null, at + 7 * hour)).toBeNull();
  expect(lastChoice([], null, at)).toBeNull();
});
