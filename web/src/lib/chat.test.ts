// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { blocks, words } from "./chat";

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
