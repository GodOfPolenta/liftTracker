// SPDX-License-Identifier: AGPL-3.0-or-later
// The time a workout stood still, put on hold by the person (docs/data-model.md, `pauses`). Pure functions.

import type { Workout } from "./types";

type Held = Pick<Workout, "started_at" | "ended_at" | "pauses">;

/** When the pause that is on began; null when there is none. */
export function pausedSince(w: Held): number | null {
  const last = w.pauses?.at(-1);
  return last && last.ended_at === null ? Date.parse(last.started_at) : null;
}

/** Time in pause between two instants, in ms. A pause that is on lasts until `to`. */
export function pausedMs(w: Held, from: number, to: number): number {
  return (w.pauses ?? []).reduce((sum, p) => {
    const end = p.ended_at === null ? to : Date.parse(p.ended_at);
    return sum + Math.max(0, Math.min(end, to) - Math.max(Date.parse(p.started_at), from));
  }, 0);
}

/** Seconds from the start to the end, or to `now` while in progress, without the pauses. */
export function trainedS(w: Held, now = Date.now()): number {
  const from = Date.parse(w.started_at);
  const to = w.ended_at ? Date.parse(w.ended_at) : now;
  return Math.max(0, to - from - pausedMs(w, from, to)) / 1000;
}
