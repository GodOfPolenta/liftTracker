// SPDX-License-Identifier: AGPL-3.0-or-later
// The workout in progress and what is read back from finished ones. Pure functions:
// every change returns a new document, with `updated_at` set by the caller's clock.

import { fromBlocks, blocksOf, gather, keep, move, settleRests, unlink } from "./groups";
import { fieldsOf, isHeld } from "./tracking";
import { nowIso, uuidv7 } from "./ids";
import { pausedMs, pausedSince, trainedS } from "./pause";
import { stepLoad } from "./plates";
import type {
  Exercise,
  ExerciseRef,
  LoadMode,
  Routine,
  RoutineExercise,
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

export function newSet(position: number, template: Partial<WorkoutSet>, now: number): WorkoutSet {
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

/** The plan leaves the reps open between two numbers. */
export function hasRange(plan: { reps_min?: number | null; reps_max?: number | null } | null | undefined): boolean {
  return plan?.reps_min != null && plan.reps_max != null && plan.reps_min < plan.reps_max;
}

/**
 * The reps a planned set starts from. In a range they are those of the first working set done last time
 * with the same load, kept inside the range; without one, the top of the range.
 */
function plannedReps(plan: RoutineSet, load: number | null, work: WorkoutSet[]): number | null {
  if (hasRange(plan)) {
    const before = work.find((s) => s.load_kg === load && s.reps !== null)?.reps;
    if (before != null) return Math.min(Math.max(before, plan.reps_min!), plan.reps_max!);
  }
  return plan.reps_max ?? plan.reps_min ?? null;
}

function fromPlan(plan: RoutineSet, last: WorkoutSet | undefined, exercise: Exercise, work: WorkoutSet[]): Partial<WorkoutSet> {
  const load = plan.load_kg ?? last?.load_kg ?? null;
  // Reps planned for an exercise done by time cannot be typed on its sets: they are left out.
  const reps = fieldsOf(exercise).reps ? (plannedReps(plan, load, plan.set_type === "warmup" ? [] : work) ?? last?.reps ?? null) : null;
  return {
    set_type: plan.set_type,
    load_kg: load,
    load_mode: load === null ? null : (plan.load_mode ?? last?.load_mode ?? exercise.default_load_mode),
    reps,
    ...sides(last, reps),
    ...holding(exercise, last, plan.duration_s ?? null),
    distance_m: plan.distance_m ?? null,
    planned: plan,
  };
}

/** A set whose reps are counted for each side (one arm or one leg at a time). */
export function sided(s: WorkoutSet | undefined): boolean {
  return s?.reps_left != null || s?.reps_right != null;
}

/** The per-side fields of a new set that follows `like`: the same reps on both sides. */
function sides(like: WorkoutSet | undefined, reps: number | null): Partial<WorkoutSet> {
  return sided(like) ? { reps_left: reps, reps_right: reps } : {};
}

/** Reps that the app puts in a set still to do, in place of those it had. */
export const filledIn = (reps: number | null): Partial<WorkoutSet> => ({ reps, reps_prefilled: undefined });

export type Side = "right" | "left";

/** The field with the time held on a side. */
export const HELD_ON = { right: "duration_right_s", left: "duration_left_s" } as const;

/** A set held on one side and then on the other, each with its own time. */
export function sidedTime(s: WorkoutSet | undefined): boolean {
  return s?.duration_left_s != null || s?.duration_right_s != null;
}

/** The time fields of a set held on each side: one without a time has 0, and does not count as the lower. */
function bothSides(right: number | null | undefined, left: number | null | undefined): Partial<WorkoutSet> {
  const held = [right, left].filter((s) => !!s) as number[];
  return { duration_right_s: right || 0, duration_left_s: left || 0, duration_s: held.length > 0 ? Math.min(...held) : null };
}

/** One time for the whole set: null, unlike a missing field, says that it was chosen. */
const ONE_TIME = { duration_left_s: null, duration_right_s: null };

/** The time of a new set: for each side or one, as chosen the last time, else as the exercise is. */
export function holding(e: Exercise, last: WorkoutSet | undefined, seconds: number | null): Partial<WorkoutSet> {
  if (!isHeld(e)) return { duration_s: seconds };
  if (last?.duration_left_s === null && !sidedTime(last)) return { duration_s: seconds, ...ONE_TIME };
  return e.unilateral || sidedTime(last) ? bothSides(seconds, seconds) : { duration_s: seconds };
}

/** The side to hold now, the right one first; null for a set without sides or already done. */
export function sideToHold(s: WorkoutSet): Side | null {
  if (!sidedTime(s) || s.completed) return null;
  return s.right_since ? "left" : "right";
}

/** The seconds to hold now, on the side it is the turn of. */
export function holdGoal(s: WorkoutSet): number | null {
  const side = sideToHold(s);
  return (side ? s[HELD_ON[side]] : s.duration_s) || null;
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
  /** Loads the gym can make for an exercise, to aim planned warm-ups that carry no load. */
  loadsFor?: (e: Exercise) => number[];
  /** Step of the warm-up loads where the gym does not say which ones it can make, in kg. */
  stepKg?: number;
  timeZone: string;
  name: string;
  now?: number;
}

/**
 * Position of the warm-up set that the working sets follow, which has the full rest; -1 for none.
 * In a superset the warm-ups of all its exercises come first: only the last of them all has it.
 */
function warmupBeforeWork(plans: RoutineExercise[], index: number): number {
  const { sets, superset_group: group } = plans[index]!;
  if (!sets.some((s) => s.set_type !== "warmup")) return -1;
  for (let i = index + 1; group != null && plans[i]?.superset_group === group; i++) {
    if (plans[i]!.sets.some((s) => s.set_type === "warmup")) return -1;
  }
  return sets.findLastIndex((s) => s.set_type === "warmup");
}

export function startWorkout(o: StartOptions): Workout {
  const now = o.now ?? Date.now();
  const items: WorkoutExercise[] = [];
  const plans = keep(o.routine?.content.exercises ?? [], (e) => o.exercises.has(e.exercise_id));
  for (const [index, planned] of plans.entries()) {
    const exercise = o.exercises.get(planned.exercise_id);
    if (!exercise) continue;
    const last = lastPerformance(o.history, exercise.id);
    const work = last.filter((s) => s.set_type !== "warmup");
    const block = blocksOf(plans).find((b) => b.includes(planned))!;
    const restOf = (e: RoutineExercise) => e.rest_s ?? (e === block.at(-1) ? (o.defaultRestS ?? DEFAULT_REST_S) : 0);
    const exerciseRest = restOf(planned);
    const fullRest = Math.max(...block.map(restOf));
    const lastWarmup = warmupBeforeWork(plans, index);
    let workIndex = 0;
    const sets = planned.sets.map((plan, i) => {
      const previous = plan.set_type === "warmup" ? undefined : (work[workIndex++] ?? work.at(-1));
      const rest = plan.rest_s ?? (plan.set_type !== "warmup" ? exerciseRest : i === lastWarmup ? fullRest : WARMUP_REST_S);
      return newSet(i + 1, { ...fromPlan(plan, previous, exercise, work), rest_planned_s: rest }, now + i);
    });
    const target = sets.find((s) => s.set_type !== "warmup")?.load_kg ?? null;
    const open = sets.filter((s) => s.set_type === "warmup" && s.load_kg === null);
    if (target !== null && open.length > 0) {
      const ramp = warmupRamp(target, o.loadsFor?.(exercise) ?? [], open.length, o.stepKg);
      open.forEach((s, i) => {
        const step = ramp[i - (open.length - ramp.length)];
        if (!step) return;
        s.load_kg = step.load_kg;
        s.load_mode = sets.find((x) => x.set_type !== "warmup")?.load_mode ?? exercise.default_load_mode;
        s.reps = s.planned?.reps_max ?? s.planned?.reps_min ?? step.reps;
      });
    }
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

export function touch(w: Workout, exercises: WorkoutExercise[], now: number): Workout {
  return oneTimer({ ...w, exercises: exercises.map((e, i) => ({ ...e, position: i + 1 })), updated_at: nowIso(now) });
}

/** Only the set to do can have its timer running: whatever puts another one first ends it. */
function oneTimer(w: Workout): Workout {
  const lost = (s: WorkoutSet) => s.started_at !== null && !s.completed && s.id !== current;
  const current = w.exercises.some((e) => e.sets.some((s) => s.started_at && !s.completed)) ? nextSet(w)?.set.id : undefined;
  if (!w.exercises.some((e) => e.sets.some(lost))) return w;
  return { ...w, exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => (lost(s) ? { ...s, started_at: null } : s)) })) };
}

