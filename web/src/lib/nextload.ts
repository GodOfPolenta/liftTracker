// SPDX-License-Identifier: AGPL-3.0-or-later
// The loads to write in a routine for the next time, after its last workout (docs/stats.md, "Next load after a workout").

import { assisted, BODY_KG, withoutLoads } from "./ownloads";
import { loadsFor, machineStep, machineTop, withKettlebell } from "./plates";
import { counted, repsOf } from "./stats";
import type { Exercise, Gym, LoadMode, Proposal, Routine, RoutineContent, RoutineExercise, RoutineSet, Workout, WorkoutSet } from "./types";
import { SAME_KG } from "./units";

/** After a longer break nobody starts again with more (the same days as in ownloads.ts). */
const RECENT_MS = 28 * 86_400_000;
/** Reps kept in reserve when nobody wrote them. */
const USUAL_RIR = 2;

export interface NextLoad {
  key: string;
  exercise_id: string;
  load_mode: LoadMode;
  /** What changes, heaviest first: one pair, or one for each load of the sets. */
  steps: { from: number; to: number }[];
  /** Why: every set reached its goal, or more was lifted than the routine says. */
  why: "done" | "used";
  /** The load they were done with. */
  used: number;
}

const working = (e: RoutineExercise): RoutineSet[] => e.sets.filter((s) => s.set_type !== "warmup" && s.set_type !== "drop");
const top = (s: RoutineSet): number | null => s.reps_max ?? s.reps_min ?? null;
const bottom = (s: RoutineSet): number | null => s.reps_min ?? s.reps_max ?? null;
const round = (v: number): number => Math.round(v * 1e5) / 1e5;

/** Whether there is a gym with something in it: without, the next load is only a usual step. */
export const knows = (gym: Gym | undefined): boolean => Boolean(gym?.equipment.length);

interface Makes {
  /** The first load that can be made above `load`, `least` above it at least; null when nobody knows it. */
  above(load: number): number | null;
  /** The heaviest load that can be made up to `target`, never below `load`. */
  upTo(load: number, target: number): number;
}

function makes(gym: Gym | undefined, exercise: Exercise, mode: LoadMode, least: number, usual: number): Makes {
  const same = mode === exercise.default_load_mode;
  const loads = same ? loadsFor(gym, exercise) : [];
  if (loads.length > 0)
    return {
      above: (load) => loads.find((l) => l > load + SAME_KG && l >= load + least - SAME_KG) ?? null,
      upTo: (load, target) => Math.max(load, loads.findLast((l) => l <= target + SAME_KG) ?? 0),
    };
  const machine = same ? machineStep(gym, exercise) : null;
  // Without a step of the machine, the smallest increase written in the routine is the only number there is.
  // With no gym at all, the step the buttons of a set have; kettlebells do not go up by so little.
  const guess = knows(gym) || withKettlebell(exercise) ? 0 : usual;
  const step = machine ?? (least || guess);
  const most = machine === null ? Infinity : machineTop(gym, exercise);
  return {
    above: (load) => {
      if (step <= 0) return null;
      const next = round(load + step * Math.max(1, Math.ceil(least / step - 1e-6)));
      return next <= most + SAME_KG ? next : null;
    },
    upTo: (load, target) => (step > 0 ? round(load + step * Math.max(0, Math.floor((target - load) / step + 1e-6))) : load),
  };
}

/** The reps to expect with more load: under the range, the jump is too big. */
function tooFar(sets: { plan: RoutineSet; did: WorkoutSet }[], from: number, to: number, body: number): boolean {
  const rirs = sets.flatMap((s) => s.did.rir ?? []);
  return sets.some(({ plan, did }) => {
    const kept = rirs.length > 0 ? Math.min(...rirs) : (plan.rir ?? USUAL_RIR);
    return ((from + body) * (30 + repsOf(did)! + kept)) / (to + body) - 30 < bottom(plan)! - 1;
  });
}

