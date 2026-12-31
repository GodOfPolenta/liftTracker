// SPDX-License-Identifier: AGPL-3.0-or-later
// A session recorded by the app's screen for the treadmill and the other cardio machines, written into the set it was opened for (docs/app-host.md).

import { host } from "./host";
import { nowIso } from "./ids";
import { getState, save } from "./store";
import type { Exercise, Workout, WorkoutExercise, WorkoutSet } from "./types";
import { type MachineKind, machineOf, namesMachine } from "./tracking";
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

/** Opens the app's screen for a set; null when this app does not record from that machine. */
export function openMachine(kind: MachineKind | null): ((workoutId: string, setId: string) => void) | null {
  const app = host();
  if (kind && app?.machineOpen) return (workoutId, setId) => app.machineOpen?.(workoutId, setId, kind);
  if (kind === "treadmill" && app?.treadmillOpen) return (workoutId, setId) => app.treadmillOpen?.(workoutId, setId);
  return null;
}

/** Tells the app that a set was ticked or unticked by hand: it ends the session recorded for that set. */
export function reportTick(workoutId: string, setId: string, done: boolean): void {
  try {
    if (done) host()?.treadmillDone?.(workoutId, setId);
    else host()?.treadmillUndone?.(workoutId, setId);
  } catch {
    // The set is ticked all the same.
  }
}

interface Recorded {
  workout: string;
  set: string;
  /** When the session began (Unix time, ms), if the app says it. */
  since?: number;
}

function askRecorded(): Recorded | null {
  try {
    const r = JSON.parse(host()?.treadmillRecording?.() || "null") as { workout?: unknown; set?: unknown; started_ms?: unknown } | null;
    if (typeof r?.workout !== "string" || typeof r.set !== "string") return null;
    return { workout: r.workout, set: r.set, since: Number.isFinite(r.started_ms) ? (r.started_ms as number) : undefined };
  } catch {
    return null;
  }
}

/** The set of this workout being recorded on a machine, and since when; null when there is none. */
export function recordedIn(workoutId: string): Recorded | null {
  const r = askRecorded();
  return r?.workout === workoutId ? r : null;
}

export const recordingSet = (workoutId: string): string | null => recordedIn(workoutId)?.set ?? null;

/** The last answer of the app, for what is drawn: asking it at every change of the page would be slow. */
let recorded: Recorded | null = null;
const listeners = new Set<() => void>();
export const recordedNow = (): Recorded | null => recorded;

export function onRecorded(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function readRecorded(): void {
  const next = askRecorded();
  if (next?.workout === recorded?.workout && next?.set === recorded?.set) return;
  recorded = next;
  for (const listener of listeners) listener();
}

/** An exercise this device does not have is known by the name in the workout. */
export const machineIn = (item: WorkoutExercise, known: Exercise | undefined): MachineKind | null => (known ? machineOf(known) : namesMachine(item.exercise.name, item.exercise.name_it));

export interface Recording {
  exercise: WorkoutExercise;
  set: WorkoutSet;
  /** Shows the app's screen where the session is running. */
  open: () => void;
}

/**
 * The set of `w` being recorded and the way back to its screen. It opens that very set: with another one the app would
 * give the session to it. Null once the set is ticked, which ends the session.
 */
export function recordingOf(w: Workout, r: Recorded | null, exercises: ReadonlyMap<string, Exercise>): Recording | null {
  if (r?.workout !== w.id) return null;
  for (const exercise of w.exercises) {
    const set = exercise.sets.find((s) => s.id === r.set);
    if (!set) continue;
    const show = openMachine(machineIn(exercise, exercises.get(exercise.exercise.id)));
    return show && !set.completed ? { exercise, set, open: () => show(w.id, set.id) } : null;
  }
  return null;
}

/** Before finishing: the set being recorded is ticked, so that finishing keeps it and the result finds it. */
export function closeRecording(w: Workout, now = Date.now()): Workout {
  const id = recordingSet(w.id);
  const exercise = id ? w.exercises.find((e) => e.sets.some((s) => s.id === id)) : undefined;
  if (!id || !exercise) return w;
  reportTick(w.id, id, true);
  if (exercise.sets.find((s) => s.id === id)!.completed) return w;
  return updateSet(w, exercise.id, id, { completed: true, ended_at: nowIso(now) }, "total", now);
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

/** Call once, after the store is loaded. `changed` hears that the set being recorded may be another. Does nothing in a browser. */
export function startTreadmill(changed: () => void): void {
  if (!host()?.treadmillTake) return;
  (globalThis as { LiftTrackerTreadmill?: object }).LiftTrackerTreadmill = {
    changed: () => {
      take();
      readRecorded();
      changed();
    },
  };
  take();
  readRecorded();
}
