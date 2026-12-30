// SPDX-License-Identifier: AGPL-3.0-or-later
// The Android app around the page, when there is one (docs/app-host.md). In a browser there is none.

import { other } from "./other";

export interface Host {
  token?: () => string;
  restSince?: (startEpochMs: number) => void;
  restStart?: (endEpochMs: number, title: string, text: string) => void;
  restStop?: () => void;
  /** "yes": the end of a rest beeps on vibrate or silent too. An app that has it also has a watch app that can. */
  restBeep?: (on: string) => void;
  watchPublish?: (json: string) => void;
  /** The routines ready to start on the watch. */
  watchRoutines?: (json: string) => void;
  treadmillOpen?: (workoutId: string, setId: string) => void;
  machineOpen?: (workoutId: string, setId: string, kind: string) => void;
  treadmillTake?: () => string;
  treadmillRecording?: () => string;
  treadmillDone?: (workoutId: string, setId: string) => void;
  treadmillUndone?: (workoutId: string, setId: string) => void;
  ownTabs?: () => void;
  settingsOpen?: () => void;
  /** For a server's page: whether this phone holds something not yet moved to a server. Empty when the app has no page inside. */
  phoneState?: () => string;
  /** The app asks whether to upload it; the answer comes through lib/phone.ts. */
  phoneAsk?: (name: string, again: string) => void;
  copyTaken?: () => void;
  /** The app asks, keeps the backup for the page inside it and forgets the server. */
  leaveServer?: (json: string, complete: string) => void;
  /** Only for the page inside the app: what `leaveServer` left for it. */
  handRead?: () => string;
  handDone?: () => void;
  /** Ids with a space between; without it the app's settings are one line. */
  settingsSubjects?: () => string;
  settingsShow?: (subject: string) => void;
  /** Where a server's address and code are typed. */
  serverOpen?: () => void;
  saveFile?: (name: string, json: string) => void;
  /** Opens the phone's list of apps to send a text to. */
  shareText?: (text: string) => void;
  copyKeep?: (json: string) => void;
  copyRead?: () => string;
  /** Opens the system's page that turns speech into text; the answer comes through lib/voice.ts. */
  listen?: (language: string) => void;
  units?: (system: string) => void;
  /** How many changes only this page has. */
  unsent?: (count: number) => void;
  /** "yes" when a file input with `capture` opens the camera of the phone. */
  camera?: () => string;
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

/** The subjects of the app's settings that go among those of the page. Empty in a browser and in an older app. */
export function settingsSubjects(): ReadonlySet<string> {
  try {
    const app = host();
    return new Set(app?.settingsShow ? (app.settingsSubjects?.() ?? "").split(" ").filter(Boolean) : []);
  } catch {
    return new Set();
  }
}

/** Whether the camera and the pictures of the phone are two choices here. Elsewhere one file input offers both. */
export function cameraApart(): boolean {
  try {
    return host()?.camera?.() === "yes";
  } catch {
    return false;
  }
}

/** `closed`: the person chose no file. */
export type SaveResult = "saved" | "closed" | "failed";

let answered: ((result: SaveResult) => void) | null = null;

/** The app's own page to save a file; null where there is none. */
export function saveWithHost(name: string, json: string): Promise<SaveResult> | null {
  const app = host();
  if (!app?.saveFile) return null;
  answered?.("closed");
  const done = new Promise<SaveResult>((resolve) => (answered = resolve));
  (globalThis as { LiftTrackerFiles?: { saved: (result: SaveResult) => void } }).LiftTrackerFiles = {
    saved: (result) => {
      answered?.(result);
      answered = null;
    },
  };
  app.saveFile(name, json);
  return done;
}
