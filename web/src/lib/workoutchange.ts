// SPDX-License-Identifier: AGPL-3.0-or-later
// A change to a workout written by the assistant (docs/assistant.md, "A workout"): what it does to the workout as it is
// now, and what of it to show. Pure functions. Doing the same change twice gives the same workout.

import { keep } from "./groups";
import { nowIso } from "./ids";
import type { Exercise, LoadMode, SetType, Workout, WorkoutExercise, WorkoutSet } from "./types";
import { DEFAULT_REST_S, exerciseRef, holding, inPlaceOf, lastCompleted, newSet, nextSet, removeExercise, resumedBy, sided, sidedTime, touch } from "./workout";

export interface SetValues {
  set_type?: SetType;
  load_kg?: number | null;
  load_mode?: LoadMode;
  reps?: number;
  duration_s?: number;
  distance_m?: number;
  rir?: number;
  completed?: boolean;
}

type NewSet = SetValues & { id: string };

export interface WorkoutChange {
  /** By id of the set. */
  sets: Record<string, SetValues>;
  remove_sets: string[];
  /** `exercise` is its id in the workout. */
  add_sets: { exercise: string; sets: NewSet[] }[];
  /** `exercise_id` is that of the catalog, `in_place_of` an id in the workout. */
  add_exercises: { id: string; exercise_id: string; in_place_of: string | null; sets: NewSet[] }[];
  /** Exercises, by their id in the workout. */
  remove: string[];
  /** Sets that were done when the change was written. */
  done?: string[];
  /** What changes and why, for the notes of the workout. */
  note?: string | null;
}

function changed(s: WorkoutSet, values: SetValues, mode: LoadMode): WorkoutSet {
  const next: WorkoutSet = { ...s, ...values };
  next.load_mode = next.load_kg === null ? null : (next.load_mode ?? mode);
  // One number for a set logged per side, as on the page of the workout.
  if (values.reps !== undefined && sided(s)) next.reps_left = next.reps_right = values.reps;
  if (values.duration_s !== undefined && sidedTime(s)) {
    next.duration_left_s = values.duration_s;
    // A right side already held keeps its time.
    if (!s.right_since) next.duration_right_s = values.duration_s;
    else next.duration_s = Math.min(values.duration_s, s.duration_right_s || values.duration_s);
  }
  if (next.completed !== s.completed) {
    // Nobody knows when it was done: no time is better than a wrong one, which would start a rest and count in the times.
    next.started_at = null;
    next.ended_at = null;
  }
  return next;
}

/** Where a new set goes: warm-ups before the work, a set done before those still to do. */
function placeFor(sets: WorkoutSet[], s: WorkoutSet): number {
  const before = sets.findIndex((x) => x.set_type !== "warmup" && (s.set_type === "warmup" || (s.completed && !x.completed)));
  return before < 0 ? sets.length : before;
}

const numbered = (sets: WorkoutSet[]) => sets.map((s, i) => ({ ...s, position: i + 1 }));

/**
 * When only the set to do was done, the person has just told about it: its rest runs from their message, `saidAt`.
 * Several sets, or another one, were done nobody knows when, and have no time.
 */
function justDone(w: Workout, change: WorkoutChange, saidAt: string | null, now: number): { id: string; at: string } | null {
  const next = nextSet(w)?.set.id;
  const sets = w.exercises.flatMap((e) => e.sets);
  const ticked = sets.filter((s) => !s.completed && change.sets[s.id]?.completed);
  const added = [...change.add_sets, ...change.add_exercises].some((a) => a.sets.some((s) => s.completed));
  if (w.ended_at || !saidAt || !next || added || ticked.length !== 1 || ticked[0]!.id !== next) return null;
  const at = Math.min(Date.parse(saidAt), now);
  const last = lastCompleted(w)?.set.ended_at;
  return at > Date.parse(last ?? w.started_at) ? { id: next, at: nowIso(at) } : null;
}

/** The notes with one more line, once. */
function withNote(notes: string | null | undefined, note: string | null | undefined): string | null {
  if (!note || notes?.split("\n").includes(note)) return notes ?? null;
  return notes?.trim() ? `${notes.trimEnd()}\n${note}` : note;
}

