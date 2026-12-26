// SPDX-License-Identifier: AGPL-3.0-or-later
// The rules of docs/stats.md for the app without a server (docs/local-mode.md), number for number those of
// backend/src/lifttracker_backend/stats.py and activity.py: stats-examples.json checks both. Pure functions.

import { cardioPart, isCardio } from "./cardio";
import type { Exercise, Workout, WorkoutSet } from "./types";
import { setVolumeKg } from "./workout";

export type Exercises = Map<string, Exercise>;

/** Rounds as Python does: an exact half goes to the even digit. */
export function round(value: number, digits = 0): number {
  const twice = value * 2 ** (digits + 1);
  if (Number.isInteger(twice) && twice % 2 !== 0) {
    const below = Math.floor(value * 10 ** digits);
    return (below % 2 === 0 ? below : below + 1) / 10 ** digits;
  }
  return Number(value.toFixed(digits));
}

/** Adds as Python's `sum` does, without losing the small digits. */
export function sum(values: Iterable<number>): number {
  let total = 0;
  let lost = 0;
  for (const v of values) {
    const next = total + v;
    lost += Math.abs(total) >= Math.abs(v) ? total - next + v : v - next + total;
    total = next;
  }
  return total + lost;
}

/** A calendar day as days since 1970, so that weeks and windows are plain numbers. */
export type Day = number;

export const dayOf = (iso: string): Day => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86_400_000;
export const isoDay = (day: Day): string => new Date(day * 86_400_000).toISOString().slice(0, 10);
/** The Monday of its week; day 0 was a Thursday. */
export const mondayOf = (day: Day): Day => day - ((((day + 3) % 7) + 7) % 7);

const zones = new Map<string, Intl.DateTimeFormat>();

function zoneOf(name: string): Intl.DateTimeFormat {
  let format = zones.get(name);
  if (!format) {
    try {
      format = new Intl.DateTimeFormat("en-CA", { timeZone: name, year: "numeric", month: "2-digit", day: "2-digit" });
    } catch {
      format = zoneOf("UTC");
    }
    zones.set(name, format);
  }
  return format;
}

function known(name: string | null | undefined, fallback: string): string {
  if (!name) return fallback;
  return name !== "UTC" && zoneOf(name) === zoneOf("UTC") ? fallback : name;
}

/** The calendar day of an instant where the person was. */
export function localDay(at: number, zone: string | null | undefined, fallback: string): Day {
  return dayOf(zoneOf(known(zone, fallback)).format(at));
}

/** The day of a workout, or null when its start cannot be read. */
export function workoutDay(w: Workout, fallback: string): Day | null {
  const at = Date.parse(w.started_at);
  return Number.isNaN(at) ? null : localDay(at, w.time_zone, fallback);
}

/** Sets that count for records and volume: completed, not warm-ups. */
export const counted = (s: WorkoutSet): boolean => s.completed && s.set_type !== "warmup";

export function repsOf(s: WorkoutSet): number | null {
  if (s.reps != null) return s.reps;
  const sides = [s.reps_left, s.reps_right].filter((x) => x != null);
  return sides.length > 0 ? Math.min(...sides) : null;
}

export const volumeOf = (s: WorkoutSet): number => (counted(s) && s.load_kg && repsOf(s) ? setVolumeKg(s) : 0);

export function setE1rm(s: WorkoutSet): number | null {
  const reps = repsOf(s);
  if (!counted(s) || !s.load_kg || s.load_kg <= 0 || !reps || reps < 1 || reps > 12) return null;
  return reps === 1 ? s.load_kg : s.load_kg * (1 + reps / 30);
}

export const ordered = (workouts: Iterable<Workout>): Workout[] => [...workouts].sort((a, b) => (Date.parse(a.started_at) || 0) - (Date.parse(b.started_at) || 0));

export interface ExerciseSession {
  workout_id: string;
  started_at: string;
  sets: number;
  reps: number;
  max_load_kg: number | null;
  e1rm_kg: number | null;
  volume_kg: number;
  duration_s?: number | null;
  distance_m?: number | null;
}

