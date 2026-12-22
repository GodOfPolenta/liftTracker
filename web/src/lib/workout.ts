// SPDX-License-Identifier: AGPL-3.0-or-later
// The workout in progress and what is read back from finished ones. Pure functions:
// every change returns a new document, with `updated_at` set by the caller's clock.

import { nowIso, uuidv7 } from "./ids";
import type {
  Exercise,
  ExerciseRef,
  LoadMode,
  Routine,
  RoutineSet,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from "./types";

export const APP_VERSION = "web-0.1.0";
export const DEFAULT_REST_S = 120;

export function exerciseRef(e: Exercise): ExerciseRef {
  return { id: e.id, name: e.name_en, name_it: e.name_it ?? null, source: e.source, source_ref: e.source_ref ?? null };
}

function newSet(position: number, template: Partial<WorkoutSet>, now: number): WorkoutSet {
  return {
    id: uuidv7(now),
    position,
    set_type: "normal",
    load_kg: null,
    load_mode: null,
    reps: null,
    completed: false,
    started_at: null,
    ended_at: null,
    origin: "manual",
    ...template,
  };
}

function fromPlan(plan: RoutineSet, last: WorkoutSet | undefined, mode: LoadMode): Partial<WorkoutSet> {
  const load = plan.load_kg ?? last?.load_kg ?? null;
  return {
    set_type: plan.set_type,
    load_kg: load,
    load_mode: load === null ? null : (plan.load_mode ?? last?.load_mode ?? mode),
    reps: plan.reps_max ?? plan.reps_min ?? last?.reps ?? null,
    duration_s: plan.duration_s ?? null,
    distance_m: plan.distance_m ?? null,
    planned: plan,
  };
}

/** The completed sets of the most recent finished workout that contains the exercise. */
export function lastPerformance(workouts: Workout[], exerciseId: string, before?: string): WorkoutSet[] {
  const done = workouts
    .filter((w) => !w.deleted_at && w.ended_at && (!before || w.started_at < before))
    .sort((a, b) => b.started_at.localeCompare(a.started_at));
  for (const w of done) {
    const sets = w.exercises
      .filter((e) => e.exercise.id === exerciseId)
      .flatMap((e) => e.sets.filter((s) => s.completed));
    if (sets.length > 0) return sets;
  }
  return [];
}

export interface StartOptions {
  routine?: Routine;
  exercises: Map<string, Exercise>;
  history: Workout[];
  defaultRestS?: number;
  timeZone: string;
  name: string;
  now?: number;
}

export function startWorkout(o: StartOptions): Workout {
  const now = o.now ?? Date.now();
  const items: WorkoutExercise[] = [];
  for (const planned of o.routine?.content.exercises ?? []) {
    const exercise = o.exercises.get(planned.exercise_id);
    if (!exercise) continue;
    const last = lastPerformance(o.history, exercise.id);
    const work = last.filter((s) => s.set_type !== "warmup");
    let workIndex = 0;
    const sets = planned.sets.map((plan, i) => {
      const previous = plan.set_type === "warmup" ? undefined : (work[workIndex++] ?? work.at(-1));
      const rest = plan.rest_s ?? planned.rest_s ?? o.defaultRestS ?? DEFAULT_REST_S;
      return newSet(i + 1, { ...fromPlan(plan, previous, exercise.default_load_mode), rest_planned_s: rest }, now + i);
    });
    items.push({
      id: uuidv7(now + items.length),
      position: items.length + 1,
      exercise: exerciseRef(exercise),
      planned_key: planned.key,
      superset_group: planned.superset_group ?? null,
      notes: planned.notes || null,
      sets,
    });
  }
  return {
    schema: "lifttracker.workout/1",
    id: uuidv7(now),
    name: o.routine?.name ?? o.name,
    started_at: nowIso(now),
    ended_at: null,
    time_zone: o.timeZone,
    notes: null,
    source: "app",
    app_version: APP_VERSION,
    routine_id: o.routine?.id ?? null,
    routine_revision: o.routine?.revision ?? null,
    exercises: items,
    recordings: [],
    updated_at: nowIso(now),
  };
}

function touch(w: Workout, exercises: WorkoutExercise[], now: number): Workout {
  return { ...w, exercises: exercises.map((e, i) => ({ ...e, position: i + 1 })), updated_at: nowIso(now) };
}

function mapExercise(w: Workout, id: string, f: (e: WorkoutExercise) => WorkoutExercise, now: number): Workout {
  return touch(w, w.exercises.map((e) => (e.id === id ? f(e) : e)), now);
}

export function addExercise(w: Workout, e: Exercise, history: Workout[], restS: number, now = Date.now()): Workout {
  const last = lastPerformance(history, e.id).filter((s) => s.set_type !== "warmup");
  const count = Math.max(last.length, 1);
  const sets = Array.from({ length: count }, (_, i) => {
    const prev = last[i];
    return newSet(
      i + 1,
      { load_kg: prev?.load_kg ?? null, load_mode: prev?.load_mode ?? null, reps: prev?.reps ?? null, rest_planned_s: restS },
      now + i,
    );
  });
  const item: WorkoutExercise = {
    id: uuidv7(now),
    position: w.exercises.length + 1,
    exercise: exerciseRef(e),
    planned_key: null,
    superset_group: null,
    notes: null,
    sets,
  };
  return touch(w, [...w.exercises, item], now);
}

export function removeExercise(w: Workout, exerciseId: string, now = Date.now()): Workout {
  return touch(w, w.exercises.filter((e) => e.id !== exerciseId), now);
}

export function moveExercise(w: Workout, exerciseId: string, by: 1 | -1, now = Date.now()): Workout {
  const from = w.exercises.findIndex((e) => e.id === exerciseId);
  const to = from + by;
  if (from < 0 || to < 0 || to >= w.exercises.length) return w;
  const list = [...w.exercises];
  [list[from], list[to]] = [list[to]!, list[from]!];
  return touch(w, list, now);
}

export function addSet(w: Workout, exerciseId: string, now = Date.now()): Workout {
  return mapExercise(
    w,
    exerciseId,
    (e) => {
      const last = e.sets.at(-1);
      const copy: Partial<WorkoutSet> = last
        ? { set_type: last.set_type === "warmup" ? "normal" : last.set_type, load_kg: last.load_kg, load_mode: last.load_mode, reps: last.reps, rest_planned_s: last.rest_planned_s }
        : {};
      return { ...e, sets: [...e.sets, newSet(e.sets.length + 1, copy, now)] };
    },
    now,
  );
}

export function removeSet(w: Workout, exerciseId: string, setId: string, now = Date.now()): Workout {
  return mapExercise(
    w,
    exerciseId,
    (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId).map((s, i) => ({ ...s, position: i + 1 })) }),
    now,
  );
}

