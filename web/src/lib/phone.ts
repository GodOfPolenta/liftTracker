// SPDX-License-Identifier: AGPL-3.0-or-later
// The page of a server inside a phone app: the phone's data go up, and one's own come away (docs/app-host.md,
// "Moving between the phone and a server"). The app asks the questions.

import { parseBackup } from "./backup";
import { host } from "./host";
import { SERVER } from "./local";
import { other } from "./other";
import { activeWorkout, getState, subscribe, takeAway, takePhone } from "./store";

type Left = "closed" | "failed";

let onLeft: ((result: Left) => void) | null = null;

/** Whether the app can take the person's data and go on without this server. */
export const canLeave = (): boolean => SERVER && !!host()?.leaveServer && !!host()?.phoneState?.();

/** Whether something on this phone has not gone to a server yet. */
export const phoneWaits = (): boolean => SERVER && !!host()?.phoneAsk && host()?.phoneState?.() === "data";

export function askPhone(byHand: boolean): void {
  host()?.phoneAsk?.(getState().me?.name ?? "", byHand ? "yes" : "");
}

async function answered(result: string): Promise<void> {
  const text = result === "yes" ? host()?.copyRead?.() : "";
  const copy = text ? parseBackup(text) : null;
  if (copy) await takePhone(copy);
}

/** Asks once the page and the server agree, as the person the app is connected as. */
export function startPhone(): void {
  if (!SERVER || other() || !host()?.phoneAsk) return;
  (globalThis as { LiftTrackerPhone?: object }).LiftTrackerPhone = {
    // A copy that could not be stored stays with the app, and its line in the settings stays too.
    answered: (result: string) => void answered(result).catch(() => undefined),
    left: (result: Left) => {
      onLeft?.(result);
      onLeft = null;
    },
  };
  const stop = subscribe(() => {
    const { sync, token, phoneMoving } = getState();
    if (sync.status !== "idle" || sync.at === null || token !== host()?.token?.()) return;
    stop();
    if (!phoneMoving && phoneWaits()) askPhone(false);
  });
}

/** Something is being recorded: neither the page nor the app may change place now. */
export const recordingNow = (): boolean => !!activeWorkout() || !!host()?.treadmillRecording?.();

/** Ends only if the person stays: otherwise the app shows another page. */
export async function leaveServer(): Promise<Left> {
  const { backup, complete } = await takeAway();
  return new Promise((resolve) => {
    onLeft = resolve;
    host()?.leaveServer?.(JSON.stringify(backup), complete ? "yes" : "");
  });
}
