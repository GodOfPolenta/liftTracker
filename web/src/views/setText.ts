// SPDX-License-Identifier: AGPL-3.0-or-later
import { clock } from "../lib/format";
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

/** The parts of a set: load with how it is meant, reps or time, and what they count when that has to be said. */
function parts(s: WorkoutSet, u: Units, t: Say, exercise: Exercise | undefined): { load: string; mode: string; value: string; unit: string } {
  const weighted = s.load_kg !== null;
  const load = weighted ? u.load(s.load_kg!) : "";
  const mode = weighted && s.load_mode && s.load_mode !== "total" ? ` ${t(`mode.${s.load_mode}`)}` : "";
  const timed = timeText(s, u, t);
  if (timed && s.reps === null) return { load, mode, value: timed, unit: "" };
  if (s.reps === null && !fieldsOf(exercise).reps) return { load, mode, value: "–", unit: "" };
  // Without a load the number alone would not say what it counts.
  return { load, mode, value: `${s.reps ?? "–"}`, unit: sided(s) ? ` ${t("set.eachSide")}` : load ? "" : ` ${t("set.reps")}` };
}

/** A set in one line: load, how it is meant, reps or time. */
export function setText(s: WorkoutSet, u: Units, t: Say, exercise: Exercise | undefined): string {
  const { load, mode, value, unit } = parts(s, u, t, exercise);
  return `${load}${mode}${load && " × "}${value}${unit}`;
}

/**
 * The sets done, short enough for one line: a load is written once for the sets in a row that had it, "90 kg × 5, 5, 4 · 80 kg × 8".
 * A line breaks only between two loads or two sets.
 */
export function setsDoneText(sets: WorkoutSet[], u: Units, t: Say, exercise: Exercise | undefined): string {
  const groups: { load: string; unit: string; values: string[] }[] = [];
  for (const s of sets) {
    const { load, mode, value, unit } = parts(s, u, t, exercise);
    const last = groups.at(-1);
    if (last?.load === load + mode && last.unit === unit) last.values.push(value);
    else groups.push({ load: load + mode, unit, values: [value] });
  }
  const whole = (text: string) => text.replaceAll(" ", "\u00a0");
  return groups.map((g) => whole(`${g.load}${g.load && " × "}`) + g.values.map(whole).join(", ") + whole(g.unit)).join(" · ");
}