/** The exercises in another order or other groups: the working sets still to do get the rest of their new place. */
function rearrange(w: Workout, exercises: WorkoutExercise[], now: number): Workout {
  const settled = settleRests(w.exercises, exercises, {
    id: (e) => e.id,
    rest: (e) => e.sets.findLast((s) => !isWarmup(s))?.rest_planned_s ?? null,
    none: 0,
    set: (e, rest) => ({ ...e, sets: e.sets.map((s) => (s.completed || isWarmup(s) ? s : { ...s, rest_planned_s: rest })) }),
  });
  return touch(w, regroup(w, settled), now);
}

/** In a group made during the workout the rounds begin with what is left: the sets already done stay before them. */
function regroup(w: Workout, exercises: WorkoutExercise[]): WorkoutExercise[] {
  const ids = (block: WorkoutExercise[]) => block.map((e) => e.id).sort().join();
  const before = blocksOf(w.exercises);
  const work = (e: WorkoutExercise) => e.sets.filter((s) => !isWarmup(s));
  const doneOf = (e: WorkoutExercise) => work(e).filter((s) => s.completed).length;
  return blocksOf(exercises).flatMap((block) => {
    if (before.some((b) => ids(b) === ids(block))) return block;
    return block.map((e) => {
      const { before_group: past = 0, ...rest } = e;
      if (block.length === 1) return rest;
      // A round that is half done goes on.
      const going = (before.find((b) => b.some((x) => x.id === e.id)) ?? [e]).filter((x) => doneOf(x) < work(x).length);
      const rounds = going.length ? Math.min(...going.map((x) => Math.max(0, doneOf(x) - (x.before_group ?? 0)))) : doneOf(e) - past;
      const n = Math.min(work(e).length, past + rounds);
      return n > 0 ? { ...rest, before_group: n } : rest;
    });
  });
}

function mapExercise(w: Workout, id: string, f: (e: WorkoutExercise) => WorkoutExercise, now: number): Workout {
  return touch(w, w.exercises.map((e) => (e.id === id ? f(e) : e)), now);
}

/** The time of the last time, as the goal of an exercise held for a time. */
function lastHeld(e: Exercise, last: WorkoutSet | undefined): Partial<WorkoutSet> {
  return isHeld(e) ? holding(e, last, last?.duration_s ?? null) : {};
}

