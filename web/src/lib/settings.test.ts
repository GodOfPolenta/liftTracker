// SPDX-License-Identifier: AGPL-3.0-or-later
import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { PAGES, searchSettings, SETTINGS, type SettingId, shown, type Who } from "./settings";

const base: Who = { local: false, server: true, demo: false, styles: 0, admin: false, reads: false, app: new Set(), oldApp: false, beeps: false, serverScreen: false, garmin: true, leaves: false, waits: false };
const browser = base;
const phone: Who = { ...base, app: new Set(["watch", "machines", "health", "app"]), serverScreen: true, garmin: false };
const alone: Who = { ...phone, local: true, server: false };
const admin: Who = { ...base, admin: true, reads: true };
const first = (query: string, who: Who) => {
  const [hit] = searchSettings(query, who);
  return hit && (hit.setting ?? hit.page);
};

test("a setting is found by its name, by its first letters and by what people call it, in both languages", () => {
  expect(first("unità", browser)).toBe("units");
  expect(first("unita", browser)).toBe("units");
  expect(first("lb", browser)).toBe("units");
  expect(first("langu", browser)).toBe("words");
  expect(first("palestra", browser)).toBe("training");
  expect(first("chatgpt", browser)).toBe("assistant");
  expect(first("csv", browser)).toBe("import");
  expect(first("logout", browser)).toBe("devices");
  expect(first("garmin", phone)).toBe("watch");
  expect(first("test mode", phone)).toBe("phoneApp");
  expect(first("spazio", alone)).toBe("space");
  expect(first("delete account", browser)).toBe("leave");
  expect(first("ermin", browser)).toBeUndefined();
  expect(searchSettings("  ", browser)).toEqual([]);
  expect(searchSettings("- ?", browser)).toEqual([]);
});

test("the search finds only what this person has", () => {
  expect(first("garmin", browser)).toBe("garmin");
  expect(first("garmin", { ...browser, garmin: false })).toBeUndefined();
  expect(first("salute", alone)).toBeUndefined();
  expect(first("csv", alone)).toBeUndefined();
  expect(first("chatgpt", alone)).toBe("ownai");
  expect(searchSettings("chatgpt", browser).map((f) => f.page)).not.toContain("ownai");
  expect(searchSettings("animazioni", browser).map((f) => f.setting)).not.toContain("animations");
  expect(first("backup", { ...base, server: false, demo: true })).toBeUndefined();
  expect(first("groups", browser)).not.toBe("groups");
  expect(first("people on this server", browser)).toBeUndefined();
  expect(first("people on this server", admin)).toBe("people");
  expect(first("scollega", browser)).toBe("devices");
  expect(first("scollega", { ...phone, leaves: true })).toBe("disconnect");
  expect(first("upload", phone)).not.toBe("upload");
  expect(first("upload", { ...phone, waits: true })).toBe("upload");
  const old: Who = { ...base, oldApp: true, serverScreen: true, garmin: false };
  expect(first("garmin", old)).toBe("phone");
  expect(shown(PAGES.watch, old)).toBe(false);
  expect(shown(SETTINGS.address, old)).toBe(false);
});

const views = readdirSync("src/views").map((f) => [f, readFileSync(`src/views/${f}`, "utf8")] as const);

test("every setting the search knows has its mark in a page", () => {
  const all = views.map(([, text]) => text).join("\n");
  const missing = (Object.keys(SETTINGS) as SettingId[]).filter((id) => all.split(`at("${id}")`).length !== 2);
  expect(missing).toEqual([]);
});

test("a new choice in the settings is in the search too", () => {
  const holders = ["More.tsx", "Animations.tsx", "Backup.tsx", "ImportHistory.tsx", "MyData.tsx", "Assistant.tsx", "Devices.tsx"];
  // Headings of what is already found by its parts, and the parts of a choice that is already there.
  const known = ['{t("more.workout")}', "{t(`more.group.${group}`)}", "WithoutAsking", '{t("leave.type"', '{t("assistant.for")}', "checked={ahead}", "checked={profile.ai_can_apply", "checked={state.profile.rest_beep_"];
  const loose = views
    .filter(([file]) => holders.includes(file))
    .flatMap(([file, text]) => [...text.matchAll(/<(h2|label className="(field|check)")>[\s\S]{0,140}/g)].map((m) => `${file}: ${m[0].slice(0, 140)}`))
    .filter((found) => !known.some((k) => found.includes(k)));
  expect(loose).toEqual([]);
});

test("the beep is found only in an app that can make it", () => {
  const has = (who: Who) => searchSettings("silenzioso", who).some((f) => f.setting === "beep");
  expect(has(phone)).toBe(false);
  expect(has({ ...phone, beeps: true })).toBe(true);
});