export function updateSet(
  w: Workout,
  exerciseId: string,
  setId: string,
  change: Partial<WorkoutSet>,
  defaultMode: LoadMode = "total",
  now = Date.now(),
): Workout {
  return mapExercise(
    w,
    exerciseId,
    (e) => ({
      ...e,
      sets: e.sets.map((s) => {
        if (s.id !== setId) return s;
        const next = { ...s, ...change };
        next.load_mode = next.load_kg === null ? null : (next.load_mode ?? defaultMode);
        return next;
      }),
    }),
    now,
  );
}

/** Marks the moment the user starts a set (optional: without it only the end is known). */
export function beginSet(w: Workout, exerciseId: string, setId: string, now = Date.now()): Workout {
  return updateSet(w, exerciseId, setId, { started_at: nowIso(now) }, "total", now);
}

/** Ticks or unticks a set. Ticking stores when it ended: rests are derived from these times. */
export function toggleSet(w: Workout, exerciseId: string, setId: string, now = Date.now()): Workout {
  const set = w.exercises.find((e) => e.id === exerciseId)?.sets.find((s) => s.id === setId);
  if (!set) return w;
  const change: Partial<WorkoutSet> = set.completed
    ? { completed: false, ended_at: null }
    : { completed: true, ended_at: nowIso(now) };
  return updateSet(w, exerciseId, setId, change, set.load_mode ?? "total", now);
}

