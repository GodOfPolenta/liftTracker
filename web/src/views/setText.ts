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

/** A set in one line: load, how it is meant, reps or time. */
export function setText(s: WorkoutSet, u: Units, t: ReturnType<typeof useT>, exercise: Exercise | undefined): string {
  const mode = s.load_mode && s.load_mode !== "total" ? ` ${t(`mode.${s.load_mode}`)}` : "";
  const load = s.load_kg !== null ? `${u.load(s.load_kg)}${mode} × ` : "";
  const timed = timeText(s, u, t);
  if (timed && s.reps === null) return `${load}${timed}`;
  if (s.reps === null && !fieldsOf(exercise).reps) return `${load}–`;
  // Without a load the number alone would not say what it counts.
  return `${load}${s.reps ?? "–"}${sided(s) ? ` ${t("set.eachSide")}` : load ? "" : ` ${t("set.reps")}`}`;
}
