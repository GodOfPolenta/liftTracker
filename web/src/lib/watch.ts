// SPDX-License-Identifier: AGPL-3.0-or-later
// The workout in progress on the watch: snapshots out, events in (docs/watch-protocol.md). Pure functions.

import { groupKind, groupTags } from "./groups";
import { type Locale, translate } from "./i18n";
import { nowIso } from "./ids";
import type { MessageKey } from "./messages";
import { loadsFor } from "./plates";
import { loggedName } from "./search";
import { fieldsOf, isHeld } from "./tracking";
import { pausedMs, pausedSince } from "./pause";
import { measuresSpeed, pushesOf } from "./push";
import type { Units } from "./units";
import type { Exercise, Gym, LoadMode, Workout, WorkoutExercise, WorkoutSet } from "./types";
import { blockOf, HELD_ON, nextSet, restAfter, restState, rightHeld, setsInOrder, type Side, sided, sidedTime, sideToHold, startTimer, TIMER_LEAD_S, updateSet } from "./workout";

export type Acks = Record<string, number>;

export interface WatchEvent {
  seq: number;
  workout: string;
  /** The set of a `done`, `undo` or `start`. */
  set?: string;
  type: "done" | "undo" | "start" | "begin" | "end";
  /** Of a `begin`: the prepared workout, and the new ids of its sets in the order they are done. */
  from?: string;
  sets?: string[];
  load?: number | null;
  reps?: number | null;
  /** Per rep: start of the push (Unix, ms), duration (s), stroke (m). Checked by `pushesOf`. */
  pushes?: unknown;
  /** Seconds held, for a timed set. */
  duration_s?: number | null;
  at_ms: number;
}

export interface WatchEvents {
  watch: string;
  events: WatchEvent[];
  /** `made_ms` of the routines the watch holds. */
  routines: number | null;
}

export interface SnapshotContext {
  exercises: Map<string, Exercise>;
  gym: Gym | undefined;
  locale: Locale;
  /** Language of the exercise names. */
  naming: Locale;
  /** The loads go to the watch in the unit the person reads. */
  units: Units;
  acks: Acks;
  /** Per watch, the time (Unix, s) of the last heart rate sample stored. */
  heartAcks?: Acks;
  /** The set being recorded on a machine: the watch asks before confirming it. */
  recording?: string | null;
  /** When that session began, Unix ms; null when the app does not say. */
  recordingSince?: number | null;
  /** The watch beeps at the end of a rest. */
  beep?: boolean;
  /** The watch measures the speed of barbell pushes; absent means yes. */
  pushSpeed?: boolean;
  /** The watch may finish the workout: not one that is being corrected. */
  canEnd?: boolean;
  /** File of the icon of an exercise, without the extension; null when there is none. */
  icon?: (exercise: Exercise | WorkoutExercise["exercise"]) => string | null;
  /** The watch it was started on. */
  begunOn?: string | null;
}

function targetOf(set: WorkoutSet): string | null {
  const range = [set.planned?.reps_min, set.planned?.reps_max].filter((v) => v !== null && v !== undefined);
  return range.length ? [...new Set(range)].join("–") : null;
}

/** The goal and the running timer of a set held for a time. */
function timeOf(set: WorkoutSet): object {
  return {
    goal_s: (set.completed ? set.planned?.duration_s : set.duration_s) ?? null,
    started_ms: set.started_at && !set.completed ? Date.parse(set.started_at) : null,
  };
}

/** What is aimed at in a set of cardio, and since when it goes on: a session on a machine says it by itself. */
function cardioOf(set: WorkoutSet, recordingSince: number | null): object {
  const aim = set.completed ? set.planned : set;
  return {
    goal_s: aim?.duration_s || null,
    goal_m: aim?.distance_m || null,
    started_ms: set.completed ? null : (recordingSince ?? (set.started_at ? Date.parse(set.started_at) : null)),
  };
}

/** Its sets are shown with the heart rate and the time. With a load or reps they stay as they are, with their wheels. */
function goesOnTime(exercise: Exercise | undefined): boolean {
  const { weight, reps, duration } = fieldsOf(exercise);
  return !weight && !reps && duration === "min";
}

