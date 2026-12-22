// SPDX-License-Identifier: AGPL-3.0-or-later
import { en, it, type MessageKey } from "./messages";

export type Locale = "it" | "en";

export function pickLocale(preferred: string | undefined, browser: readonly string[]): Locale {
  if (preferred === "it" || preferred === "en") return preferred;
  return browser.some((l) => l.toLowerCase().startsWith("it")) ? "it" : "en";
}

export function translate(locale: Locale, key: MessageKey, vars: Record<string, string | number> = {}): string {
  const text: string = (locale === "it" ? it : en)[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? ""));
}