export function finishWorkout(w: Workout, now = Date.now()): Workout {
  const exercises = w.exercises
    .map((e) => ({ ...e, sets: e.sets.filter((s) => s.completed).map((s, i) => ({ ...s, position: i + 1 })) }))
    .filter((e) => e.sets.length > 0);
  return { ...touch(w, exercises, now), ended_at: nowIso(now) };
}

export interface RestState {
  /** When the last completed set ended. */
  since: number;
  plannedS: number;
  remainingS: number;
}

/** The rest running after the most recently completed set, or null when nothing was completed yet. */
export function restState(w: Workout, now = Date.now()): RestState | null {
  let last: WorkoutSet | null = null;
  for (const e of w.exercises) {
    for (const s of e.sets) {
      if (s.completed && s.ended_at && (!last || s.ended_at > last.ended_at!)) last = s;
    }
  }
  if (!last?.ended_at) return null;
  const since = Date.parse(last.ended_at);
  const plannedS = last.rest_planned_s ?? DEFAULT_REST_S;
  return { since, plannedS, remainingS: Math.round(plannedS - (now - since) / 1000) };
}

/** Load lifted in one set, counting both hands or both sides (the bar of `per_side` is not known). */
export function setVolumeKg(s: WorkoutSet): number {
  if (!s.completed || s.load_kg === null || s.reps === null) return 0;
  return s.load_kg * (s.load_mode === "total" ? 1 : 2) * s.reps;
}

export interface Summary {
  durationS: number | null;
  sets: number;
  volumeKg: number;
  exercises: number;
}

export function summarize(w: Workout): Summary {
  const sets = w.exercises.flatMap((e) => e.sets.filter((s) => s.completed));
  const duration = w.ended_at ? Math.round((Date.parse(w.ended_at) - Date.parse(w.started_at)) / 1000) : null;
  return {
    durationS: duration,
    sets: sets.length,
    volumeKg: Math.round(sets.reduce((sum, s) => sum + setVolumeKg(s), 0)),
    exercises: w.exercises.filter((e) => e.sets.some((s) => s.completed)).length,
  };
}

export interface TimelineRow {
  exerciseId: string;
  exerciseName: string;
  setId: string;
  setPosition: number;
  endedAt: string;
  /** Seconds since the previous completed set (or the start of the workout) ended. */
  sincePreviousS: number;
  plannedRestS: number | null;
  /** True when this set starts another exercise than the previous one: the gap includes the changeover. */
  changeover: boolean;
}

/** Completed sets in the order they were done, with the time that passed before each. */
export function timeline(w: Workout): TimelineRow[] {
  const rows = w.exercises
    .flatMap((e) => e.sets.filter((s) => s.completed && s.ended_at).map((s) => ({ e, s })))
    .sort((a, b) => a.s.ended_at!.localeCompare(b.s.ended_at!));
  let previousEnd = Date.parse(w.started_at);
  let previousExercise: string | null = null;
  let previousRest: number | null = null;
  return rows.map(({ e, s }) => {
    const end = Date.parse(s.ended_at!);
    const row: TimelineRow = {
      exerciseId: e.exercise.id,
      exerciseName: e.exercise.name,
      setId: s.id,
      setPosition: s.position,
      endedAt: s.ended_at!,
      sincePreviousS: Math.max(0, Math.round((end - previousEnd) / 1000)),
      plannedRestS: previousRest,
      changeover: previousExercise !== null && previousExercise !== e.id,
    };
    previousEnd = end;
    previousExercise = e.id;
    previousRest = s.rest_planned_s ?? null;
    return row;
  });
}

/** Best estimated 1RM (Epley) over completed non-warm-up sets of 1 to 12 reps, as the backend computes it. */
export function e1rm(sets: WorkoutSet[]): number | null {
  let best: number | null = null;
  for (const s of sets) {
    if (!s.completed || s.set_type === "warmup" || s.load_kg === null || s.reps === null) continue;
    if (s.reps < 1 || s.reps > 12 || s.load_kg <= 0) continue;
    const value = s.load_kg * (1 + s.reps / 30);
    best = best === null ? value : Math.max(best, value);
  }
  return best === null ? null : Math.round(best * 10) / 10;
}
