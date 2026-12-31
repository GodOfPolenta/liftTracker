// SPDX-License-Identifier: AGPL-3.0-or-later
import { clock } from "../lib/format";
import { repsUnit } from "../lib/routine";
import { fieldsOf, timedText } from "../lib/tracking";
import type { Exercise, WorkoutSet } from "../lib/types";
import type { Units } from "../lib/units";
import { sided, sidedTime } from "../lib/workout";
import type { useT } from "../ui";

/** The time of a set, and of each side when it has two: once when they are equal. */
export function timeText(s: WorkoutSet, u: Units, t: ReturnType<typeof useT>): string {
  const time = timedText(s, u);
  if (!time || !sidedTime(s)) return time;
  const [right, left] = [s.duration_right_s, s.duration_left_s].map((held) => (held ? clock(held) : "–")) as [string, string];
  return right === left ? `${time} ${t("set.eachSide")}` : t("set.rightLeft", { right, left });
}

/** The two times alone, the right one first: for a column whose title says so. */
export function sidesText(s: WorkoutSet): string {
  return [s.duration_right_s, s.duration_left_s].map((held) => (held ? clock(held) : "–")).join(" / ");
}

type Say = ReturnType<typeof useT>;

/** The parts of a set: load with how it is meant, reps or time, and what the reps are of. */
function parts(s: WorkoutSet, u: Units, t: Say, exercise: Exercise | undefined): { load: string; mode: string; value: string; reps: boolean; side: string } {
  const weighted = s.load_kg !== null;
  const load = weighted ? u.load(s.load_kg!) : "";
  const mode = weighted && s.load_mode && s.load_mode !== "total" ? ` ${t(`mode.${s.load_mode}`)}` : "";
  const timed = timeText(s, u, t);
  if (timed && s.reps === null) return { load, mode, value: timed, reps: false, side: "" };
  if (s.reps === null && !fieldsOf(exercise).reps) return { load, mode, value: "–", reps: false, side: "" };
  return { load, mode, value: `${s.reps ?? "–"}`, reps: true, side: sided(s) ? ` ${t("set.eachSide")}` : "" };
}

/** A set in one line: load, how it is meant, reps or time. */
export function setText(s: WorkoutSet, u: Units, t: Say, exercise: Exercise | undefined): string {
  const { load, mode, value, reps, side } = parts(s, u, t, exercise);
  return `${load}${mode}${load && " × "}${reps ? repsUnit(value, t) : value}${side}`;
}

/**
 * The sets done, a line for each load: it is written once for the sets in a row that had it, "90 kg × 5, 5, 4 reps".
 * A line that is too long breaks only after the load or between two sets.
 */
export function setsDoneText(sets: WorkoutSet[], u: Units, t: Say, exercise: Exercise | undefined): string[] {
  const groups: { load: string; reps: boolean; side: string; values: string[] }[] = [];
  for (const s of sets) {
    const { load, mode, value, reps, side } = parts(s, u, t, exercise);
    const last = groups.at(-1);
    if (last?.load === load + mode && last.reps === reps && last.side === side) last.values.push(value);
    else groups.push({ load: load + mode, reps, side, values: [value] });
  }
  const whole = (text: string) => text.replaceAll(" ", "\u00a0");
  return groups.map((g) => {
    const last = g.values.at(-1)!;
    // "5, 1 reps": alone, 1 is "1 rep".
    const unit = !g.reps ? last : g.values.length > 1 ? `${last} ${t("set.reps")}` : repsUnit(last, t);
    return (g.load && `${whole(`${g.load} ×`)} `) + [...g.values.slice(0, -1), unit + g.side].map(whole).join(", ");
  });
}