/** One row per finished workout in which the exercise has counted sets, oldest first. */
export function exerciseSessions(workouts: Iterable<Workout>, exerciseId: string): ExerciseSession[] {
  return ordered(workouts).flatMap((w) => {
    const sets = w.exercises.filter((e) => e.exercise.id.toLowerCase() === exerciseId).flatMap((e) => e.sets.filter(counted));
    if (!w.ended_at || w.deleted_at || sets.length === 0) return [];
    const loads = sets.flatMap((s) => s.load_kg || []);
    const estimates = sets.flatMap((s) => setE1rm(s) ?? []);
    return {
      workout_id: w.id,
      started_at: w.started_at,
      sets: sets.length,
      reps: sum(sets.map((s) => repsOf(s) ?? 0)),
      max_load_kg: loads.length > 0 ? Math.max(...loads) : null,
      e1rm_kg: estimates.length > 0 ? round(Math.max(...estimates), 1) : null,
      volume_kg: round(sum(sets.map(volumeOf)), 1),
      duration_s: round(sum(sets.map((s) => s.duration_s ?? 0))) || null,
      distance_m: round(sum(sets.map((s) => s.distance_m ?? 0))) || null,
    };
  });
}

export type RecordKind = "max_load" | "e1rm" | "set_volume" | "session_volume" | "reps_at_load";

export interface RecordEvent {
  exercise_id: string;
  exercise: string | null;
  kind: RecordKind;
  value: number;
  previous: number | null;
  workout_id: string;
  at: string;
  reps?: number;
  load_kg?: number;
}

export interface RecordValue {
  value: number;
  workout_id: string;
  at: string;
  reps?: number;
}

export type Records = Partial<Record<Exclude<RecordKind, "reps_at_load">, RecordValue>> & { reps_at_load?: Record<string, RecordValue> };

/** Current records per exercise, and every time one was set or beaten (oldest first). */
export function records(workouts: Iterable<Workout>): { best: Map<string, Records>; events: RecordEvent[] } {
  const best = new Map<string, Records>();
  const events: RecordEvent[] = [];

  const beat = (exercise: { id: string; name: string | null }, kind: RecordKind, exact: number, w: Workout, reps?: number, load?: number) => {
    // Rounded before the comparison: 33.333 repeated must not beat its own 33.33.
    const value = round(exact, 2);
    const own = best.get(exercise.id)!;
    const key = load === undefined ? "" : String(Number(load.toPrecision(6)));
    const previous = kind === "reps_at_load" ? own.reps_at_load![key] : own[kind];
    if (previous && value <= previous.value) return;
    const withReps = kind !== "reps_at_load" && reps !== undefined ? { reps } : {};
    const entry: RecordValue = { value, workout_id: w.id, at: w.started_at, ...withReps };
    if (kind === "reps_at_load") own.reps_at_load![key] = entry;
    else own[kind] = entry;
    events.push({
      exercise_id: exercise.id,
      exercise: exercise.name,
      kind,
      value,
      previous: previous?.value ?? null,
      workout_id: w.id,
      at: w.started_at,
      ...(kind === "reps_at_load" ? { load_kg: Number(key) } : withReps),
    });
  };

  for (const w of ordered(workouts)) {
    const session = new Map<string, { exercise: { id: string; name: string | null }; volume: number }>();
    for (const e of w.exercises) {
      const id = (e.exercise.id ?? "").toLowerCase();
      if (!id) continue;
      const exercise = { id, name: e.exercise.name ?? null };
      if (!best.has(id)) best.set(id, { reps_at_load: {} });
      const before = session.get(id);
      if (before) before.exercise = exercise;
      for (const s of [...e.sets].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))) {
        const reps = repsOf(s);
        if (!counted(s) || !reps) continue;
        if (s.load_kg && s.load_kg > 0) {
          beat(exercise, "max_load", s.load_kg, w, reps);
          beat(exercise, "reps_at_load", reps, w, undefined, s.load_kg);
          const estimate = setE1rm(s);
          if (estimate !== null) beat(exercise, "e1rm", estimate, w, reps);
        }
        const volume = volumeOf(s);
        if (volume) {
          beat(exercise, "set_volume", volume, w, reps);
          const total = session.get(id) ?? { exercise, volume: 0 };
          total.volume += volume;
          session.set(id, total);
        }
      }
    }
    for (const { exercise, volume } of session.values()) beat(exercise, "session_volume", volume, w);
  }
  return { best, events };
}

function durationS(w: Workout): number | null {
  const seconds = w.ended_at ? (Date.parse(w.ended_at) - Date.parse(w.started_at)) / 1000 : NaN;
  return seconds >= 0 ? round(seconds) : null;
}