export function addExercise(w: Workout, e: Exercise, history: Workout[], restS: number, now = Date.now()): Workout {
  const last = lastPerformance(history, e.id).filter((s) => s.set_type !== "warmup");
  const count = Math.max(last.length, 1);
  const sets = Array.from({ length: count }, (_, i) => {
    const prev = last[i];
    return newSet(
      i + 1,
      { load_kg: prev?.load_kg ?? null, load_mode: prev?.load_mode ?? null, reps: prev?.reps ?? null, ...sides(prev, prev?.reps ?? null), ...lastHeld(e, prev), rest_planned_s: restS },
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
  return rearrange(w, keep(w.exercises, (e) => e.id !== exerciseId), now);
}

/**
 * Another exercise in the place of this one, for a machine that is taken: as many working sets as
 * were left, with their goal and rest, and the loads of its own last time. Sets already done stay
 * with the first exercise, and the new one follows it.
 */
export function replaceExercise(w: Workout, exerciseId: string, e: Exercise, history: Workout[], now = Date.now()): Workout {
  const old = w.exercises.find((x) => x.id === exerciseId);
  if (!old) return w;
  const last = lastPerformance(history, e.id).filter((s) => !isWarmup(s));
  const work = old.sets.filter((s) => !isWarmup(s));
  const left = work.filter((s) => !s.completed);
  const sets = (left.length > 0 ? left : work.slice(-1)).map((s, i) => {
    const plan: RoutineSet = { set_type: s.set_type, reps_min: s.planned?.reps_min ?? null, reps_max: s.planned?.reps_max ?? null };
    return newSet(i + 1, { ...fromPlan(plan, last[i] ?? last.at(-1), e, last), ...holding(e, last[i] ?? last.at(-1), last[i]?.duration_s ?? null), rest_planned_s: s.rest_planned_s }, now + i);
  });
  return inPlaceOf(w, old, { id: uuidv7(now), exercise: exerciseRef(e), sets }, now);
}

/** Puts an exercise where another one is, in its superset too. The sets already done of the first one stay. */
export function inPlaceOf(w: Workout, old: WorkoutExercise, by: Pick<WorkoutExercise, "id" | "exercise" | "sets"> & Partial<WorkoutExercise>, now: number): Workout {
  const exerciseId = old.id;
  const item: WorkoutExercise = { planned_key: null, notes: null, ...by, position: old.position, superset_group: old.superset_group ?? null };
  const list = w.exercises.map((x) => (x.id === exerciseId ? item : x));
  const done = old.sets.filter((s) => s.completed);
  // The sets done stand on their own, before the new exercise and the superset it may be in.
  if (done.length > 0) {
    const before = w.exercises.findIndex((x) => x.id === blockOf(w, exerciseId)[0]!.id);
    list.splice(before, 0, { ...old, superset_group: null, sets: done.map((s, i) => ({ ...s, position: i + 1 })) });
  }
  const current = w.now_id === old.id || nextSet(w)?.exercise.id === old.id;
  return touch({ ...w, now_id: current ? item.id : w.now_id }, list, now);
}

/** Brings an exercise before its turn; when it is done the workout goes on from where it was. */
export function doNow(w: Workout, exerciseId: string, now = Date.now()): Workout {
  return oneTimer({ ...w, now_id: exerciseId, updated_at: nowIso(now) });
}

/** The note of an exercise for this workout only, or the one of its routine as this workout shows it. */
export function setNote(w: Workout, exerciseId: string, which: "notes" | "session_notes", text: string, now = Date.now()): Workout {
  const note = text.trim();
  return mapExercise(
    w,
    exerciseId,
    (e) => {
      if (which === "notes") return { ...e, notes: note || null };
      const { session_notes: _, ...rest } = e;
      return note ? { ...rest, session_notes: note } : rest;
    },
    now,
  );
}

export function moveExercise(w: Workout, exerciseId: string, by: 1 | -1, now = Date.now()): Workout {
  const item = w.exercises.find((e) => e.id === exerciseId);
  return item ? rearrange(w, move(w.exercises, item, by), now) : w;
}

export function addSet(w: Workout, exerciseId: string, now = Date.now()): Workout {
  return mapExercise(
    w,
    exerciseId,
    (e) => {
      const last = e.sets.at(-1);
      const time = last?.planned?.duration_s ?? last?.duration_s ?? null;
      const copy: Partial<WorkoutSet> = last
        ? { set_type: last.set_type === "warmup" ? "normal" : last.set_type, load_kg: last.load_kg, load_mode: last.load_mode, reps: last.reps, ...sides(last, last.reps), ...(sidedTime(last) ? bothSides(time, time) : { duration_s: time, ...(last.duration_left_s === null && ONE_TIME) }), rest_planned_s: last.rest_planned_s }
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
    (e) => {
      const sets = e.sets.filter((s) => s.id !== setId).map((s, i) => ({ ...s, position: i + 1 }));
      const place = e.sets.filter((s) => !isWarmup(s)).findIndex((s) => s.id === setId);
      return e.before_group && place >= 0 && place < e.before_group ? { ...e, before_group: e.before_group - 1, sets } : { ...e, sets };
    },
    now,
  );
}

export interface Followers {
  load_kg: string[];
  reps: string[];
}

/**
 * The sets still to do after this one that take its correction: a load goes down to the sets that
 * hold the same one, reps to those that hold the same load and reps. The plan of each set keeps its
 * goal. Those of a warm-up stay on it. The first number typed also fills the sets that have none. A
 * set already done passes on its correction only while it is the last one done. `among` keeps only sets that already followed when the correction began, so that a value
 * passing by another set's own value does not attach that set.
 */
export function followersOf(w: Workout, exerciseId: string, setId: string, among?: Followers): Followers {
  const sets = w.exercises.find((e) => e.id === exerciseId)?.sets ?? [];
  const index = sets.findIndex((s) => s.id === setId);
  const edited = sets[index];
  const same = (key: "load_kg" | "reps"): string[] =>
    !edited || (edited.completed && sets.some((s, i) => i > index && s.completed))
      ? []
      : sets
          .filter((s, i) => i > index && !s.completed && s.set_type === edited.set_type && s[key] === edited[key] && (!among || among[key].includes(s.id)))
          .map((s) => s.id);
  const load = same("load_kg");
  const reps = same("reps");
  if (among || edited?.reps === null) return { load_kg: load, reps };
  return { load_kg: load, reps: edited && !isWarmup(edited) ? reps.filter((id) => load.includes(id)) : [] };
}

export function updateSet(
  w: Workout,
  exerciseId: string,
  setId: string,
  change: Partial<WorkoutSet>,
  defaultMode: LoadMode = "total",
  now = Date.now(),
  followers = followersOf(w, exerciseId, setId),
): Workout {
  const was = w.exercises.find((e) => e.id === exerciseId)?.sets.find((s) => s.id === setId);
  // Whoever starts or does a set is training again, from the phone or from the watch.
  // One that only takes back its times says nothing about now.
  const corrected = change.completed === true && "rest_planned_s" in change;
  if (was && !corrected && ((change.completed && !was.completed) || change.started_at)) w = resumedBy(w, change, now);
  // A set done elsewhere says where the user went: what was asked for no longer comes first.
  const elsewhere = change.completed && !corrected && w.now_id && !blockOf(w, w.now_id).some((e) => e.id === exerciseId);
  return mapExercise(
    elsewhere ? { ...w, now_id: null } : w,
    exerciseId,
    (e) => {
      if (!e.sets.some((s) => s.id === setId)) return e;
      return {
        ...e,
        sets: e.sets.map((s) => {
          const next = s.id === setId ? { ...s, ...change } : { ...s };
          // The rest that follows is known now: it depends on what is left of the round.
          if (s.id === setId && change.completed && !corrected && !s.completed) next.rest_planned_s = restAfter(w, e, s);
          // What was there before the first touch: whoever reads the workout can tell a number that was changed.
          if (s.id === setId && !s.completed && s.reps_prefilled === undefined && (change.completed || ("reps" in change && change.reps !== s.reps)) && (s.reps !== null || next.reps !== null)) next.reps_prefilled = s.reps;
          // The same load is not typed again on the sets still to do.
          if ("load_kg" in change && followers.load_kg.includes(s.id)) next.load_kg = change.load_kg ?? null;
          if ("reps" in change && followers.reps.includes(s.id)) Object.assign(next, filledIn(change.reps ?? null));
          next.load_mode = next.load_kg === null ? null : (next.load_mode ?? defaultMode);
          // The screen takes one number for a set done per side: the same on both.
          if (sided(s) && next.reps !== s.reps) next.reps_left = next.reps_right = next.reps;
          if (s.id === setId && sidedTime(s)) {
            if ("duration_right_s" in change || "duration_left_s" in change) Object.assign(next, bothSides(next.duration_right_s, next.duration_left_s));
            else if (next.duration_s !== s.duration_s) Object.assign(next, bothSides(next.duration_s, next.duration_s));
            // It began with the first side.
            if (next.completed && !s.completed && s.right_since) next.started_at = s.right_since;
          }
          return next;
        }),
      };
    },
    now,
  );
}

/** Puts the workout on hold: its time stands still. A timer that runs is taken away. */
export function pauseWorkout(w: Workout, now = Date.now()): Workout {
  if (w.ended_at || pausedSince(w) !== null) return w;
  const still = cancelTimer(w, now);
  // Never before the one before it ended, even when the clock of the phone was set back.
  const from = Math.max(now, Date.parse(w.pauses?.at(-1)?.ended_at ?? w.started_at));
  return { ...still, pauses: [...(w.pauses ?? []), { started_at: nowIso(from), ended_at: null }], updated_at: nowIso(now) };
}

export function resumeWorkout(w: Workout, now = Date.now()): Workout {
  const since = pausedSince(w);
  if (since === null) return w;
  const before = w.pauses!.slice(0, -1);
  const pause = { ...w.pauses!.at(-1)!, ended_at: nowIso(now) };
  return { ...w, pauses: now > since ? [...before, pause] : before, updated_at: nowIso(now) };
}

/** The pause ends when the set began, as far as it is known. A set done before the pause, heard of only now, leaves it on. */
export function resumedBy(w: Workout, set: Partial<WorkoutSet>, now = Date.now()): Workout {
  const since = pausedSince(w);
  const end = Date.parse(set.ended_at ?? set.started_at ?? "");
  if (since === null || end <= since) return w;
  const began = set.started_at ? Date.parse(set.started_at) : end;
  // The timer of a set begins some seconds ahead; the person is back already.
  return resumeWorkout(w, Number.isNaN(began) ? now : Math.max(since, Math.min(began, now)));
}

/** Says how the load of every set of the exercise is meant: the number typed stays, its meaning changes. */
export function setLoadMode(w: Workout, exerciseId: string, mode: LoadMode, now = Date.now()): Workout {
  return mapExercise(w, exerciseId, (e) => ({ ...e, sets: e.sets.map((s) => (s.load_kg === null ? s : { ...s, load_mode: mode })) }), now);
}

/** Counts the reps of every set of the exercise per side, or for the whole movement again. */
export function setSided(w: Workout, exerciseId: string, on: boolean, now = Date.now()): Workout {
  return mapExercise(
    w,
    exerciseId,
    (e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, reps_left: on ? s.reps : null, reps_right: on ? s.reps : null })) }),
    now,
  );
}