/** A set held on each side is two for the watch, one after the other: it needs to know nothing of sides. */
function sideEntries<T extends { id: string; label: string; done: boolean }>(entry: T, set: WorkoutSet, t: (key: MessageKey) => string): T[] {
  const turn = sideToHold(set);
  return (["right", "left"] as const).map((side) => ({
    ...entry,
    id: `${set.id}:${side}`,
    label: `${entry.label} ${t(`watch.${side}`)}`,
    done: set.completed || (side === "right" && turn === "left"),
    ...(side === "right" && { rest_s: 0 }),
    goal_s: ((set.completed || (side === "right" && turn === "left") ? set.planned?.duration_s : set[HELD_ON[side]]) || null),
    started_ms: side === turn && set.started_at ? Date.parse(set.started_at) : null,
  }));
}

/** What the watch shows of the workout, complete and ready to display. */
export function watchSnapshot(w: Workout | undefined, c: SnapshotContext): object {
  const base = { schema: "lifttracker.watch/1", acks: c.acks, heart_acks: c.heartAcks ?? {} };
  if (!w || w.ended_at) return { ...base, workout: null };
  const began = Date.parse(w.started_at);
  return {
    ...base,
    workout: {
      ...shownWorkout(w, c),
      started_ms: began + pausedMs(w, began, pausedSince(w) ?? Infinity),
      ...(c.canEnd ? { can_end: true } : {}),
      ...(c.begunOn ? { begun_on: c.begunOn } : {}),
    },
  };
}

/** A workout as the watch shows it, in progress or only prepared. */
export function shownWorkout(w: Workout, c: Omit<SnapshotContext, "acks">) {
  const u = c.units;
  const t = (key: MessageKey) => translate(c.locale, key);
  const loads: number[][] = [];
  const known = new Map<string, number>();
  const loadsIndex = (list: number[]): number | null => {
    if (list.length === 0) return null;
    list = [...new Set(list.map(u.shownLoad))];
    const key = list.join();
    if (!known.has(key)) known.set(key, loads.push(list) - 1);
    return known.get(key)!;
  };
  const tags = groupTags(w.exercises);
  const exercises = w.exercises.map((e) => {
    const exercise = c.exercises.get(e.exercise.id);
    const normal = exercise?.default_load_mode ?? "total";
    const mode = e.sets.find((s) => s.load_mode)?.load_mode ?? normal;
    const block = blockOf(w, e.id);
    const icon = c.icon?.(exercise ?? e.exercise);
    return {
      name: loggedName(e.exercise, c.exercises, c.naming),
      weighted: !exercise || exercise.tracking_type.startsWith("weight"),
      load_label: mode === "total" && normal === "total" ? u.mass : `${u.mass} ${t(`mode.${mode}`)}`,
      reps_label: e.sets.some(sided) ? `${t("set.reps")} ${t("set.eachSide")}` : t("set.reps"),
      // The gym's loads are in the exercise's usual mode: they say nothing about another one.
      loads: mode === normal ? loadsIndex(loadsFor(c.gym, exercise)) : null,
      ...(exercise && !exercise.tracking_type.includes("reps") ? { count: false } : {}),
      ...(isHeld(exercise) ? { timed: true } : {}),
      ...(goesOnTime(exercise) ? { cardio: true, distance_label: u.distance, distance_unit_m: u.storedDistance(1) } : {}),
      speed: c.pushSpeed !== false && measuresSpeed(e.exercise),
      ...(icon ? { icon } : {}),
      ...(block.length > 1 ? { group: `${t(`group.${groupKind(block.length)}`)} ${tags.get(e)!.tag}` } : {}),
    };
  });
  const sets = setsInOrder(w).flatMap(({ exercise, set }) => {
    const work = exercise.sets.filter((s) => s.set_type !== "warmup");
    const known = c.exercises.get(exercise.exercise.id);
    const timed = isHeld(known);
    const cardio = goesOnTime(known);
    const entry = {
      id: set.id,
      ex: w.exercises.indexOf(exercise),
      label: set.set_type === "warmup" ? t("watch.warmup") : `${work.indexOf(set) + 1}/${work.length}`,
      type: set.set_type,
      // A warm-up has its reps in the picker: on a small screen the line is for its rest.
      target: set.set_type === "warmup" ? null : targetOf(set),
      load: set.load_kg === null ? null : u.shownLoad(set.load_kg),
      reps: set.reps,
      reps_follow: set.set_type !== "warmup",
      rest_s: restAfter(w, exercise, set),
      done: set.completed,
      ...(set.id === c.recording && !set.completed ? { recording: true } : {}),
      ...(timed ? timeOf(set) : {}),
      ...(cardio ? cardioOf(set, set.id === c.recording ? (c.recordingSince ?? null) : null) : {}),
    };
    return timed && sidedTime(set) ? sideEntries(entry, set, t) : [entry];
  });
  const rest = restState(w);
  const resting = rest !== null && !rest.changeover && nextSet(w) !== null;
  return {
    id: w.id,
    name: w.name,
    rest_end_ms: resting ? rest.since + rest.plannedS * 1000 : null,
    ...(c.beep ? { rest_beep: true } : {}),
    loads,
    exercises,
    sets,
  };
}

