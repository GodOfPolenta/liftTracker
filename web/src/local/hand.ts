// SPDX-License-Identifier: AGPL-3.0-or-later
// The page inside a phone app: it takes what a server left for it, and tidies up when a server is connected
// (docs/app-host.md, "Moving between the phone and a server").

import { type Backup, parseBackup } from "../lib/backup";
import { host } from "../lib/host";
import { pickLocale, translate } from "../lib/i18n";
import { ask } from "../lib/question";
import { activeWorkout, addKept, beginWith, getState } from "../lib/store";
import { keepNow } from "./copy";
import { askAhead, freeSpace, holdAhead } from "./media";

function read(): { replace: boolean; backup: Backup } | null {
  try {
    const hand = JSON.parse(host()?.handRead?.() || "null") as { replace?: unknown; backup?: unknown } | null;
    const backup = hand && parseBackup(JSON.stringify(hand.backup));
    return backup && { replace: hand.replace === true, backup };
  } catch {
    return null;
  }
}

/** Before the page reads its data. Returns what is left to do once it has; the animations wait for `offerAnimations`. */
export async function takeHand(): Promise<(() => Promise<void>) | null> {
  const hand = read();
  if (!hand) return null;
  holdAhead(true);
  let stored = false;
  try {
    stored = await beginWith(hand.backup, hand.replace);
    // The copy of the app is of before: it must not bring back what is gone.
    if (stored && hand.replace) host()?.copyKeep?.(JSON.stringify(hand.backup));
    if (stored) host()?.handDone?.();
  } catch {
    // It stays with the app, and the next start tries again.
  }
  return async () => {
    if (stored || !getState().token || getState().unreadable) return;
    await addKept(hand.backup);
    keepNow();
    host()?.handDone?.();
  };
}

const say = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) =>
  translate(pickLocale(getState().profile.locale, navigator.languages), key, vars);

/** After coming back from a server, which gave the animations by itself. */
export async function offerAnimations(): Promise<void> {
  await askAhead((n) => ask({ text: say("space.ask", { n }), action: say("space.askYes") }));
}

/** To the server screen, with the last change in the copy that the app may upload. */
export function openServer(): void {
  if (activeWorkout()) return void ask({ text: say("phone.busy") });
  keepNow();
  host()?.serverOpen?.();
}

/** The app is about to show a server's page, which has the animations: those here only take space. */
export function listenLeaving(): void {
  (globalThis as { LiftTrackerPhone?: object }).LiftTrackerPhone = {
    leaving: () => {
      holdAhead(true);
      void freeSpace().catch(() => undefined);
    },
  };
}