/** Times each side of a set on its own, or the whole of it again. */
export function setSidedTime(w: Workout, exerciseId: string, on: boolean, now = Date.now()): Workout {
  const change = ({ right_since: _, ...s }: WorkoutSet): WorkoutSet => ({ ...s, ...(on ? bothSides(s.duration_s, s.duration_s) : ONE_TIME) });
  return mapExercise(w, exerciseId, (e) => ({ ...e, sets: e.sets.map(change) }), now);
}

/** Reps of the whole set: both sides together when it is logged per side. */
export function totalReps(s: WorkoutSet): number | null {
  return sided(s) ? (s.reps_left ?? 0) + (s.reps_right ?? 0) : s.reps;
}

/** The whole load of a set: both dumbbells, or the plates of both sides (the bar is not known). */
export function totalLoadKg(s: WorkoutSet): number | null {
  return s.load_kg === null ? null : s.load_kg * (s.load_mode === "per_hand" || s.load_mode === "per_side" ? 2 : 1);
}

/** Consecutive exercises with the same superset group are done as one block, round by round. */
export function blockOf(w: Workout, exerciseId: string): WorkoutExercise[] {
  return blocksOf(w.exercises).find((b) => b.some((e) => e.id === exerciseId)) ?? [];
}

export interface NextSet {
  exercise: WorkoutExercise;
  set: WorkoutSet;
}

