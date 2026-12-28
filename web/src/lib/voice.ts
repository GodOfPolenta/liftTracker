// SPDX-License-Identifier: AGPL-3.0-or-later
// Speech into text for a message (docs/assistant.md, "Voice"). The words go into the field: the person sends them.

import { host } from "./host";

/** Why there are no words. `closed`: nothing was said, or the person stopped. */
export type NotHeard = "closed" | "missing" | "denied";

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type Maker = new () => Recognition;
type Globals = { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker; LiftTrackerHost?: unknown; LiftTrackerVoice?: { heard: (result: string, text: string) => void } };

function maker(): Maker | undefined {
  const g = globalThis as Globals;
  // Inside an app the page of the system is used or none: the browser there gives no microphone.
  if (g.LiftTrackerHost !== undefined || !globalThis.isSecureContext) return undefined;
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

export function canListen(): boolean {
  return host()?.listen !== undefined || maker() !== undefined;
}

/**
 * Listens once. `heard` gets all the words so far, more than once while the person speaks; `ended` comes at most once.
 * Returns how to stop, or null when the system shows its own page and there is nothing to stop from here.
 */
export function listen(language: string, heard: (text: string) => void, ended: (why: NotHeard | null) => void): (() => void) | null {
  const app = host();
  if (app?.listen) {
    (globalThis as Globals).LiftTrackerVoice = {
      heard: (result, text) => {
        delete (globalThis as Globals).LiftTrackerVoice;
        if (result === "heard") heard(text);
        ended(result === "heard" ? null : result === "missing" ? "missing" : "closed");
      },
    };
    app.listen(language);
    return null;
  }
  const Made = maker();
  if (!Made) {
    ended("missing");
    return null;
  }
  const r = new Made();
  let why: NotHeard | null = "closed";
  r.lang = language;
  // Someone dictating a routine stops to think: only their tap, or the browser, ends it.
  r.continuous = true;
  r.interimResults = true;
  r.onresult = (e) => {
    why = null;
    heard(
      Array.from(e.results, (part) => part[0]?.transcript.trim() ?? "")
        .filter(Boolean)
        .join(" "),
    );
  };
  r.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") why = "denied";
    else if (e.error !== "no-speech" && e.error !== "aborted") why = "missing";
  };
  r.onend = () => ended(why);
  try {
    r.start();
  } catch {
    ended("missing");
    return null;
  }
  return () => r.stop();
}

/** The words after what was already written. */
export function joined(before: string, words: string): string {
  return before.trim() === "" ? words : `${before.trimEnd()} ${words}`;
}
