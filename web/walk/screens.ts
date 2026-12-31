// SPDX-License-Identifier: AGPL-3.0-or-later
// Pictures of the pages for who reviews them (docs/checks.md): npm run screens -- /history /more/training
// Without a list, every page. On a phone in both themes and on a PC, in Italian; --en for English.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Language, pages, type Size, startDemo, type Theme } from "./browser.ts";

const words = process.argv.slice(2);
const language: Language = words.includes("--en") ? "en" : "it";
const wanted = words.filter((w) => w.startsWith("/"));
const out = fileURLToPath(new URL("screens/", import.meta.url));
mkdirSync(out, { recursive: true });

const demo = await startDemo();
const shots = (wanted.length > 0 ? wanted : pages()).flatMap((path) =>
  ([["phone", "light"], ["phone", "dark"], ["wide", "light"]] as [Size, Theme][]).map(([size, theme]) => ({ path, size, theme })),
);
const next = async () => {
  for (let shot = shots.shift(); shot; shot = shots.shift()) {
    const { path, size, theme } = shot;
    const { page } = await demo.open(path, { size, theme, language, scale: 2 });
    // As high as the page, so that the bars at the bottom do not cover its middle.
    await page.setViewportSize({ width: page.viewportSize()!.width, height: Math.max(page.viewportSize()!.height, await page.evaluate(() => document.documentElement.scrollHeight)) });
    await page.waitForTimeout(600);
    const file = `${path.replace(/[\w-]{36}/g, "one").replaceAll("/", "-").slice(1) || "home"}-${size}-${theme}.png`;
    await page.screenshot({ path: out + file, fullPage: true });
    console.log(`walk/screens/${file}`);
    await page.context().close();
  }
};
try {
  await Promise.all([next(), next(), next()]);
} finally {
  await demo.close();
}
