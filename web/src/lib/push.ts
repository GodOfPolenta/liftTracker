// SPDX-License-Identifier: AGPL-3.0-or-later
// Speed of the pushes measured by the watch, on trial (docs/push-speed.md). Pure functions.

import { nowIso } from "./ids";
import type { ExerciseRef, Push } from "./types";

/** Squat, bench press and overhead press with a barbell, by catalog `source_ref`. */
const MEASURED = new Set([
  "Barbell_Squat",
  "Barbell_Full_Squat",
  "Barbell_Bench_Press_-_Medium_Grip",
  "Bench_Press_-_Powerlifting",
  "Standing_Military_Press",
  "Barbell_Shoulder_Press",
  "Seated_Barbell_Military_Press",
]);

/** Outside these shares of the usual stroke, taking the bar off the rack or putting it back is part of the push. */
const WHOLE_STROKE = [0.8, 1.25] as const;

export function measuresSpeed(exercise: ExerciseRef): boolean {
  return exercise.source === "builtin" && MEASURED.has(exercise.source_ref ?? "");
}

/** The pushes of a `done` event as the set keeps them; nothing when there are none or they are broken. */
export function pushesOf(event: { pushes?: unknown }): { pushes?: Push[] } {
  const list = event.pushes;
  if (!Array.isArray(list) || list.length === 0) return {};
  const pushes: Push[] = [];
  for (const push of list) {
    if (!Array.isArray(push) || push.length < 3 || !push.every((v) => typeof v === "number" && Number.isFinite(v) && v > 0)) return {};
    const [ms, seconds, stroke] = push as [number, number, number];
    pushes.push({ started_at: nowIso(ms), concentric_s: seconds, rom_m: stroke, mean_velocity_mps: Math.round((stroke / seconds) * 1000) / 1000 });
  }
  return { pushes };
}

/** The fastest push of a set (m/s) and how much slower the last one was (0 to 1). */
export function pushSummary(pushes: Push[] | undefined): { fastest: number; slowdown: number } | null {
  if (!pushes?.length) return null;
  const strokes = pushes.map((p) => p.rom_m).sort((a, b) => a - b);
  const half = strokes.length >> 1;
  const usual = strokes.length % 2 ? strokes[half]! : (strokes[half - 1]! + strokes[half]!) / 2;
  const isWhole = (p: Push) => p.rom_m >= WHOLE_STROKE[0] * usual && p.rom_m <= WHOLE_STROKE[1] * usual;
  // Between the two ends there is no rack: a short stroke there is a very slow push.
  const whole = pushes.filter((p, i) => (i > 0 && i < pushes.length - 1) || isWhole(p)).map((p) => p.mean_velocity_mps);
  if (whole.length === 0) return null;
  const fastest = Math.max(...whole);
  return { fastest, slowdown: 1 - whole.at(-1)! / fastest };
}
