// SPDX-License-Identifier: AGPL-3.0-or-later
// Rules of docs/design.md that can be read in the source, for every page at once (docs/checks.md).
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { en, it } from "./lib/messages";

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const sources = (readdirSync(fileURLToPath(new URL(".", import.meta.url)), { recursive: true }) as string[])
  .map((file) => file.replaceAll("\\", "/"))
  .filter((file) => /\.tsx?$/.test(file) && !file.endsWith(".test.ts"))
  .map((file) => ({ file, text: read(file) }));
const pages = sources.filter(({ file }) => file.endsWith(".tsx"));

/** Where `rule` matches, as "file:line: text". */
function found(files: typeof sources, rule: RegExp): string[] {
  return files.flatMap(({ file, text }) =>
    [...text.matchAll(rule)].map((m) => `${file}:${text.slice(0, m.index).split("\n").length}: ${m[0].trim().replace(/\s+/g, " ")}`),
  );
}

const texts = (of: Record<string, string>, rule: RegExp) => Object.entries(of).filter(([, text]) => rule.test(text)).map(([key, text]) => `${key}: ${text}`);

test("questions are the app's own, never a box of the browser: ask() of lib/question.ts", () => {
  expect(found(sources, /(?<![\w.])(?:window\.)?(?:alert|confirm|prompt)\(/g)).toEqual([]);
});

test("a button that deletes looks like a button, never red words alone", () => {
  expect(found(pages, /className="(?=[^"]*\bdanger\b)[^"]*\b(?:link|text|small|ghost)\b[^"]*"/g)).toEqual([]);
});

test("pages are opened with navigate and openTab, so that back never changes tab", () => {
  const others = sources.filter(({ file }) => !["ui.tsx", "lib/other.ts"].includes(file));
  // A box over the page may add a step of its own, with the same address.
  expect(found(others, /location\.hash\s*=[^=]|history\.(?:replaceState|go|forward)\(|history\.pushState\((?!history\.state, ""\))|href="#[^"]*"/g)).toEqual([]);
});

test("no words outside lib/messages.ts", () => {
  // The names of the languages and of the assistants are the same in both.
  const names = />(?:Italiano|English|Claude|ChatGPT)<\/$/;
  expect(found(pages, /(?<=["}a-z/])>\s*[A-Za-zÀ-ÖØ-ú][A-Za-zÀ-ÖØ-ú' ,.:]+(?:<\/|\{)/g).filter((text) => !names.test(text))).toEqual([]);
  expect(found(pages, /\b(?:aria-label|title|placeholder|alt)="(?!ABCD-EFGH")[^"]*[A-Za-z]{2}[^"]*"/g)).toEqual([]);
});

test("colours are the variables of styles.css", () => {
  // White and black are allowed under a QR code and in the shades of the figure.
  expect(found(pages, /["'`:\s]#(?:[0-9a-f]{3}|[0-9a-f]{6})\b(?=["'`;])/gi)).toEqual([]);
  const rules = read("styles.css").replace(/:root \{[^}]*\}/g, "");
  expect([...rules.matchAll(/#[0-9a-f]{3,8}\b(?=[;\s,)])/gi)].map((m) => m[0]).filter((c) => !/^#(?:f{3}|f{6}|0{3}|0{6})$/i.test(c))).toEqual(["#15171a"]);
});

test("words: the same ones everywhere, without exclamation marks", () => {
  expect(texts(it, /(?<!\{)\broutines?\b/i), 'in Italian it is "scheda"').toEqual([]);
  expect(texts({ ...en }, /!(?!\[)/).concat(texts(it, /!(?!\[)/))).toEqual([]);
  expect(texts({ ...en }, /—/).concat(texts(it, /—/))).toEqual([]);
});