const isWarmup = (s: WorkoutSet) => s.set_type === "warmup";

/** Number of a set among those of its kind: warm-ups are counted apart from the working sets. */
export function setNumber(item: WorkoutExercise, set: WorkoutSet): number {
  return item.sets.filter((s) => isWarmup(s) === isWarmup(set)).findIndex((s) => s.id === set.id) + 1;
}

const beforeGroup = (e: WorkoutExercise) => (e.superset_group != null ? (e.before_group ?? 0) : 0);

/** The working sets that are done in rounds: all of them, but for a group made when some were already done. */
const roundSets = (e: WorkoutExercise) => e.sets.filter((s) => !isWarmup(s)).slice(beforeGroup(e));

/**
 * Every set in the order it is done: straight through an exercise; through a superset the warm-ups
 * first, then the working sets in rounds. An exercise begun before its turn is finished first, so
 * the first set not done is always the one to do now. An exercise asked for with doNow() comes
 * before all of them until it is done.
 * The server tells assistants the same order and rests: backend order.py changes together with this file.
 */
export function setsInOrder(w: Workout): NextSet[] {
  const blocks = blocksOf(w.exercises);
  const open = (block: WorkoutExercise[]) => block.some((e) => e.sets.some((s) => !s.completed));
  const last = lastCompleted(w);
  const begun = last ? blocks.findIndex((b) => b.some((e) => e.id === last.exercise.id)) : -1;
  const first = blocks.findIndex(open);
  if (begun > first && first >= 0 && open(blocks[begun]!)) blocks.splice(first, 0, ...blocks.splice(begun, 1));
  const asked = w.now_id ? blocks.findIndex((b) => b.some((e) => e.id === w.now_id)) : -1;
  if (asked > 0 && open(blocks[asked]!)) blocks.unshift(...blocks.splice(asked, 1));
  return blocks.flatMap((block) => {
    const alone = block.flatMap((exercise) => exercise.sets.filter((s) => !isWarmup(s)).slice(0, beforeGroup(exercise)).map((set) => ({ exercise, set })));
    const work = block.map(roundSets);
    const rounds = Math.max(0, ...work.map((sets) => sets.length));
    return [
      ...block.flatMap((exercise) => exercise.sets.filter(isWarmup).map((set) => ({ exercise, set }))),
      ...alone,
      ...Array.from({ length: rounds }, (_, round) => block.flatMap((exercise, i) => (work[i]![round] ? [{ exercise, set: work[i]![round]! }] : []))).flat(),
    ];
  });
}

/** The set to do now. */
export function nextSet(w: Workout): NextSet | null {
  return setsInOrder(w).find((s) => !s.set.completed) ?? null;
}

/** Does these exercises in turns, brought together where the highest of them is. */
export function makeSuperset(w: Workout, ids: string[], now = Date.now()): Workout {
  return rearrange(w, gather(w.exercises, w.exercises.filter((e) => ids.includes(e.id))), now);
}

/** The exercises in this order; those of one list are done in turns. */
export function arrange(w: Workout, blocks: WorkoutExercise[][], now = Date.now()): Workout {
  return rearrange(w, fromBlocks(blocks.filter((b) => b.length > 0)), now);
}

/** Takes an exercise out of its superset. */
export function leaveSuperset(w: Workout, exerciseId: string, now = Date.now()): Workout {
  const item = w.exercises.find((e) => e.id === exerciseId);
  return item ? rearrange(w, unlink(w.exercises, item), now) : w;
}

/** Rest between warm-up sets. After the last one the rest is the full one: of the exercise, or of its group. */
export const WARMUP_REST_S = 60;
const RAMPS: Record<number, [number, number][]> = {
  1: [[0.6, 5]],
  2: [[0.5, 8], [0.75, 3]],
  3: [[0.4, 8], [0.6, 5], [0.8, 3]],
  4: [[0.3, 10], [0.5, 6], [0.7, 4], [0.85, 2]],
};

/** Warm-up sets leading to `target`: rising loads the equipment can make, fewer reps each time. */
export function warmupRamp(target: number, loads: number[], count = 3, step = 2.5): { load_kg: number; reps: number }[] {
  const ramp = RAMPS[Math.min(4, Math.max(1, count))]!;
  const lower = loads.filter((l) => l < target - 0.001);
  const out: { load_kg: number; reps: number }[] = [];
  for (const [fraction, reps] of ramp) {
    const wanted = target * fraction;
    const load = loads.length
      ? lower.reduce<number | null>((best, l) => (best === null || Math.abs(l - wanted) < Math.abs(best - wanted) ? l : best), null)
      : Math.round(Math.round(wanted / step) * step * 1e5) / 1e5;
    if (load === null || load <= 0 || load >= target) continue;
    if (out.some((o) => o.load_kg >= load)) continue;
    out.push({ load_kg: load, reps });
  }
  return out;
}

