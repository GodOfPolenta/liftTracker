// SPDX-License-Identifier: AGPL-3.0-or-later
// The Android app around the page, when there is one (docs/app-host.md). In a browser there is none.

import { other } from "./other";

export interface Host {
  token?: () => string;
  restSince?: (startEpochMs: number) => void;
  restStart?: (endEpochMs: number, title: string, text: string) => void;
  restStop?: () => void;
  watchPublish?: (json: string) => void;
  treadmillOpen?: (workoutId: string, setId: string) => void;
  machineOpen?: (workoutId: string, setId: string, kind: string) => void;
  treadmillTake?: () => string;
  treadmillRecording?: () => string;
  treadmillDone?: (workoutId: string, setId: string) => void;
  treadmillUndone?: (workoutId: string, setId: string) => void;
  ownTabs?: () => void;
  settingsOpen?: () => void;
  units?: (system: string) => void;
}

export function host(): Host | undefined {
  const app = (globalThis as { LiftTrackerHost?: Host }).LiftTrackerHost;
  // The watch, the rest and the treadmill belong to who holds the phone, not to the person being looked at.
  return app && other() ? { ownTabs: () => app.ownTabs?.() } : app;
}

/** Tells the app which rest is running; `null` when none is. Errors of the bridge never reach the workout. */
export function reportRest(rest: { startMs: number; endMs: number; title: string; text: string } | null): void {
  const h = host();
  try {
    if (rest) {
      h?.restSince?.(rest.startMs);
      h?.restStart?.(rest.endMs, rest.title, rest.text);
    } else h?.restStop?.();
  } catch {
    // The page keeps its own countdown.
  }
}