/** Totals of a workout; cardio is in the duration only. */
function totals(w: Workout, exercises: Exercises) {
  const lifted = w.exercises.filter((e) => !isCardio(e, exercises));
  const sets = lifted.flatMap((e) => e.sets.filter(counted));
  return {
    duration_s: durationS(w),
    sets: sets.length,
    reps: sum(sets.map((s) => repsOf(s) ?? 0)),
    volume_kg: round(sum(sets.map(volumeOf)), 1),
  };
}

/** The records a workout beat and the previous session of the same routine. */
export function workoutStats(workouts: Iterable<Workout>, id: string, exercises: Exercises) {
  const history = ordered(workouts);
  const at = history.findIndex((w) => w.id.toLowerCase() === id);
  const target = history[at];
  if (!target) return null;
  const previous = history.slice(0, at).findLast((w) => target.routine_id && w.routine_id === target.routine_id);
  return {
    records: records(history).events.filter((e) => e.workout_id === target.id && e.previous !== null),
    previous_same_routine: previous ? totals(previous, exercises) : null,
  };
}

export interface PeriodTotals {
  start: string;
  workouts: number;
  duration_s: number;
  sets: number;
  reps: number;
  volume_kg: number;
  sets_per_muscle: Record<string, number>;
  cardio_sessions: number;
  cardio_duration_s: number;
  cardio_distance_m: number;
}

/** Totals per day or calendar week (from Monday), oldest first: weights with sets per muscle, and cardio. */
export function periods(workouts: Iterable<Workout>, exercises: Exercises, group: "day" | "week", timeZone: string): PeriodTotals[] {
  const buckets = new Map<string, PeriodTotals>();
  for (const w of ordered(workouts)) {
    const day = workoutDay(w, timeZone);
    if (day === null) continue;
    const start = isoDay(group === "day" ? day : mondayOf(day));
    let bucket = buckets.get(start);
    if (!bucket) {
      bucket = { start, workouts: 0, duration_s: 0, sets: 0, reps: 0, volume_kg: 0, sets_per_muscle: {}, cardio_sessions: 0, cardio_duration_s: 0, cardio_distance_m: 0 };
      buckets.set(start, bucket);
    }
    const one = totals(w, exercises);
    const part = cardioPart(w, exercises);
    if (part) {
      bucket.cardio_sessions++;
      bucket.cardio_duration_s += part.durationS;
      bucket.cardio_distance_m += part.distanceM;
      if (part.only) continue;
    }
    bucket.workouts++;
    bucket.duration_s += Math.max(0, (one.duration_s ?? 0) - (part?.durationS ?? 0));
    bucket.sets += one.sets;
    bucket.reps += one.reps;
    bucket.volume_kg += one.volume_kg;
    const muscles = bucket.sets_per_muscle;
    for (const e of w.exercises) {
      const entry = exercises.get(e.exercise.id.toLowerCase());
      if (!entry || isCardio(e, exercises)) continue;
      const done = e.sets.filter(counted).length;
      for (const m of entry.primary_muscles) muscles[m] = (muscles[m] ?? 0) + done;
      for (const m of entry.secondary_muscles) muscles[m] = (muscles[m] ?? 0) + done / 2;
    }
  }
  return [...buckets.values()].map((b) => ({ ...b, volume_kg: round(b.volume_kg, 1) })).sort((a, b) => a.start.localeCompare(b.start));
}

const GOAL_MIN = 150;
const MIN_BOUT_S = 600;

/** Minutes of cardio per week. What a phone knows of the rest needs a server, so there are no other days. */
export function activity(workouts: Iterable<Workout>, exercises: Exercises, timeZone: string, now: number) {
  const week = mondayOf(localDay(now, null, timeZone));
  const seconds = new Map<Day, number>();
  for (const w of workouts) {
    const day = workoutDay(w, timeZone);
    const part = cardioPart(w, exercises);
    if (day !== null && part && part.durationS >= MIN_BOUT_S) seconds.set(mondayOf(day), (seconds.get(mondayOf(day)) ?? 0) + part.durationS);
  }
  const weeks = [];
  for (let start = Math.min(week, ...seconds.keys()); start <= week; start += 7) {
    const minutes = round((seconds.get(start) ?? 0) / 60);
    weeks.push({ start: isoDay(start), minutes, recorded_min: minutes, phone_min: 0, partial: start === week });
  }
  return { goal_min: GOAL_MIN, weeks, days: [] };
}