/** The workout with the change. A set done after the change was written stays as it was logged. What is no longer there is left out; a finished workout keeps only sets that were done. */
export function applyChange(w: Workout, change: WorkoutChange, exercises: Map<string, Exercise>, restS = DEFAULT_REST_S, now = Date.now(), saidAt: string | null = null): Workout {
  const just = justDone(w, change, saidAt, now);
  const modeOf = (id: string): LoadMode => exercises.get(id)?.default_load_mode ?? "total";
  const restOf = (e: WorkoutExercise | undefined) => e?.sets.findLast((s) => s.set_type !== "warmup")?.rest_planned_s ?? restS;
  const made = (all: NewSet[], mode: LoadMode, rest: number, like?: WorkoutSet, exercise?: Exercise): WorkoutSet[] =>
    all.map((values, i) => {
      const base = newSet(i + 1, { id: values.id, rest_planned_s: rest, ...(like && sided(like) && { reps_left: 0, reps_right: 0 }), ...(exercise && holding(exercise, like, null)) }, now);
      return changed(base, values, like?.load_mode ?? mode);
    });
  const since = new Set(w.exercises.flatMap((e) => e.sets).filter((s) => s.completed && change.done !== undefined && !change.done.includes(s.id)).map((s) => s.id));
  const gone = new Set(change.remove_sets.filter((id) => !since.has(id)));
  const valuesOf = (id: string) => (since.has(id) ? undefined : change.sets[id]);
  let next: Workout = {
    ...(just ? resumedBy(w, { ended_at: just.at }, now) : w),
    notes: withNote(w.notes, change.note),
    exercises: w.exercises.map((e) => {
      const mode = modeOf(e.exercise.id);
      const sets = e.sets.filter((s) => !gone.has(s.id)).map((s) => (valuesOf(s.id) ? { ...changed(s, valuesOf(s.id)!, mode), ...(just?.id === s.id && { ended_at: just.at }) } : s));
      for (const s of made(change.add_sets.filter((a) => a.exercise === e.id).flatMap((a) => a.sets), mode, restOf(e), e.sets.findLast((x) => x.set_type !== "warmup"), exercises.get(e.exercise.id))) {
        if (!sets.some((x) => x.id === s.id)) sets.splice(placeFor(sets, s), 0, s);
      }
      return { ...e, sets: numbered(sets) };
    }),
  };
  for (const id of change.remove) {
    const kept = next.exercises.find((e) => e.id === id)?.sets.filter((s) => since.has(s.id));
    if (kept?.length) next = { ...next, exercises: next.exercises.map((e) => (e.id === id ? { ...e, sets: numbered(kept) } : e)) };
    else if (kept) next = removeExercise(next, id, now);
  }
  for (const a of change.add_exercises) {
    const exercise = exercises.get(a.exercise_id);
    if (!exercise || next.exercises.some((e) => e.id === a.id)) continue;
    const old = next.exercises.find((e) => e.id === a.in_place_of);
    const by = { id: a.id, exercise: exerciseRef(exercise), sets: made(a.sets, modeOf(exercise.id), restOf(old), undefined, exercise) };
    next = old ? inPlaceOf(next, old, by, now) : { ...next, exercises: [...next.exercises, { ...by, position: 0, planned_key: null, superset_group: null, notes: null }] };
  }
  const left = keep(next.exercises, (e) => e.sets.length > 0 || !w.exercises.find((x) => x.id === e.id)?.sets.length).map((e) => (w.ended_at ? { ...e, sets: numbered(e.sets.filter((s) => s.completed)) } : e));
  return touch(next, w.ended_at ? keep(left, (e) => e.sets.length > 0) : left, now);
}

export interface SetLine {
  /** Number of the sets among those of their kind, as the person sees them before the change; of a new set, after it. */
  numbers: number[];
  warmup: boolean;
  before: string | null;
  after: string | null;
}
export interface ExerciseLines {
  exercise: WorkoutExercise;
  /** It comes with the change, or goes away with it. */
  is: "new" | "gone" | "there";
  sets: SetLine[];
}

/**
 * What a change does, exercise by exercise, from the two workouts themselves: whatever the assistant wrote, the person sees
 * what will be saved. `text` is a set in words; sets in a row that change in the same way are one line.
 */
export function difference(before: Workout, after: Workout, text: (s: WorkoutSet, e: WorkoutExercise) => string): ExerciseLines[] {
  const lines = (old: WorkoutExercise | undefined, now: WorkoutExercise | undefined): SetLine[] => {
    const found: SetLine[] = [];
    const add = (s: WorkoutSet, all: WorkoutSet[], was: string | null, is: string | null) => {
      if (was === is) return;
      const warmup = s.set_type === "warmup";
      const number = all.filter((x) => (x.set_type === "warmup") === warmup).findIndex((x) => x.id === s.id) + 1;
      const last = found.at(-1);
      if (last && last.warmup === warmup && last.before === was && last.after === is && last.numbers.at(-1) === number - 1) last.numbers.push(number);
      else found.push({ numbers: [number], warmup, before: was, after: is });
    };
    for (const s of old?.sets ?? []) if (!now?.sets.some((x) => x.id === s.id)) add(s, old!.sets, text(s, old!), null);
    for (const s of now?.sets ?? []) {
      const was = old?.sets.find((x) => x.id === s.id);
      add(was ?? s, was ? old!.sets : now!.sets, was ? text(was, old!) : null, text(s, now!));
    }
    return found;
  };
  const gone = before.exercises.filter((e) => !after.exercises.some((x) => x.id === e.id));
  return [
    ...gone.map((e) => ({ exercise: e, is: "gone" as const, sets: lines(e, undefined) })),
    ...after.exercises.map((e) => {
      const old = before.exercises.find((x) => x.id === e.id);
      return { exercise: e, is: old ? ("there" as const) : ("new" as const), sets: lines(old, e) };
    }),
  ].filter((e) => e.is !== "there" || e.sets.length > 0);
}

/** The workout in progress as it is sent with a message: without what the assistant does not need. */
export function forAssistant(w: Workout): object {
  const { heart_rate: _, feedback: __, recordings: ___, ...rest } = w;
  return { ...rest, exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map(({ pushes: ____, ...s }) => s) })) };
}
