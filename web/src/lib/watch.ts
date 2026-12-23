// SPDX-License-Identifier: AGPL-3.0-or-later
// The workout in progress on the watch: snapshots out, events in (docs/watch-protocol.md). Pure functions.

import { type Locale, translate } from "./i18n";
import { nowIso } from "./ids";
import type { MessageKey } from "./messages";
import { loadsFor } from "./plates";
import { exerciseName } from "./search";
import type { Exercise, Gym, LoadMode, Workout, WorkoutExercise, WorkoutSet } from "./types";
import { blockOf, DEFAULT_REST_S, nextSet, restState, setsInOrder, sided, updateSet } from "./workout";

export type Acks = Record<string, number>;

export interface WatchEvent {
  seq: number;
  workout: string;
  set: string;
  type: "done" | "undo";
  load?: number | null;
  reps?: number | null;
  /** Reps the watch counted, whatever was confirmed, and the start of the first one. */
  counted?: number;
  started_ms?: number;
  at_ms: number;
}

export interface WatchEvents {
  watch: string;
  events: WatchEvent[];
}

export interface SnapshotContext {
  exercises: Map<string, Exercise>;
  gym: Gym | undefined;
  locale: Locale;
  acks: Acks;
  /** Per watch, the time (Unix, s) of the last heart rate sample stored. */
  heartAcks?: Acks;
}

function restAfter(w: Workout, exercise: WorkoutExercise, set: WorkoutSet): number {
  const block = blockOf(w, exercise.id);
  const round = exercise.sets.indexOf(set);
  const goesOn = block.slice(block.indexOf(exercise) + 1).some((e) => e.sets[round] && !e.sets[round]!.completed);
  return goesOn ? 0 : (set.rest_planned_s ?? DEFAULT_REST_S);
}

function targetOf(set: WorkoutSet): string | null {
  const range = [set.planned?.reps_min, set.planned?.reps_max].filter((v) => v !== null && v !== undefined);
  return range.length ? [...new Set(range)].join("–") : null;
}

/** What the watch shows of the workout, complete and ready to display. */
export function watchSnapshot(w: Workout | undefined, c: SnapshotContext): object {
  const base = { schema: "lifttracker.watch/1", acks: c.acks, heart_acks: c.heartAcks ?? {} };
  if (!w || w.ended_at) return { ...base, workout: null };
  const t = (key: MessageKey) => translate(c.locale, key);
  const loads: number[][] = [];
  const known = new Map<string, number>();
  const loadsIndex = (list: number[]): number | null => {
    if (list.length === 0) return null;
    const key = list.join();
    if (!known.has(key)) known.set(key, loads.push(list) - 1);
    return known.get(key)!;
  };
  const exercises = w.exercises.map((e) => {
    const exercise = c.exercises.get(e.exercise.id);
    const normal = exercise?.default_load_mode ?? "total";
    const mode = e.sets.find((s) => s.load_mode)?.load_mode ?? normal;
    return {
      name: exerciseName(e.exercise, c.locale),
      weighted: !exercise || exercise.tracking_type.startsWith("weight"),
      load_label: mode === "total" && normal === "total" ? t("set.kg") : `${t("set.kg")} ${t(`mode.${mode}`)}`,
      reps_label: e.sets.some(sided) ? `${t("set.reps")} ${t("set.eachSide")}` : t("set.reps"),
      // The gym's loads are in the exercise's usual mode: they say nothing about another one.
      loads: mode === normal ? loadsIndex(loadsFor(c.gym, exercise)) : null,
      count: !exercise || exercise.tracking_type.includes("reps"),
      each_side: e.sets.some(sided),
    };
  });
  const sets = setsInOrder(w).map(({ exercise, set }) => {
    const work = exercise.sets.filter((s) => s.set_type !== "warmup");
    return {
      id: set.id,
      ex: w.exercises.indexOf(exercise),
      label: set.set_type === "warmup" ? t("set.warmup") : `${work.indexOf(set) + 1}/${work.length}`,
      type: set.set_type,
      target: targetOf(set),
      load: set.load_kg,
      reps: set.reps,
      rest_s: restAfter(w, exercise, set),
      done: set.completed,
    };
  });
  const rest = restState(w);
  const resting = rest !== null && !rest.changeover && nextSet(w) !== null;
  return {
    ...base,
    workout: {
      id: w.id,
      name: w.name,
      rest_end_ms: resting ? rest.since + rest.plannedS * 1000 : null,
      loads,
      exercises,
      sets,
    },
  };
}

