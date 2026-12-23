// SPDX-License-Identifier: AGPL-3.0-or-later
// The Android app around the page, when there is one (docs/app-host.md). In a browser there is none.

export interface Host {
  token?: () => string;
  restStart?: (endEpochMs: number, title: string, text: string) => void;
  restStop?: () => void;
  watchPublish?: (json: string) => void;
  treadmillOpen?: (workoutId: string, setId: string) => void;
  treadmillTake?: () => string;
  treadmillRecording?: () => string;
  treadmillDone?: (workoutId: string, setId: string) => void;
  treadmillUndone?: (workoutId: string, setId: string) => void;
  ownTabs?: () => void;
  settingsOpen?: () => void;
}

export function host(): Host | undefined {
  return (globalThis as { LiftTrackerHost?: Host }).LiftTrackerHost;
}

/** Tells the app which rest is running; `null` when none is. Errors of the bridge never reach the workout. */
export function reportRest(rest: { endMs: number; title: string; text: string } | null): void {
  const h = host();
  try {
    if (rest) h?.restStart?.(rest.endMs, rest.title, rest.text);
    else h?.restStop?.();
  } catch {
    // The page keeps its own countdown.
  }
}
