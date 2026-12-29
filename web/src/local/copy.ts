// SPDX-License-Identifier: AGPL-3.0-or-later
// The second copy the phone apps keep of what is on the page (docs/local-mode.md).

import { type Backup, makeBackup, parseBackup } from "../lib/backup";
import { host } from "../lib/host";
import { nowIso } from "../lib/ids";
import { addKept, getState, subscribe } from "../lib/store";

const WAIT_MS = 3000;

let following = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** What the app kept of a page that lost its data; null when there is nothing worth taking back. */
export function keptCopy(): Backup | null {
  const text = host()?.copyRead?.();
  const copy = text ? parseBackup(text) : null;
  return copy && copy.workouts.length + copy.routines.length + copy.gyms.length > 0 ? copy : null;
}

/** Hands a change still waiting to the app without waiting any more. */
export function keepNow(): void {
  clearTimeout(timer);
  timer = undefined;
  const s = getState();
  // Only what was begun, never the nothing of a page that could not read its data.
  if (following && s.token && !s.unreadable) host()?.copyKeep?.(JSON.stringify(makeBackup(s, s.me?.name ?? "", nowIso())));
}

/** Hands everything to the app a little after each change, and at once when the page is left. */
export function startCopy(): void {
  if (!host()?.copyKeep) return;
  const parts = () => {
    const { workouts, routines, gyms, exercises, measurements, profile, reopened } = getState();
    return [workouts, routines, gyms, exercises, measurements, profile, reopened];
  };
  let seen: unknown[] | null = null;
  subscribe(() => {
    if (!getState().token) {
      clearTimeout(timer);
      timer = undefined;
      seen = null;
      return;
    }
    const now = parts();
    if (seen && now.every((x, i) => x === seen![i])) return;
    seen = now;
    clearTimeout(timer);
    timer = setTimeout(keepNow, WAIT_MS);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && timer !== undefined) keepNow();
  });
}

/** Once the page's data are read: first what only the copy has, then the copy follows the page. */
export async function followPage(): Promise<void> {
  const s = getState();
  const copy = s.token && !s.unreadable ? keptCopy() : null;
  try {
    if (copy) await addKept(copy);
    following = true;
  } catch {
    // The page cannot save: the copy may be the better one and stays as it is until the next start.
  }
}
