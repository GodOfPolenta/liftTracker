// SPDX-License-Identifier: AGPL-3.0-or-later
// New records of a workout, cut down to what is worth reading right after it.

const ORDER = ["max_load", "e1rm", "reps_at_load", "session_volume", "set_volume"];

/** One record per exercise, the one that says most: a set that breaks a record usually breaks four or five at once. */
export function mainRecords<T extends { exercise_id: string; kind: string }>(records: T[]): T[] {
  const best = new Map<string, T>();
  for (const r of records) {
    const known = best.get(r.exercise_id);
    if (!known || ORDER.indexOf(r.kind) < ORDER.indexOf(known.kind)) best.set(r.exercise_id, r);
  }
  return [...best.values()];
}
