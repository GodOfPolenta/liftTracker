// SPDX-License-Identifier: AGPL-3.0-or-later
// Connecting devices without a token (docs/api.md, "Access"; ADR 0024).

/** Where the Android app is downloaded from, for who opens the link without having it. */
export const ANDROID_APP = "https://github.com/PolentaLabs/liftTracker/releases";

/** What the QR code says: a page of this server. The code is after the #, so it is not in its logs. */
export function pairAddress(origin: string, code: string): string {
  return `${origin}/#/pair/${code}`;
}

/** The QR code of a gym: a page of this server too, where whoever has an account takes a copy. */
export function gymAddress(origin: string, code: string): string {
  return `${origin}/#/gym/${code}`;
}

/** The line to paste on the page that Garmin Connect opens (docs/garmin.md, "Connecting"). */
export function garminLine(origin: string, code: string): string {
  return `${origin} ${code}`;
}

/** Opens the Android app on the question whether to connect; without the app, the page to download it. */
export function appLink(origin: string, code: string): string {
  const query = `server=${encodeURIComponent(origin)}&code=${encodeURIComponent(code)}`;
  return `intent://pair?${query}#Intent;scheme=lifttracker;package=io.github.lifttracker.app;S.browser_fallback_url=${encodeURIComponent(ANDROID_APP)};end`;
}

/** Opens the phone app on a routine that came in a link: `data` is what the link holds (docs/shared-routine.md). */
export function routineLink(platform: Platform, data: string): string {
  if (platform !== "android") return `lifttracker://routine/${data}`;
  return `intent://routine/${data}#Intent;scheme=lifttracker;package=io.github.lifttracker.app;S.browser_fallback_url=${encodeURIComponent(ANDROID_APP)};end`;
}

export type Platform = "android" | "ios" | "other";

export function platformOf(userAgent: string, touchPoints = 0): Platform {
  if (/Android/.test(userAgent)) return "android";
  // An iPad says it is a Mac, but no Mac has a touch screen.
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return "ios";
  return "other";
}

/** Name of this device in the list of the connected ones. */
export function deviceLabel(userAgent: string, touchPoints = 0): string {
  const platform = platformOf(userAgent, touchPoints);
  const browser = /Edg/.test(userAgent) ? "Edge" : /Firefox|FxiOS/.test(userAgent) ? "Firefox" : /Chrome|CriOS/.test(userAgent) ? "Chrome" : /Safari/.test(userAgent) ? "Safari" : "";
  const system =
    platform === "android" ? "Android"
    : /iPhone/.test(userAgent) ? "iPhone"
    : platform === "ios" ? "iPad"
    : /Windows/.test(userAgent) ? "Windows"
    : /Macintosh/.test(userAgent) ? "Mac"
    : /Linux/.test(userAgent) ? "Linux"
    : "Web";
  return browser ? `${system}, ${browser}` : system;
}

/** A token, which the server gave before there were codes: used as it is. */
export function isToken(text: string): boolean {
  return text.trim().startsWith("lt_");
}

/** An address that means "this same device": a phone cannot open it. */
export function onlyHere(hostname: string): boolean {
  return hostname === "localhost" || hostname === "[::1]" || hostname.startsWith("127.");
}