/** Reads a message of the watch; null when it is not one. */
export function parseWatchEvents(json: string): WatchEvents | null {
  try {
    const m = JSON.parse(json) as { schema?: string; watch?: unknown; events?: unknown };
    if (m.schema !== "lifttracker.watch-events/1" || typeof m.watch !== "string" || !Array.isArray(m.events)) return null;
    const number = (v: unknown) => v === null || v === undefined || (typeof v === "number" && Number.isFinite(v) && v >= 0);
    const ok = (m.events as Partial<WatchEvent>[]).every(
      (e) =>
        Number.isInteger(e.seq) &&
        typeof e.workout === "string" &&
        typeof e.set === "string" &&
        (e.type === "done" || e.type === "undo") &&
        typeof e.at_ms === "number" &&
        Number.isFinite(e.at_ms) &&
        number(e.load) &&
        number(e.reps) &&
        number(e.counted) &&
        number(e.started_ms),
    );
    return ok ? { watch: m.watch, events: m.events as WatchEvent[] } : null;
  } catch {
    return null;
  }
}

/** The load mode an exercise has when a set does not say it. */
export type UsualMode = (exerciseId: string) => LoadMode;

/** Applies one event to the workout in progress; the same object when there is nothing to change. */
export function applyWatchEvent(w: Workout, event: WatchEvent, usual: UsualMode, now = Date.now()): Workout {
  const exercise = w.exercises.find((e) => e.sets.some((s) => s.id === event.set));
  const set = exercise?.sets.find((s) => s.id === event.set);
  // A set already ticked keeps its values: the first confirmation wins.
  if (!exercise || !set || set.completed === (event.type === "done")) return w;
  const change: Partial<WorkoutSet> = event.type === "done" ? { ...values(event), ...countOf(event, set, now), completed: true, ended_at: endOf(event, now) } : { ...notCounted(set), completed: false, ended_at: null };
  return updateSet(w, exercise.id, set.id, change, usual(exercise.exercise.id), now);
}

function values(event: WatchEvent): Partial<WorkoutSet> {
  return { load_kg: event.load ?? null, reps: event.reps ?? null };
}

/** What the set keeps of a count made by the watch. */
function countOf(event: WatchEvent, set: WorkoutSet, now: number): Partial<WorkoutSet> {
  if (typeof event.counted !== "number") return {};
  const started = event.started_ms ?? null;
  return {
    reps_counted: event.counted,
    sensor_config: "wrist",
    origin: event.counted === event.reps ? "auto_detected" : "auto_corrected",
    started_at: set.started_at ?? (started !== null && started < Math.min(event.at_ms, now) ? nowIso(started) : null),
  };
}

function notCounted(set: WorkoutSet): Partial<WorkoutSet> {
  return set.origin === "manual" ? {} : { reps_counted: null, sensor_config: null, origin: "manual", started_at: null };
}

function endOf(event: WatchEvent, now: number): string {
  return nowIso(Math.min(event.at_ms, now));
}

/**
 * Puts sets confirmed on the watch back into a workout that was finished before they arrived. `before` is the
 * workout as it was when it was finished, with the sets that finishing dropped.
 */
export function restoreFinished(finished: Workout, before: Workout, events: WatchEvent[], usual: UsualMode, now = Date.now()): Workout {
  const has = (id: string) => finished.exercises.some((e) => e.sets.some((s) => s.id === id));
  const applied = events.filter((e) => !has(e.set)).reduce((w, e) => applyWatchEvent(w, e, usual, now), before);
  const added = applied.exercises.flatMap((e) => e.sets.filter((s) => s.completed && !has(s.id)).map((s) => s.id));
  if (added.length === 0) return finished;
  const exercises: WorkoutExercise[] = [];
  for (const old of applied.exercises) {
    const kept = finished.exercises.find((e) => e.id === old.id);
    const back = old.sets.filter((s) => added.includes(s.id));
    if (!kept && back.length === 0) continue;
    const order = (s: WorkoutSet) => old.sets.findIndex((o) => o.id === s.id);
    const sets = [...(kept?.sets ?? []), ...back].sort((a, b) => order(a) - order(b));
    exercises.push({ ...(kept ?? old), sets: sets.map((s, i) => ({ ...s, position: i + 1 })) });
  }
  const last = Math.max(...exercises.flatMap((e) => e.sets.map((s) => Date.parse(s.ended_at ?? finished.started_at))));
  const ended = Math.max(last, Date.parse(finished.ended_at ?? finished.started_at));
  // Exercises added after finishing are not in `before`: they stay, at the end.
  const later = finished.exercises.filter((e) => !before.exercises.some((o) => o.id === e.id));
  return {
    ...finished,
    exercises: [...exercises, ...later].map((e, i) => ({ ...e, position: i + 1 })),
    ended_at: nowIso(ended),
    updated_at: nowIso(now),
  };
}
