// SPDX-License-Identifier: AGPL-3.0-or-later

export function clock(seconds: number): string {
  const s = Math.abs(Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, "0");
  const sign = seconds < 0 ? "-" : "";
  return h > 0 ? `${sign}${h}:${String(m).padStart(2, "0")}:${rest}` : `${sign}${m}:${rest}`;
}

export function kg(value: number | null | undefined, locale: string): string {
  if (value === null || value === undefined) return "";
  // "always": Italian would write 6025 beside 13.061. The type library does not know the word yet.
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2, useGrouping: "always" as unknown as boolean }).format(value);
}

/** Parses what a person types in a number field ("72,5" or "72.5"); empty or invalid gives null. */
export function parseNumber(text: string): number | null {
  const value = Number(text.trim().replace(",", "."));
  return text.trim() === "" || !Number.isFinite(value) || value < 0 ? null : value;
}

/** Language tag for dates: "en" alone would give the American order and a 12-hour clock. */
export function dates(locale: string): string {
  return locale === "en" ? "en-GB" : locale;
}

export function day(iso: string, locale: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(dates(locale), { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone }).format(
    new Date(iso),
  );
}

/** A day in full, with its weekday: in Italian it takes no article, which would change with the number. */
export function wholeDay(iso: string, locale: string, year = false): string {
  return new Date(iso).toLocaleDateString(dates(locale), { weekday: "long", day: "numeric", month: "long", ...(year && { year: "numeric" }) });
}

/** A past day in a sentence: "today", "yesterday", "Saturday" within the last week, "12 Dec" before. */
export function pastDay(iso: string, locale: string, now = new Date()): string {
  const at = new Date(iso);
  const midnight = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const ago = Math.round((midnight(now) - midnight(at)) / 86_400_000);
  if (ago === 0 || ago === 1) return new Intl.RelativeTimeFormat(dates(locale), { numeric: "auto" }).format(-ago, "day");
  return at.toLocaleDateString(dates(locale), ago > 0 && ago < 7 ? { weekday: "long" } : { day: "numeric", month: "short" });
}

/** A day of this week or the next, in a sentence: "yesterday", "tomorrow", "Thursday". */
export function nearDay(at: Date, locale: string, now = new Date()): string {
  const midnight = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const ahead = Math.round((midnight(at) - midnight(now)) / 86_400_000);
  if (Math.abs(ahead) < 2) return new Intl.RelativeTimeFormat(dates(locale), { numeric: "auto" }).format(ahead, "day");
  return at.toLocaleDateString(dates(locale), { weekday: "long" });
}

/** A day of the week by its number, 1 = Monday, in the short form: "Mon", "lun". */
export function weekday(n: number, locale: string, style: "short" | "long" = "short"): string {
  return new Date(2024, 0, n).toLocaleDateString(dates(locale), { weekday: style });
}

export function time(iso: string, locale: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(dates(locale), { hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(iso));
}

/** A length of time in words, for summaries: "46 min", "1 h 05". */
export function minutes(seconds: number): string {
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

/** Text for the start of a line: Italian writes days and months in lower case. */
export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "7–13 dicembre": Italian writes the days of a range as "07–13", with a zero they have nowhere else in the app. */
export function dateRange(from: Date, to: Date, locale: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(dates(locale), options).formatRange(from, to).replace(/\b0(\d)\b/g, "$1");
}

/** Milliseconds to the next whole step of `everyMs` counted from `from`, before or after it; never 0. */
export function untilStep(from: number, everyMs: number, now = Date.now()): number {
  return everyMs - ((((now - from) % everyMs) + everyMs) % everyMs);
}
