// SPDX-License-Identifier: AGPL-3.0-or-later
// "Moving around" of docs/design.md with the browser's real back: the rules alone are in src/lib/tabs.test.ts.
import type { Page } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type Demo, startDemo } from "./browser.ts";

let demo: Demo;
beforeAll(async () => {
  demo = await startDemo();
});
afterAll(() => demo?.close());

const TABS = ["", "routines", "history", "progress"];
const tab = (page: Page, name: string) => page.locator("nav.tabs button").nth(TABS.indexOf(name));
const lit = (page: Page) => page.locator("nav.tabs button").evaluateAll((all, names) => names[all.findIndex((b) => b.ariaCurrent === "page")], TABS);
const address = (page: Page) => new URL(page.url()).hash.slice(1) || "/";
/** Waits for the page to be `path`, in the tab `name`. */
async function at(page: Page, path: string | RegExp, name: string) {
  await expect.poll(() => address(page)).toMatch(typeof path === "string" ? new RegExp(`^${path}$`) : path);
  await expect.poll(() => lit(page)).toBe(name);
}
const back = (page: Page) => page.evaluate(() => history.back());
/** A routine in a list. */
const routine = (page: Page) => page.locator(".row-with button.row").first();
const ROUTINE = /^\/routines\/[\w-]+$/;

test("a tab is found as it was left, at the same height", async () => {
  const { page } = await demo.open("/");
  await tab(page, "history").click();
  await at(page, "/history", "history");
  const row = page.locator("main .rows button").nth(12);
  await row.scrollIntoViewIfNeeded();
  const height = await page.evaluate(() => scrollY);
  expect(height).toBeGreaterThan(100);
  await row.click();
  await expect.poll(() => address(page)).not.toBe("/history");
  const opened = address(page);
  await tab(page, "progress").click();
  await at(page, "/progress", "progress");
  await tab(page, "history").click();
  await at(page, opened, "history");
  await back(page);
  await at(page, "/history", "history");
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(height);
});

test("back closes the pages of a tab, then goes to the first one, then leaves the app", async () => {
  const { page } = await demo.open("/");
  // Looked at before: back must not go through them.
  await tab(page, "progress").click();
  await at(page, "/progress", "progress");
  await tab(page, "history").click();
  await at(page, "/history", "history");
  await tab(page, "routines").click();
  await at(page, "/routines", "routines");
  await routine(page).click();
  await at(page, ROUTINE, "routines");
  await page.locator(".stack button.big").first().click();
  await at(page, /\/edit$/, "routines");
  await back(page);
  await at(page, ROUTINE, "routines");
  await back(page);
  await at(page, "/routines", "routines");
  await back(page);
  await at(page, "/", "");
  await page.goBack();
  expect(page.url()).toBe("about:blank");
});

test("a page opened from another tab stays there, for back and for the arrow", async () => {
  const { page } = await demo.open("/");
  for (const close of [() => back(page), () => page.locator("header button.ghost").first().click()]) {
    await routine(page).click();
    await at(page, ROUTINE, "");
    await close();
    await at(page, "/", "");
  }
});

test("a tap on the open tab goes to its first page", async () => {
  const { page } = await demo.open("/");
  await tab(page, "history").click();
  await page.locator("main .rows button").first().click();
  await at(page, /^\/(history|cardio)\/./, "history");
  await tab(page, "history").click();
  await at(page, "/history", "history");
});

test("back closes a question and not the page", async () => {
  const { page } = await demo.open("/routines");
  await routine(page).click();
  await at(page, ROUTINE, "routines");
  await page.locator("main button.danger").click();
  await page.locator("dialog").waitFor();
  await back(page);
  await page.locator("dialog").waitFor({ state: "detached" });
  await at(page, ROUTINE, "routines");
});

test("the strip of the workout leads back to it, and a box over it closes alone", async () => {
  const { page } = await demo.open("/workout");
  await page.locator("main button.more").first().click();
  await page.locator("dialog").waitFor();
  await back(page);
  await page.locator("dialog").waitFor({ state: "detached" });
  expect(address(page)).toBe("/workout");
  await back(page);
  await expect.poll(() => address(page)).toMatch(ROUTINE);
  await tab(page, "progress").click();
  await at(page, "/progress", "progress");
  await page.locator(".restbar").click();
  await expect.poll(() => address(page)).toBe("/workout");
});

test("a workout with nothing ticked can be thrown away from the button that ends it", async () => {
  const { page } = await demo.open("/workout");
  const end = page.getByRole("button", { name: "Termina", exact: true }).first();
  await end.click();
  await page.locator("dialog").waitFor();
  // Sooner it would be the second tap of a double tap.
  await page.waitForTimeout(400);
  await page.locator("dialog").getByRole("button", { name: "Scarta allenamento" }).click();
  await page.locator("dialog").waitFor({ state: "detached" });
  await expect.poll(() => address(page)).not.toBe("/workout");
  expect(await page.locator(".restbar").count()).toBe(0);
});
