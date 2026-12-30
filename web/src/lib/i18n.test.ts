// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { pickLocale, translate } from "./i18n";
import { en, it } from "./messages";

test("both languages have the same keys and placeholders", () => {
  expect(Object.keys(it).sort()).toEqual(Object.keys(en).sort());
  const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const key of Object.keys(en) as (keyof typeof en)[]) expect(holes(it[key]), key).toEqual(holes(en[key]));
});

test("locale choice and placeholders", () => {
  expect(pickLocale(undefined, ["it-IT", "en"])).toBe("it");
  expect(pickLocale(undefined, ["de-DE"])).toBe("en");
  expect(pickLocale(undefined, ["en-US", "it-IT"])).toBe("en");
  expect(pickLocale(undefined, ["de-DE", "it-IT", "en"])).toBe("it");
  expect(pickLocale("en", ["it-IT"])).toBe("en");
  expect(translate("it", "sync.pending", { n: 3 })).toBe("3 da inviare");
  expect(translate("en", "more.user", { name: "alice" })).toBe("Signed in as alice");
});
