// SPDX-License-Identifier: AGPL-3.0-or-later
// A session recorded by the app's treadmill screen, written into the set it was opened for (docs/app-host.md).

import { host } from "./host";
import { nowIso } from "./ids";
import { getState, save } from "./store";
import type { Workout } from "./types";
import { updateSet } from "./workout";

export interface TreadmillResult {
  workout: string;
  set: string;
  session: string;
  duration_s: number;
  distance_m: number | null;
  ended_at: string;
}

export function parseTreadmill(json: string): TreadmillResult | null {
  try {
    const r = JSON.parse(json) as Partial<TreadmillResult>;
    const strings = [r.workout, r.set, r.session, r.ended_at].every((v) => typeof v === "string");
    const distance = r.distance_m == null || (Number.isFinite(r.distance_m) && r.distance_m >= 0);
    if (!strings || !Number.isFinite(r.duration_s) || r.duration_s! < 0 || !distance || Number.isNaN(Date.parse(r.ended_at!))) return null;
    return { ...(r as TreadmillResult), distance_m: r.distance_m ?? null };
  } catch {
    return null;
  }
}

/** The set filled in and ticked; the same object when the workout no longer has it. */
export function applyTreadmill(w: Workout, r: TreadmillResult, now = Date.now()): Workout {
  const exercise = w.exercises.find((e) => e.sets.some((s) => s.id === r.set));
  if (!exercise) return w;
  const end = Math.min(Date.parse(r.ended_at), now);
  const change = {
    duration_s: Math.round(r.duration_s),
    distance_m: r.distance_m === null ? null : Math.round(r.distance_m),
    cardio_session_id: r.session,
    completed: true,
    // A belt stopped for a moment is part of the session, so this is when it began.
    started_at: nowIso(end - Math.round(r.duration_s) * 1000),
    ended_at: nowIso(end),
  };
  return updateSet(w, exercise.id, r.set, change, "total", now);
}

function take(): void {
  let json = "";
  try {
    json = host()?.treadmillTake?.() ?? "";
  } catch {
    // The session itself is safe in the app.
  }
  const result = json ? parseTreadmill(json) : null;
  if (!result) return;
  const state = getState();
  const workout = state.workouts.get(result.workout);
  if (!workout || workout.deleted_at) return;
  const next = applyTreadmill(workout, result);
  if (next !== workout) save("workout", next, { local: workout.id === state.activeWorkoutId });
}

/** Call once, after the store is loaded. Does nothing in a browser. */
export function startTreadmill(): void {
  if (!host()?.treadmillTake) return;
  (globalThis as { LiftTrackerTreadmill?: object }).LiftTrackerTreadmill = { changed: take };
  take();
}
