// SPDX-License-Identifier: AGPL-3.0-or-later
import { en, it, type MessageKey } from "./messages";

export type Locale = "it" | "en";

export function pickLocale(preferred: string | undefined, browser: readonly string[]): Locale {
  if (preferred === "it" || preferred === "en") return preferred;
  // The first of the phone's languages that the app speaks, as Android and iOS choose for their own texts.
  return browser.map((l) => l.toLowerCase().split("-")[0]).find((l) => l === "it" || l === "en") ?? "en";
}

export function translate(locale: Locale, key: MessageKey, vars: Record<string, string | number> = {}): string {
  const text: string = (locale === "it" ? it : en)[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? ""));
}