/** Puts warm-up sets before the first working set of an exercise that has none. */
export function addWarmups(w: Workout, exerciseId: string, loads: number[], now = Date.now(), stepKg?: number): Workout {
  return mapExercise(
    w,
    exerciseId,
    (e) => {
      const first = e.sets.find((s) => s.set_type !== "warmup");
      if (!first || first.load_kg === null || e.sets.some((s) => s.set_type === "warmup")) return e;
      const rests = blockOf(w, exerciseId).map((x) => x.sets.find((s) => !isWarmup(s))?.rest_planned_s ?? 0);
      const full = Math.max(WARMUP_REST_S, first.rest_planned_s ?? DEFAULT_REST_S, ...rests);
      const warm = warmupRamp(first.load_kg, loads, 3, stepKg).map((r, i, all) =>
        newSet(i + 1, { ...r, set_type: "warmup", load_mode: first.load_mode, rest_planned_s: i === all.length - 1 ? full : WARMUP_REST_S }, now + i),
      );
      return { ...e, sets: [...warm, ...e.sets].map((s, i) => ({ ...s, position: i + 1 })) };
    },
    now,
  );
}

/** Lengthens or shortens the rest that is running (the planned rest of the last completed set). */
export function adjustRest(w: Workout, deltaS: number, now = Date.now()): Workout {
  const last = lastCompleted(w);
  if (!last) return w;
  let planned = Math.max(0, (last.set.rest_planned_s ?? DEFAULT_REST_S) + deltaS);
  // Added when the rest is already over, it must leave time to rest, not a second or none.
  const rest = deltaS > 0 ? restState(w, now) : null;
  if (rest && rest.remainingS <= 0 && rest.remainingS + deltaS < 10) planned = rest.plannedS - rest.remainingS + deltaS;
  return updateSet(w, last.exercise.id, last.set.id, { rest_planned_s: planned }, last.set.load_mode ?? "total", now);
}

/** The rest of an exercise from here on: of its sets, or between its warm-ups. */
export function plannedRest(e: WorkoutExercise, warmups = false): number | null {
  const sets = e.sets.filter((s) => isWarmup(s) === warmups);
  const some = warmups ? sets.slice(0, -1) : sets;
  return some.length ? ((some.find((s) => !s.completed) ?? some.at(-1)!).rest_planned_s ?? (warmups ? WARMUP_REST_S : DEFAULT_REST_S)) : null;
}

/**
 * The same rest for every set still to do, and for the one that is running if it belongs to them. The last
 * warm-up is rested like a working set, in a superset with the longest rest of the block; `warmups` changes the ones before it.
 */
export function setRest(w: Workout, exerciseId: string, restS: number, warmups = false, now = Date.now()): Workout {
  const last = lastCompleted(w);
  const runs = last && restState(w, now) ? last.set.id : null;
  const block = blockOf(w, exerciseId);
  const longest = Math.max(restS, ...block.filter((e) => e.id !== exerciseId).map((e) => plannedRest(e) ?? 0));
  const lastWarm = block.flatMap((e) => e.sets).findLast(isWarmup)?.id;
  const rested = (e: WorkoutExercise, s: WorkoutSet): number | null | undefined => {
    if (s.completed && s.id !== runs) return s.rest_planned_s;
    if (s.id === lastWarm) return warmups ? s.rest_planned_s : longest;
    return e.id === exerciseId && isWarmup(s) === warmups ? restS : s.rest_planned_s;
  };
  return touch(w, w.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => (s.rest_planned_s === rested(e, s) ? s : { ...s, rest_planned_s: rested(e, s) })) })), now);
}

export function lastCompleted(w: Workout): NextSet | null {
  let last: NextSet | null = null;
  for (const exercise of w.exercises) {
    for (const set of exercise.sets) {
      if (set.completed && set.ended_at && (!last || set.ended_at > last.set.ended_at!)) last = { exercise, set };
    }
  }
  return last;
}

export interface Lighter extends NextSet {
  /** Reps done, and the fewest the plan asked for. */
  done: number;
  asked: number;
  load_kg: number;
}

/** Fewer than the plan asked for: 0 when enough, or when nothing was asked. */
const missing = (s: WorkoutSet | undefined): number => Math.max(0, (s?.planned?.reps_min ?? s?.planned?.reps_max ?? 0) - (s?.reps ?? Infinity));

/**
 * A lighter load to offer for the sets left of an exercise, after the last set done was 2 reps or more
 * under its goal, or the last two were both under it. The reps done say how much could be lifted for the reps asked;
 * the gym's load nearest to that, one step lower at least (docs/stats.md, "Lighter load during a workout").
 * Null when there is nothing to offer.
 */
export function lighterLoad(w: Workout, loads: number[], stepKg = 2.5): Lighter | null {
  const last = lastCompleted(w);
  // The number of a machine that helps is the help: less of it is harder.
  if (!last || [last.exercise.exercise.name, last.exercise.exercise.name_it].some((n) => /assist/i.test(n ?? ""))) return null;
  const { exercise, set } = last;
  const same = exercise.sets.filter((s) => s.set_type === "normal" && s.load_kg === set.load_kg);
  const before = same[same.indexOf(set) - 1];
  const short = missing(set);
  if (!same.includes(set) || !set.load_kg || short === 0 || (short === 1 && missing(before) === 0) || same.every((s) => s.completed)) return null;
  const asked = set.planned!.reps_min ?? set.planned!.reps_max!;
  const target = set.load_kg * Math.max(0.8, (30 + set.reps!) / (30 + asked));
  let load = stepLoad(loads, set.load_kg, -1, stepKg);
  for (let next = load; load > target; load = next) {
    next = stepLoad(loads, load, -1, stepKg);
    if (next === load || Math.abs(next - target) >= Math.abs(load - target)) break;
  }
  if (load < 0.75 * set.load_kg || load >= set.load_kg) return null;
  return { ...last, done: set.reps!, asked, load_kg: load };
}

