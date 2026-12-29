// SPDX-License-Identifier: AGPL-3.0-or-later
// The backup file of docs/local-mode.md: everything on this device, for another one or for a server. Pure functions.

import type { DocKind, Exercise, Gym, Measurement, Profile, Routine, Workout } from "./types";

const SCHEMA = "lifttracker.backup/1";

export interface Backup {
  schema: typeof SCHEMA;
  created_at: string;
  name: string;
  profile: Profile;
  workouts: Workout[];
  routines: Routine[];
  gyms: Gym[];
  exercises: Exercise[];
  /** Absent in the files made before version 0.58 of the app. */
  measurements?: Measurement[];
}

export interface Documents {
  workouts: Map<string, Workout>;
  routines: Map<string, Routine>;
  gyms: Map<string, Gym>;
  exercises: Map<string, Exercise>;
  measurements: Map<string, Measurement>;
}

const alive = <T extends { deleted_at?: string | null }>(docs: Map<string, T>): T[] => [...docs.values()].filter((d) => !d.deleted_at);

/** The workout in progress is left out: it would come back as one that never ends. */
export function makeBackup(from: Documents & { profile: Profile; reopened: Workout | null }, name: string, createdAt: string): Backup {
  const workouts = alive(from.workouts).map((w) => (from.reopened?.id === w.id ? from.reopened : w));
  return {
    schema: SCHEMA,
    created_at: createdAt,
    name,
    profile: from.profile,
    workouts: workouts.filter((w) => w.ended_at),
    routines: alive(from.routines),
    // Sharing belongs to the server.
    gyms: alive(from.gyms).map(({ group_ids: _, owner_user_id: __, others_can_edit: ___, ...gym }) => ({ ...gym, shared: false })),
    exercises: alive(from.exercises).filter((e) => e.source === "custom"),
    measurements: alive(from.measurements),
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const areObjects = (v: unknown): v is Record<string, unknown>[] => Array.isArray(v) && v.every(isObject);
const isTime = (v: unknown): boolean => typeof v === "string" && !Number.isNaN(Date.parse(v));

/** What the pages need to show a document at all; the rest may be missing. */
const FITS: Record<"workouts" | "routines" | "gyms" | "exercises" | "measurements", (d: Record<string, unknown>) => boolean> = {
  workouts: (d) => d.schema === "lifttracker.workout/1" && isTime(d.started_at) && isTime(d.ended_at) && areObjects(d.exercises) && d.exercises.every((e) => isObject(e.exercise) && typeof e.exercise.id === "string" && areObjects(e.sets)),
  routines: (d) => typeof d.name === "string" && isObject(d.content) && areObjects(d.content.exercises) && d.content.exercises.every((e) => typeof e.exercise_id === "string" && areObjects(e.sets)),
  gyms: (d) => typeof d.name === "string" && areObjects(d.stations) && areObjects(d.equipment),
  exercises: (d) => typeof d.name_en === "string" && ["equipment_kinds", "primary_muscles", "secondary_muscles"].every((k) => Array.isArray(d[k])),
  measurements: (d) => typeof d.kind === "string" && typeof d.value === "number" && isTime(d.measured_at),
};

/** Reads a backup file, or null when it is not one. */
export function parseBackup(text: string): Backup | null {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(file) || file.schema !== SCHEMA) return null;
  for (const [list, fits] of Object.entries(FITS)) {
    const docs = list === "measurements" ? (file[list] ?? []) : file[list];
    if (!areObjects(docs) || !docs.every((d) => typeof d.id === "string" && d.id !== "" && isTime(d.updated_at) && fits(d))) return null;
  }
  return { ...file, name: typeof file.name === "string" ? file.name : "", profile: isObject(file.profile) ? file.profile : {} } as unknown as Backup;
}

export type Restored = [kind: DocKind, doc: Workout | Routine | Gym | Exercise | Measurement];

/** The documents of a backup to store here: those missing, newer than the copy here, or deleted here since.
 *  `busy` is the workout in progress, which stays as it is. */
export function toRestore(backup: Backup, here: Documents, now: string, busy: string | null = null): Restored[] {
  const pick = <T extends Workout | Routine | Gym | Exercise | Measurement>(kind: DocKind, docs: T[], known: Map<string, T>): Restored[] =>
    docs.flatMap((doc): Restored[] => {
      const own = known.get(doc.id);
      if (!own) return [[kind, doc]];
      // With a newer date, or a server would keep it deleted.
      if (own.deleted_at) return [[kind, { ...doc, updated_at: now }]];
      return Date.parse(doc.updated_at!) > Date.parse(own.updated_at ?? "") ? [[kind, doc]] : [];
    });
  return [
    ...pick("exercise", backup.exercises, here.exercises),
    ...pick("gym", backup.gyms.map(({ group_ids: _, ...gym }) => gym), here.gyms),
    ...pick("routine", backup.routines, here.routines),
    ...pick("workout", backup.workouts.filter((w) => w.id !== busy), here.workouts),
    ...pick("measurement", backup.measurements ?? [], here.measurements),
  ];
}

const REMIND_WORKOUTS = 3;
const REMIND_MS = 7 * 86_400_000;

/** Whether to remind of the backup: some workouts are in no file, and the first of them for a week. */
export function backupDue(workouts: Iterable<Workout>, lastAt: number | null, now: number): boolean {
  const ends = [...workouts].filter((w) => w.ended_at && !w.deleted_at).map((w) => Date.parse(w.ended_at!));
  const since = ends.filter((end) => end > (lastAt ?? 0));
  return since.length >= REMIND_WORKOUTS && now - Math.min(...since) > REMIND_MS;
}

/** What the app may add by itself, with nobody choosing a file: what was deleted here stays deleted, a gym known here keeps its
 *  sharing, and someone else's gym is left alone. */
export function toAdd(backup: Backup, here: Documents, now: string, busy: string | null, userId: string | undefined): Restored[] {
  const known: Record<string, Map<string, { deleted_at?: string | null }>> = { workout: here.workouts, routine: here.routines, gym: here.gyms, exercise: here.exercises, measurement: here.measurements };
  return toRestore(backup, here, now, busy).flatMap(([kind, doc]): Restored[] => {
    if (known[kind]?.get(doc.id)?.deleted_at) return [];
    const gym = kind === "gym" ? here.gyms.get(doc.id) : undefined;
    if (!gym) return [[kind, doc]];
    return gym.owner_user_id === undefined || gym.owner_user_id === userId ? [[kind, { ...(doc as Gym), shared: gym.shared }]] : [];
  });
}