/** Reads a message of the watch; null when it is not one. */
export function parseWatchEvents(json: string): WatchEvents | null {
  try {
    const m = JSON.parse(json) as { schema?: string; watch?: unknown; events?: unknown; routines?: unknown };
    if (m.schema !== "lifttracker.watch-events/1" || typeof m.watch !== "string" || !Array.isArray(m.events)) return null;
    const number = (v: unknown) => v === null || v === undefined || (typeof v === "number" && Number.isFinite(v) && v >= 0);
    const ok = (m.events as Partial<WatchEvent>[]).every(
      (e) =>
        Number.isInteger(e.seq) &&
        typeof e.workout === "string" &&
        (e.type === "end" ||
          (e.type === "begin"
            ? typeof e.from === "string" && Array.isArray(e.sets) && e.sets.every((id) => typeof id === "string")
            : typeof e.set === "string" && (e.type === "done" || e.type === "undo" || e.type === "start"))) &&
        typeof e.at_ms === "number" &&
        Number.isFinite(e.at_ms) &&
        number(e.load) &&
        number(e.duration_s) &&
        number(e.reps),
    );
    return ok ? { watch: m.watch, events: m.events as WatchEvent[], routines: typeof m.routines === "number" ? m.routines : null } : null;
  } catch {
    return null;
  }
}

/** The load mode an exercise has when a set does not say it. */
export type UsualMode = (exerciseId: string) => LoadMode;

/** What a load confirmed on the watch, in the unit it was shown in, is in kg. */
export type StoredLoad = (value: number, set: WorkoutSet, exerciseId: string) => number;

/** The number the watch was shown gives back the load exactly as it is stored; another one is read as if typed. */
export function storedLoads(u: Units, loadsOf: (exerciseId: string) => readonly number[]): StoredLoad {
  return (value, set, exerciseId) => (set.load_kg !== null && u.shownLoad(set.load_kg) === value ? set.load_kg : u.storedLoad(value, loadsOf(exerciseId)));
}

/** The set an event is about, and its side when the watch was shown two of them. */
function targetOfEvent(event: WatchEvent): { id: string; side: Side | null } {
  const [id = "", side] = (event.set ?? "").split(":");
  return { id, side: side === "right" || side === "left" ? side : null };
}

/** An event about one side of a set. The left side ends the set, the right one only its own time. */
function applyToSide(w: Workout, exerciseId: string, set: WorkoutSet, side: Side, event: WatchEvent, load: Partial<WorkoutSet>, usual: LoadMode, now: number): Workout {
  const turn = sideToHold(set);
  if (event.type === "start") return side === turn ? startTimer(w, exerciseId, set.id, Math.min(event.at_ms, now + TIMER_LEAD_S * 1000), now) : w;
  if (event.type === "done") {
    const { duration_s = null, started_at = endOf(event, now) } = held(event, now);
    if (side === "right") return turn === "right" ? rightHeld(w, exerciseId, set, duration_s, started_at!, load, now) : w;
    const change = { ...load, ...(duration_s && { duration_left_s: duration_s, started_at }), completed: true, ended_at: endOf(event, now) };
    return updateSet(w, exerciseId, set.id, change, usual, now);
  }
  const was = set.completed || (side === "right" && turn === "left");
  if (!was && !(side === turn && set.started_at)) return w;
  const goal = set.planned?.duration_s;
  const measured = side === "right" ? set.right_since : set.started_at;
  const change: Partial<WorkoutSet> = {
    completed: false,
    started_at: null,
    ended_at: null,
    ...(side === "right" && { right_since: undefined }),
    ...(was && measured && goal ? { [HELD_ON[side]]: goal } : {}),
  };
  return updateSet(w, exerciseId, set.id, change, usual, now);
}