/** The sets left at the load that was too heavy take the lighter one, from the fewest reps of their plan. */
export function takeLighter(w: Workout, offer: Lighter, now = Date.now()): Workout {
  return mapExercise(
    w,
    offer.exercise.id,
    (e) => ({
      ...e,
      sets: e.sets.map((s) => {
        if (s.completed || s.set_type !== "normal" || s.load_kg !== offer.set.load_kg) return s;
        const reps = s.planned?.reps_min ?? s.planned?.reps_max ?? s.reps;
        return { ...s, load_kg: offer.load_kg, ...filledIn(reps), ...sides(s, reps) };
      }),
    }),
    now,
  );
}

/** Second thoughts: the sets that took the lighter load go back to what they had. */
export function undoLighter(w: Workout, offer: Lighter, now = Date.now()): Workout {
  const had = new Map(offer.exercise.sets.map((s) => [s.id, s]));
  const sets = (e: WorkoutExercise) => e.sets.map((s) => (s.completed || s.load_kg !== offer.load_kg || had.get(s.id)?.load_kg !== offer.set.load_kg ? s : had.get(s.id)!));
  return mapExercise(w, offer.exercise.id, (e) => ({ ...e, sets: sets(e) }), now);
}

/** Time to get into position between the tap and the start of a timer. */
export const TIMER_LEAD_S = 5;

/** The set whose timer runs, or is about to: always the one to do. */
export function runningSet(w: Workout): NextSet | null {
  const next = nextSet(w);
  return next?.set.started_at ? next : null;
}

/** Starts the timer of the set to do; one already running goes on. `beginsAt` can be a few seconds ahead. */
export function startTimer(w: Workout, exerciseId: string, setId: string, beginsAt = Date.now() + TIMER_LEAD_S * 1000, now = Date.now()): Workout {
  const next = nextSet(w);
  if (next?.set.id !== setId || next.set.started_at) return w;
  return updateSet(w, exerciseId, setId, { started_at: nowIso(beginsAt) }, next.set.load_mode ?? "total", now);
}

/** Takes the time held on the right side, `null` when it is not known: then it is the turn of the left one. */
export function rightHeld(w: Workout, exerciseId: string, set: WorkoutSet, heldS: number | null, since: string, change: Partial<WorkoutSet> = {}, now = Date.now()): Workout {
  const right = { ...change, started_at: null, right_since: since, ...(heldS !== null && { duration_right_s: heldS }) };
  return updateSet(w, exerciseId, set.id, right, set.load_mode ?? "total", now);
}

/** Ticks the set with the time held, or passes to its left side. Without a full second there was no set: the timer is only taken away. */
export function stopTimer(w: Workout, now = Date.now()): Workout {
  const running = runningSet(w);
  if (!running) return w;
  const held = Math.floor((now - Date.parse(running.set.started_at!)) / 1000);
  if (held < 1) return cancelTimer(w, now);
  const side = sideToHold(running.set);
  if (side === "right") return rightHeld(w, running.exercise.id, running.set, held, running.set.started_at!, {}, now);
  const change = { [side ? HELD_ON[side] : "duration_s"]: held, completed: true, ended_at: nowIso(now) };
  return updateSet(w, running.exercise.id, running.set.id, change, running.set.load_mode ?? "total", now);
}

export function cancelTimer(w: Workout, now = Date.now()): Workout {
  const running = runningSet(w);
  return running ? updateSet(w, running.exercise.id, running.set.id, { started_at: null }, running.set.load_mode ?? "total", now) : w;
}

/** A set ticked again this soon was not done again. */
const SECOND_THOUGHT_MS = 15_000;
/** The times of the sets unticked since the page was opened, for a tick that only puts them back. */
const unticked = new Map<string, Pick<WorkoutSet, "started_at" | "ended_at" | "rest_planned_s"> & { at: number; past: boolean }>();

/**
 * Ticks or unticks a set. Ticking stores when it ended: rests are derived from these times. A set
 * unticked and ticked again at once, or that already had others done after it, was only corrected: it
 * takes back its times and no rest begins. In a workout that is over (`live` false) a set newly ticked has no time.
 */
export function toggleSet(w: Workout, exerciseId: string, setId: string, now = Date.now(), live = true): Workout {
  const set = w.exercises.find((e) => e.id === exerciseId)?.sets.find((s) => s.id === setId);
  if (!set) return w;
  const { started_at, ended_at, rest_planned_s } = set;
  let change: Partial<WorkoutSet> = { completed: true, ended_at: live ? nowIso(now) : null };
  const before = unticked.get(setId);
  if (set.completed) {
    // Seen now: a set ticked too early, then done after another one, has a time of its own.
    const past = !ended_at || lastCompleted(w)!.set.ended_at! > ended_at;
    unticked.set(setId, { started_at, ended_at, rest_planned_s, at: now, past });
    // Done again, it begins with the right side.
    change = { completed: false, started_at: null, ended_at: null, ...(set.right_since && { right_since: undefined }) };
  } else if (before) {
    unticked.delete(setId);
    const { at, past, ...times } = before;
    if (!live || past || now - at < SECOND_THOUGHT_MS) {
      change = { completed: true, ...times };
    }
  }
  return updateSet(w, exerciseId, setId, change, set.load_mode ?? "total", now);
}

