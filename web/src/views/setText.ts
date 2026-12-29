// SPDX-License-Identifier: AGPL-3.0-or-later
import { fieldsOf, timedText } from "../lib/tracking";
import type { Exercise, WorkoutSet } from "../lib/types";
import type { Units } from "../lib/units";
import { sided } from "../lib/workout";
import type { useT } from "../ui";

/** A set in one line: load, how it is meant, reps or time. */
export function setText(s: WorkoutSet, u: Units, t: ReturnType<typeof useT>, exercise: Exercise | undefined): string {
  const mode = s.load_mode && s.load_mode !== "total" ? ` ${t(`mode.${s.load_mode}`)}` : "";
  const load = s.load_kg !== null ? `${u.load(s.load_kg)}${mode} × ` : "";
  const timed = timedText(s, u);
  if (timed && s.reps === null) return `${load}${timed}`;
  if (s.reps === null && !fieldsOf(exercise).reps) return `${load}–`;
  // Without a load the number alone would not say what it counts.
  return `${load}${s.reps ?? "–"}${sided(s) ? ` ${t("set.eachSide")}` : load ? "" : ` ${t("set.reps")}`}`;
}
