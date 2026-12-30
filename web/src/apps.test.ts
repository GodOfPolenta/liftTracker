// SPDX-License-Identifier: AGPL-3.0-or-later
// The web app, the phone apps and the watches look and speak alike (docs/checks.md): the colours are those of the table in
// docs/design.md, every text is in both languages, and the words of the interface are the same ones.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), "utf8");

/** Role in the table of the colours, then light and dark. */
const design = new Map(
  [...read("docs/design.md").matchAll(/^\| ([a-z ]+) \| `(#[0-9a-f]{6})` \| `(#[0-9a-f]{6})` \|/gm)].map((m) => [m[1]!, [m[2]!, m[3]!] as const]),
);
/** Those that every app has, with their name in the code. */
const ROLES = { panel: "panel", line: "line", text: "text", muted: "muted", accentText: "accent text", ok: "ok", warm: "warm", danger: "danger" };
const wanted = (theme: 0 | 1) => Object.fromEntries(Object.entries(ROLES).map(([name, role]) => [name, design.get(role)?.[theme]]));

/** The first or the second value that each name gets in a source file. */
function values(source: string, one: (name: string) => RegExp, theme: 0 | 1) {
  return Object.fromEntries(Object.keys(ROLES).map((name) => [name, [...source.matchAll(one(name))].map((m) => `#${m[1]!.toLowerCase()}`)[theme]]));
}

describe("colours are those of docs/design.md", () => {
  const dashed = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  test.each([0, 1] as const)("theme %i", (theme) => {
    expect(values(read("web/src/styles.css"), (name) => new RegExp(`--${dashed(name)}: #([0-9a-f]{6});`, "g"), theme), "web").toEqual(wanted(theme));
    const android = read("android/app/src/main/kotlin/io/github/lifttracker/app/ui/theme/Color.kt");
    expect(values(android, (name) => new RegExp(`\\b${name} = Color\\(0xFF([0-9A-F]{6})\\)`, "g"), theme), "Android").toEqual(wanted(theme));
    const swift = (name: string) => new RegExp(`let ${name} = pair\\(${theme === 1 ? "0x[0-9A-F]{6}, " : ""}0x([0-9A-F]{6})`, "g");
    expect(values(read("ios/Shared/Theme.swift"), swift, 0), "iPhone").toEqual(wanted(theme));
  });
  test("the watch is dark", () => {
    const wear = read("android/wear/src/main/kotlin/io/github/lifttracker/wear/WearTheme.kt");
    expect(values(wear, (name) => new RegExp(`val ${name} = Color\\(color = 0xFF([0-9A-F]{6})\\)`, "g"), 0)).toEqual(wanted(1));
  });
});

test("texts can be read: contrast of 4.5 on the page and on a panel", () => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
  };
  const poor: string[] = [];
  for (const theme of [0, 1] as const)
    for (const role of ["text", "muted", "accent text", "ok", "warm", "danger"])
      for (const ground of ["background", "panel"]) {
        const [a, b] = [light(design.get(role)![theme]), light(design.get(ground)![theme])];
        const contrast = Math.max(a, b) / Math.min(a, b);
        if (contrast < 4.5) poor.push(`${role} on ${ground}, ${theme ? "dark" : "light"}: ${contrast.toFixed(2)}`);
      }
  expect(poor).toEqual([]);
});

/** The texts of an Android, Garmin or Apple file, by name. */
function strings(path: string): Map<string, string> {
  const text = read(path);
  if (path.endsWith(".strings")) return new Map([...text.matchAll(/^"([^"]+)"\s*=\s*"((?:[^"\\]|\\.)*)";/gm)].map((m) => [m[1]!, m[2]!]));
  // Names of the app and codes are the same in every language.
  const marked = [...text.matchAll(/<(string|plurals|string-array)\s+(?:name|id)="([^"]+)"([^>]*)>([\s\S]*?)<\/\1>/g)];
  return new Map(marked.filter((m) => !m[3]!.includes('translatable="false"')).map((m) => [m[2]!, m[4]!]));
}

describe.each([
  ["Android", "android/app/src/main/res/values/strings.xml", "android/app/src/main/res/values-it/strings.xml"],
  ["Wear OS", "android/wear/src/main/res/values/strings.xml", "android/wear/src/main/res/values-it/strings.xml"],
  ["Garmin", "garmin/resources/strings/strings.xml", "garmin/resources-ita/strings/strings.xml"],
  ["iPhone", "ios/App/Resources/en.lproj/Localizable.strings", "ios/App/Resources/it.lproj/Localizable.strings"],
  ["iPhone, permissions", "ios/App/Resources/en.lproj/InfoPlist.strings", "ios/App/Resources/it.lproj/InfoPlist.strings"],
  ["Apple Watch", "ios/Watch/Resources/en.lproj/Localizable.strings", "ios/Watch/Resources/it.lproj/Localizable.strings"],
  ["Apple Watch, permissions", "ios/Watch/Resources/en.lproj/InfoPlist.strings", "ios/Watch/Resources/it.lproj/InfoPlist.strings"],
])("texts of %s", (_, english, italian) => {
  const en = strings(english);
  const it = strings(italian);
  test("are in both languages", () => {
    expect(en.size).toBeGreaterThan(0);
    expect([...it.keys()].sort()).toEqual([...en.keys()].sort());
  });
  test("keep to the words of docs/design.md", () => {
    const wrong = (of: Map<string, string>, rule: RegExp) => [...of].filter(([, text]) => rule.test(text)).map(([key, text]) => `${key}: ${text}`);
    expect(wrong(it, /\broutines?\b/i), 'in Italian it is "scheda"').toEqual([]);
    expect([...wrong(en, /!|—/), ...wrong(it, /!|—/)]).toEqual([]);
  });
});
