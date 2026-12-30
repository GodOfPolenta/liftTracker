// SPDX-License-Identifier: AGPL-3.0-or-later
// Every page, on a phone and on a PC: what docs/design.md asks of all of them.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type Demo, pages, startDemo } from "./browser.ts";

let demo: Demo;
beforeAll(async () => {
  demo = await startDemo();
});
afterAll(() => demo?.close());

/** Runs in the page: what is wrong in it. */
function look(): string[] {
  const wrong: string[] = [];
  const name = (e: Element) => `<${e.tagName.toLowerCase()} class="${e.className}"> ${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 40)}`;
  const over = document.documentElement.scrollWidth - innerWidth;
  if (over > 0) wrong.push(`the page scrolls sideways by ${over}`);
  for (const e of document.querySelectorAll<HTMLElement>("button, a[href], select, input:not([type=checkbox], [type=radio], [type=file]), textarea")) {
    const box = e.getBoundingClientRect();
    if (!e.checkVisibility({ visibilityProperty: true }) || box.width === 0 || e.closest(".sr-only")) continue;
    // Words inside a sentence are as high as the sentence.
    if (box.height < 43.5 && getComputedStyle(e).display !== "inline") wrong.push(`${Math.round(box.height)} high, not 44: ${name(e)}`);
    if (e.tagName === "BUTTON" && !e.textContent?.trim() && !e.getAttribute("aria-label")) wrong.push(`no name for who does not see it: ${name(e)}`);
    if (e.tagName === "BUTTON" && e.classList.contains("danger") && getComputedStyle(e).backgroundColor === "rgba(0, 0, 0, 0)") wrong.push(`red words alone: ${name(e)}`);
  }
  return wrong;
}

describe.each([["phone", "it"], ["phone", "en"], ["wide", "it"]] as const)("%s, %s", (size, language) => {
  test.concurrent.each(pages())("%s", async (path) => {
    const { page, errors } = await demo.open(path, { size, language });
    await page.waitForTimeout(150);
    expect(await page.evaluate(look)).toEqual([]);
    expect(errors).toEqual([]);
    await page.context().close();
  });
});

test("no page of the app is left out", () => {
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  const known = new Set(pages().flatMap((path) => path.split("/")));
  // They need a server, someone else, a code just made, or the app without a server.
  for (const word of ["pair", "connect", "welcome", "received", "coach", "groups", "ownai", "answer", "paste"]) known.add(word);
  const named = [...app.matchAll(/(?:section|id|route\[2\]) === "([a-z-]+)"/g)].map((m) => m[1]!);
  expect(named.length).toBeGreaterThan(20);
  expect([...new Set(named)].filter((word) => !known.has(word)), "add it to pages() in walk/browser.ts").toEqual([]);
});