/** Applies one event to the workout in progress; the same object when there is nothing to change. */
export function applyWatchEvent(w: Workout, event: WatchEvent, usual: UsualMode, now = Date.now(), stored: StoredLoad = (value) => value): Workout {
  const { id, side } = targetOfEvent(event);
  const exercise = w.exercises.find((e) => e.sets.some((s) => s.id === id));
  const set = exercise?.sets.find((s) => s.id === id);
  // A set already ticked keeps its values: the first confirmation wins.
  if (!exercise || !set || (set.completed && event.type !== "undo")) return w;
  if (event.type === "begin" || event.type === "end") return w;
  if (side && sidedTime(set)) {
    const { load_kg } = values(event, set, exercise.exercise.id, stored);
    return applyToSide(w, exercise.id, set, side, event, { load_kg }, usual(exercise.exercise.id), now);
  }
  if (event.type === "start") return startTimer(w, exercise.id, set.id, Math.min(event.at_ms, now + TIMER_LEAD_S * 1000), now);
  if (event.type === "undo" && !set.completed && !set.started_at) return w;
  const change: Partial<WorkoutSet> =
    event.type === "done"
      ? { ...values(event, set, exercise.exercise.id, stored), ...held(event, now), ...pushesOf(event), completed: true, ended_at: endOf(event, now) }
      : { pushes: undefined, completed: false, started_at: null, ended_at: null, ...(set.completed && set.started_at && set.planned?.duration_s ? { duration_s: set.planned.duration_s } : {}) };
  return updateSet(w, exercise.id, set.id, change, usual(exercise.exercise.id), now);
}

function values(event: WatchEvent, set: WorkoutSet, exerciseId: string, stored: StoredLoad): Partial<WorkoutSet> {
  return { load_kg: event.load == null ? null : stored(event.load, set, exerciseId), reps: event.reps ?? null };
}

/** The time held, when the watch measured it. */
function held(event: WatchEvent, now: number): Partial<WorkoutSet> {
  if (!event.duration_s) return {};
  return { duration_s: Math.round(event.duration_s), started_at: nowIso(Math.min(event.at_ms, now) - Math.round(event.duration_s) * 1000) };
}

function endOf(event: WatchEvent, now: number): string {
  return nowIso(Math.min(event.at_ms, now));
}

/**
 * Puts sets confirmed on the watch back into a workout that was finished before they arrived. `before` is the
 * workout as it was when it was finished, with the sets that finishing dropped.
 */
export function restoreFinished(finished: Workout, before: Workout, events: WatchEvent[], usual: UsualMode, now = Date.now(), stored?: StoredLoad): Workout {
  const has = (id: string | undefined) => finished.exercises.some((e) => e.sets.some((s) => s.id === id));
  const applied = events.filter((e) => !has(targetOfEvent(e).id)).reduce((w, e) => applyWatchEvent(w, e, usual, now, stored), before);
  const added = applied.exercises.flatMap((e) => e.sets.filter((s) => s.completed && !has(s.id)).map((s) => s.id));
  if (added.length === 0) return finished;
  const exercises: WorkoutExercise[] = [];
  for (const old of applied.exercises) {
    const kept = finished.exercises.find((e) => e.id === old.id);
    const back = old.sets.filter((s) => added.includes(s.id)).map(({ right_since: _, ...s }) => s);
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
    // A pause that these sets ended lies now inside the workout.
    ...(applied.pauses && { pauses: applied.pauses.filter((p) => p.ended_at !== null) }),
    updated_at: nowIso(now),
  };
}
