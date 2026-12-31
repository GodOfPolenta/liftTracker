// SPDX-License-Identifier: AGPL-3.0-or-later
// What differs between two versions of a routine, for proposals and earlier versions. Pure functions.

import { blocksOf } from "./groups";
import { clock } from "./format";
import { weekdaysOf } from "./plan";
import { repsText, repsUnit } from "./routine";
import { timedText } from "./tracking";
import type { MessageKey } from "./messages";
import type { RoutineContent, RoutineExercise, RoutineSet } from "./types";
import type { Units } from "./units";

export interface ExerciseChange {
  kind: "added" | "removed" | "changed";
  exercise_id: string;
  /** Exercise that was in this place, when the change puts another one there. */
  instead_of?: string;
  /** What differs, as it reads before and after; an empty text means "none". */
  lines: { what: "sets" | "warmups" | "rest" | "increase" | "notes"; before: string; after: string }[];
}

export interface RoutineDiff {
  changes: ExerciseChange[];
  /** Exercises that stay as they are. */
  same: number;
  /** The exercises that stay come in another order. */
  reordered: boolean;
  /** Exercises are put together in supersets, or taken apart, in another way. */
  regrouped: boolean;
  /** Notes of the whole routine, when they differ. */
  notes?: { before: string; after: string };
  /** Fixed days, when they differ. */
  days?: { before: number[]; after: number[] };
}

type Say = (key: MessageKey) => string;

/** Everything of a set that the workout follows: what is not written here changes without anyone seeing it. */
function setText(s: RoutineSet, u: Units, say: Say, eachSide: boolean): string {
  const mode = s.load_mode && s.load_mode !== "total" ? ` ${say(`mode.${s.load_mode}`)}` : "";
  return [
    repsUnit(repsText(s), say) || (eachSide && s.duration_s ? `${timedText(s, u)} ${say("set.eachSide")}` : timedText(s, u)) || "–",
    ...(s.load_kg != null ? [`${u.load(s.load_kg)}${mode}`] : []),
    ...(s.rir != null ? [`RIR ${s.rir}`] : []),
    ...(s.set_type === "drop" || s.set_type === "failure" ? [say(`set.${s.set_type}`)] : []),
    ...(s.rest_s != null ? [`${say("changes.rest")} ${clock(s.rest_s)}`] : []),
  ].join(" · ");
}

/** Sets in a line, equal ones together: "3 × 6–8 reps · 80 kg, 1 × 10 reps · 70 kg". `eachSide`: their time is of one side. */
export function setsText(sets: RoutineSet[], u: Units, say: Say, eachSide = false): string {
  const groups: { text: string; n: number }[] = [];
  for (const s of sets) {
    const text = setText(s, u, say, eachSide);
    const last = groups.at(-1);
    if (last?.text === text) last.n++;
    else groups.push({ text, n: 1 });
  }
  return groups.map((g) => `${g.n} × ${g.text}`).join(", ");
}

const warmups = (e: RoutineExercise) => e.sets.filter((s) => s.set_type === "warmup");
const working = (e: RoutineExercise) => e.sets.filter((s) => s.set_type !== "warmup");

function linesOf(before: RoutineExercise | null, after: RoutineExercise | null, u: Units, say: Say): ExerciseChange["lines"] {
  // Said only where one of the two has its own: automatic is how it always is.
  const increase = (e: RoutineExercise | null) => {
    if (!e || (before?.increase_kg == null && after?.increase_kg == null)) return "";
    if (!e.increase_kg) return say(e.increase_kg === 0 ? "increase.never" : "increase.auto").toLowerCase();
    return say("increase.atLeast").replace("{load}", u.load(e.increase_kg));
  };
  const read = (e: RoutineExercise | null) => ({
    sets: e ? setsText(working(e), u, say) : "",
    warmups: e ? setsText(warmups(e), u, say) : "",
    rest: e?.rest_s ? clock(e.rest_s) : "",
    increase: increase(e),
    notes: e?.notes ?? "",
  });
  const a = read(before);
  const b = read(after);
  return (["sets", "warmups", "rest", "increase", "notes"] as const).filter((what) => a[what] !== b[what]).map((what) => ({ what, before: a[what], after: b[what] }));
}

/** Exercises are the same one when their key is, or else when they are the same movement. */
export function diffRoutine(before: RoutineContent, after: RoutineContent, u: Units, say: Say): RoutineDiff {
  const left = new Set(before.exercises);
  const pairs = new Map<RoutineExercise, RoutineExercise>();
  const pair = (match: (a: RoutineExercise, b: RoutineExercise) => boolean) => {
    for (const b of after.exercises) {
      if (pairs.has(b)) continue;
      const a = [...left].find((x) => match(x, b));
      if (!a) continue;
      pairs.set(b, a);
      left.delete(a);
    }
  };
  pair((a, b) => a.key === b.key && a.exercise_id === b.exercise_id);
  pair((a, b) => a.exercise_id === b.exercise_id);
  pair((a, b) => a.key === b.key);
  const changes: ExerciseChange[] = [];
  let same = 0;
  for (const b of after.exercises) {
    const a = pairs.get(b);
    if (!a) {
      changes.push({ kind: "added", exercise_id: b.exercise_id, lines: linesOf(null, b, u, say) });
      continue;
    }
    const lines = linesOf(a, b, u, say);
    const other = a.exercise_id !== b.exercise_id;
    if (lines.length === 0 && !other) same++;
    else changes.push({ kind: "changed", exercise_id: b.exercise_id, ...(other ? { instead_of: a.exercise_id } : {}), lines });
  }
  for (const a of left) changes.push({ kind: "removed", exercise_id: a.exercise_id, lines: [] });
  const kept = after.exercises.flatMap((b) => (pairs.has(b) ? [before.exercises.indexOf(pairs.get(b)!)] : []));
  // Compared by what stays: who is with whom, whatever the number of the group.
  const groups = (list: RoutineExercise[], id: (e: RoutineExercise) => number) =>
    JSON.stringify(blocksOf(list).filter((b) => b.length > 1).map((b) => b.map(id).sort((x, y) => x - y)).sort((x, y) => x[0]! - y[0]!));
  const place = (e: RoutineExercise) => (pairs.has(e) ? before.exercises.indexOf(pairs.get(e)!) : before.exercises.length + after.exercises.indexOf(e));
  const regrouped = groups(before.exercises, (e) => before.exercises.indexOf(e)) !== groups(after.exercises, place);
  const notes = { before: before.notes ?? "", after: after.notes ?? "" };
  const days = { before: weekdaysOf(before), after: weekdaysOf(after) };
  return { ...(days.before.join() !== days.after.join() && { days }), ...(notes.before !== notes.after && { notes }), changes, same, regrouped, reordered: kept.some((at, i) => i > 0 && at < kept[i - 1]!) };
}