/** Ends the workout with the sets that were done. One reopened to be corrected keeps the end it had. */
export function finishWorkout(w: Workout, now = Date.now(), endedAt: string | null = null, nameOf = (e: WorkoutExercise) => e.exercise.name): Workout {
  // An exercise that was skipped goes, not what was written about it: that is often the reason.
  const skipped = w.exercises.filter((e) => e.session_notes && !e.sets.some((s) => s.completed)).map((e) => `${nameOf(e)}: ${e.session_notes}`);
  const exercises = keep(w.exercises, (e) => e.sets.some((s) => s.completed)).map(({ before_group: _, ...e }) => ({
    ...e,
    sets: e.sets.filter((s) => s.completed).map(({ right_since: _, ...s }, i) => ({ ...s, position: i + 1 })),
  }));
  const { now_id: _, ...rest } = w;
  // Finished without coming back from a pause: it ended when the pause began, or with the last set if that came later.
  const paused = pausedSince(w);
  const since = paused === null ? null : Math.max(paused, Date.parse(lastCompleted(w)?.set.ended_at ?? w.started_at));
  if (since !== null) rest.pauses = w.pauses!.slice(0, -1);
  if (skipped.length > 0) rest.notes = [w.notes?.trimEnd(), ...skipped].filter(Boolean).join("\n");
  return { ...touch(rest, exercises, now), ended_at: endedAt ?? nowIso(since ?? now) };
}

export interface RestState {
  /** When the last completed set ended. */
  since: number;
  plannedS: number;
  remainingS: number;
  /** True inside a superset round without a rest: go to the next exercise at once. */
  changeover: boolean;
}

/** True when the round goes on after this set, with the next exercise of the superset. */
function goesOn(w: Workout, exercise: WorkoutExercise, set: WorkoutSet): boolean {
  const work = roundSets;
  const round = work(exercise).indexOf(set);
  const block = blockOf(w, exercise.id);
  return round >= 0 && block.slice(block.indexOf(exercise) + 1).some((e) => work(e)[round] && !work(e)[round]!.completed);
}

/**
 * Planned rest after a set. Inside a round it is that of the exercise, 0 for none; a set that ends
 * the round because the exercises after it have fewer sets has at least the rest of the round.
 */
export function restAfter(w: Workout, exercise: WorkoutExercise, set: WorkoutSet): number {
  if (goesOn(w, exercise, set)) return set.rest_planned_s ?? 0;
  const own = set.rest_planned_s ?? DEFAULT_REST_S;
  const last = blockOf(w, exercise.id).at(-1);
  if (set.completed || isWarmup(set) || !last || last.id === exercise.id) return own;
  return Math.max(own, last.sets.findLast((s) => !isWarmup(s))?.rest_planned_s ?? 0);
}

/** When the last set was ticked: the seconds of a rest change at whole steps from it. */
export function restFrom(w: Workout): number | null {
  const at = lastCompleted(w)?.set.ended_at;
  return at ? Date.parse(at) : null;
}

/** The rest running after the most recently completed set; null when nothing was completed yet, in a pause, and when it ended during one. */
export function restState(w: Workout, now = Date.now()): RestState | null {
  const last = lastCompleted(w);
  if (!last?.set.ended_at || runningSet(w) || pausedSince(w) !== null) return null;
  // Between one side and the other of a set nobody is resting.
  if (nextSet(w)?.set.right_since) return null;
  const since = Date.parse(last.set.ended_at);
  const plannedS = restAfter(w, last.exercise, last.set);
  const changeover = plannedS === 0 && goesOn(w, last.exercise, last.set);
  if (now - since >= plannedS * 1000 && !changeover && pausedMs(w, since, now) > 0) return null;
  // A second begun counts whole, as on the watches; `now` may be a little older than the set just ticked.
  const remainingS = Math.min(plannedS, Math.ceil((since + plannedS * 1000 - now) / 1000)) || 0;
  return { since, plannedS, remainingS, changeover };
}

/**
 * Load lifted in one set, counting both hands or both sides (the bar of `per_side` is not known).
 * Per side, every rep moves one hand's load, so a per-hand load is not doubled.
 */
export function setVolumeKg(s: WorkoutSet): number {
  if (!s.completed || s.load_kg === null || s.reps === null) return 0;
  if (sided(s)) return s.load_kg * (s.load_mode === "per_side" ? 2 : 1) * (totalReps(s) ?? 0);
  return s.load_kg * (s.load_mode === "total" ? 1 : 2) * s.reps;
}

export interface Summary {
  durationS: number | null;
  sets: number;
  volumeKg: number;
  /** The same for the warm-ups, told apart. */
  warmupKg: number;
  exercises: number;
}

/** Totals by the rules of docs/stats.md: warm-ups give no sets and their volume is apart. */
export function summarize(w: Workout): Summary {
  const done = w.exercises.flatMap((e) => e.sets.filter((s) => s.completed));
  const sets = done.filter((s) => !isWarmup(s));
  const volume = (of: WorkoutSet[]) => Math.round(of.reduce((sum, s) => sum + setVolumeKg(s), 0));
  const duration = w.ended_at ? Math.round(trainedS(w)) : null;
  return {
    durationS: duration,
    sets: sets.length,
    volumeKg: volume(sets),
    warmupKg: volume(done.filter(isWarmup)),
    exercises: w.exercises.filter((e) => e.sets.some((s) => s.completed)).length,
  };
}

export interface TimelineRow {
  exerciseId: string;
  exerciseName: string;
  setId: string;
  /** Among the sets of its kind, see `setNumber`. */
  number: number;
  warmup: boolean;
  endedAt: string;
  /** Seconds since the previous completed set (or the start of the workout) ended, without the pauses. */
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
      number: setNumber(e, s),
      warmup: isWarmup(s),
      endedAt: s.ended_at!,
      sincePreviousS: Math.max(0, Math.round((end - previousEnd - pausedMs(w, previousEnd, end)) / 1000)),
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
    const value = s.reps === 1 ? s.load_kg : s.load_kg * (1 + s.reps / 30);
    best = best === null ? value : Math.max(best, value);
  }
  return best === null ? null : Math.round(best * 10) / 10;
}