function offerFor(item: RoutineExercise, w: Workout, exercise: Exercise | undefined, gym: Gym | undefined, usual: number): NextLoad | null {
  if (item.increase_kg === 0 || exercise?.tracking_type !== "weight_reps" || assisted(exercise)) return null;
  const done = w.exercises.find((e) => e.planned_key === item.key && e.exercise.id === item.exercise_id);
  const plan = working(item);
  const sets = done?.sets.filter((s) => s.planned && s.set_type !== "warmup" && s.set_type !== "drop") ?? [];
  if (plan.length === 0 || sets.length < plan.length) return null;
  const mode = plan[0]!.load_mode ?? exercise.default_load_mode;
  const pairs = plan.map((p, i) => ({ plan: p, did: sets[i]! }));
  // Changed since: whoever did it knows better.
  const asThen = pairs.every(({ plan: p, did: { planned } }) => p.load_kg === planned!.load_kg && top(p) === top(planned!) && bottom(p) === bottom(planned!));
  if (!asThen || plan.some((p) => !p.load_kg || (p.load_mode ?? mode) !== mode || (p.set_type === "normal" && top(p) === null))) return null;
  // A last set to failure has no reps to reach.
  const goals = pairs.filter((s) => top(s.plan) !== null);
  const followed = ({ plan: p, did }: (typeof pairs)[number]) =>
    counted(did) && repsOf(did) !== null && (did.load_kg ?? 0) >= p.load_kg! - SAME_KG && (did.load_mode ?? mode) === mode && !(did.rir != null && p.rir != null && did.rir < p.rir);
  if (goals.length === 0 || !goals.every(followed)) return null;
  const reached = goals.every((s) => repsOf(s.did)! >= top(s.plan)!);
  const can = makes(gym, exercise, mode, item.increase_kg ?? 0, usual);
  const body = withoutLoads(exercise) ? BODY_KG : 0;
  const planned = [...new Set(plan.map((p) => p.load_kg!))].sort((a, b) => b - a);
  const heaviest = planned[0]!;
  const offer = { key: item.key, exercise_id: item.exercise_id, load_mode: mode };
  const next = (load: number, of = goals) => {
    const to = can.above(load);
    return to === null || tooFar(of, load, to, body) ? null : to;
  };
  if (planned.length > 1) {
    const to = reached ? next(heaviest, goals.filter((s) => s.plan.load_kg === heaviest)) : null;
    if (to === null) return null;
    const steps = planned.map((from) => ({ from, to: from === heaviest ? to : can.upTo(from, (from * to) / heaviest) })).filter((s) => s.to > s.from + SAME_KG);
    return { ...offer, steps, why: "done", used: heaviest };
  }
  const used = Math.min(...goals.map((s) => s.did.load_kg!));
  if (used > heaviest + SAME_KG && goals.every((s) => repsOf(s.did)! >= bottom(s.plan)!)) {
    return { ...offer, steps: [{ from: heaviest, to: (reached ? next(used) : null) ?? used }], why: "used", used };
  }
  const to = reached ? next(heaviest) : null;
  return to === null ? null : { ...offer, steps: [{ from: heaviest, to }], why: "done", used: heaviest };
}

/** The last workout done with a routine. */
export function lastOf(routineId: string, workouts: Iterable<Workout>): Workout | undefined {
  let last: Workout | undefined;
  for (const w of workouts) if (w.routine_id === routineId && w.ended_at && !w.deleted_at && (!last || w.started_at > last.started_at)) last = w;
  return last;
}

export interface NextLoadsOptions {
  exercises: Map<string, Exercise>;
  workouts: Iterable<Workout>;
  proposals: Proposal[];
  gym: Gym | undefined;
  /** The increase where there is no gym, in kg. */
  stepKg: number;
  now?: number;
}

/** The exercises of a routine that are ready for more, by its last workout; none when something says to wait. */
export function nextLoads(routine: Routine, o: NextLoadsOptions): NextLoad[] {
  const workout = lastOf(routine.id, o.workouts);
  if (!workout || routine.deleted_at || routine.content.once || (workout.feedback?.pain ?? 0) > 0) return [];
  if ((o.now ?? Date.now()) - Date.parse(workout.started_at) > RECENT_MS) return [];
  if (o.proposals.some((p) => p.routine_id === routine.id && p.status === "pending" && !p.send_to)) return [];
  return routine.content.exercises.flatMap((item) => offerFor(item, workout, o.exercises.get(item.exercise_id), o.gym, o.stepKg) ?? []);
}

/** The routine with those loads. Warm-ups, drop sets, reps and rests stay as they are. */
export function withNextLoads(content: RoutineContent, offers: NextLoad[]): RoutineContent {
  return {
    ...content,
    exercises: content.exercises.map((e) => {
      const offer = offers.find((o) => o.key === e.key && o.exercise_id === e.exercise_id);
      if (!offer) return e;
      const { estimated: _, ...item } = e;
      const load = (s: RoutineSet) => offer.steps.find((x) => x.from === s.load_kg)?.to ?? s.load_kg;
      return { ...item, sets: e.sets.map((s) => (s.set_type === "warmup" || s.set_type === "drop" ? s : { ...s, load_kg: load(s) })) };
    }),
  };
}
