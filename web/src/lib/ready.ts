// SPDX-License-Identifier: AGPL-3.0-or-later
// Routines to start from, for who has none (docs/shared-routine.md, "Ready routines"). They depend on nothing the
// person has written, the gym included.

import type { MessageKey } from "./messages";
import type { Shared } from "./shared";
import type { Exercise, RoutineExercise } from "./types";

export const READY = ["machines", "dumbbells", "bodyweight"] as const;
export type ReadyId = (typeof READY)[number];

/** An exercise by its name in the catalog, reps from and to or seconds held, the rest after a set, a note. */
type Row = [ref: string, goal: [number, number] | number, rest: number, note?: MessageKey];

/** For everyone two sets, no load, nothing done to failure. */
const SETS = 2;

export const ROWS: Record<ReadyId, Row[]> = {
  machines: [
    ["Leg_Press", [8, 12], 90],
    ["Machine_Bench_Press", [8, 12], 90],
    ["Seated_Cable_Rows", [8, 12], 90],
    ["Seated_Leg_Curl", [10, 15], 90],
    ["Wide-Grip_Lat_Pulldown", [8, 12], 90],
    ["Plank", 20, 60],
  ],
  dumbbells: [
    ["Goblet_Squat", [8, 12], 90],
    ["Dumbbell_Floor_Press", [8, 12], 90],
    ["One-Arm_Dumbbell_Row", [8, 12], 90, "ready.noteRow"],
    ["Stiff-Legged_Dumbbell_Deadlift", [8, 12], 90],
    ["Dead_Bug", [6, 10], 60, "ready.noteSides"],
  ],
  bodyweight: [
    ["Bodyweight_Squat", [8, 15], 60],
    ["Incline_Push-Up", [6, 12], 60, "ready.notePush"],
    ["Butt_Lift_Bridge", [10, 15], 60],
    ["Dead_Bug", [6, 10], 60, "ready.noteSides"],
    ["Side_Bridge", 15, 60],
  ],
};

export const isReady = (id: string | undefined): id is ReadyId => READY.some((x) => x === id);

/** One of them as if it had been received, with the names and notes in the language of the person. */
export function readyRoutine(id: ReadyId, exercises: Map<string, Exercise>, t: (key: MessageKey) => string): Shared {
  const byRef = new Map([...exercises.values()].filter((e) => e.source === "builtin").map((e) => [e.source_ref, e.id]));
  const items = ROWS[id].flatMap(([ref, goal, rest_s, note], i): RoutineExercise[] => {
    const exercise_id = byRef.get(ref);
    if (!exercise_id) return [];
    const [reps_min, reps_max] = typeof goal === "number" ? [null, null] : goal;
    const set = { set_type: "normal" as const, reps_min, reps_max, load_kg: null, load_mode: null, ...(typeof goal === "number" && { duration_s: goal }) };
    return [{ key: `e${i + 1}`, exercise_id, superset_group: null, rest_s, notes: note ? t(note) : "", sets: Array.from({ length: SETS }, () => ({ ...set })) }];
  });
  return { name: t(`ready.${id}Name`), from: null, message: null, gym: null, content: { notes: id === "bodyweight" ? t("ready.noteStop") : "", exercises: items }, own: new Map(), unknown: ROWS[id].length - items.length };
}
