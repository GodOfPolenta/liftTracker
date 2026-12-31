// SPDX-License-Identifier: AGPL-3.0-or-later
// A routine that goes from one person to another: to a friend through the server, to anyone in a link or QR code
// (docs/shared-routine.md). What arrives was written by someone else: every value is read again by `cleanShared`.

import { capped } from "./flate";
import { fromBlocks, blocksOf, keep } from "./groups";
import { nowIso, uuidv7 } from "./ids";
import { assisted, lowered, ownLoads } from "./ownloads";
import { type Level, qrVersion } from "./qr";
import type { Exercise, LoadMode, Routine, RoutineContent, RoutineExercise, RoutineSet, SetType, TrackingType, Workout } from "./types";

/** The public page that reads links: the app without a server, the same for everyone. */
export const PUBLIC_APP = "https://polentalabs.github.io/liftTracker/app/";
export const ROUTINE_PATH = "/routine/";

export const MAX_EXERCISES = 60;
const MAX_SETS = 30;
export const MAX_NAME = 120;
export const MAX_MESSAGE = 500;
const MAX_NOTE = 2000;
/** Characters of a link, and what they may become once unpacked. */
const MAX_DATA = 60_000;
const MAX_UNPACKED = 200_000;

/** An exercise that is not in the catalog, as it travels: without whose it is. */
export type OwnExercise = Pick<Exercise, "name_en" | "name_it" | "tracking_type" | "default_load_mode" | "equipment_kinds" | "primary_muscles" | "secondary_muscles" | "category">;

export interface Shared {
  name: string;
  /** Who sends it, as they are called; the server says it for a friend. */
  from: string | null;
  message: string | null;
  /** The gym to train in, with the loads it can make for each exercise by position; empty when unknown. */
  gym: { name: string; loads: number[][] } | null;
  content: RoutineContent;
  /** Exercises of `content` that are not in the catalog, by the id used there. */
  own: Map<string, OwnExercise>;
  /** Exercises left out because this app does not know them. */
  unknown: number;
}

const TYPES: SetType[] = ["normal", "warmup", "drop", "failure"];
const TRACKING: TrackingType[] = ["weight_reps", "reps_only", "duration", "distance", "weight_duration", "weight_distance"];
const MODES: LoadMode[] = ["total", "per_hand", "per_side"];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** One line or more, without the characters that hide or turn around what is written. */
export function text(v: unknown, max: number): string {
  // As `clean` of the server, where orders for an assistant could hide.
  return typeof v === "string" ? v.replace(/(?!\n)[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}\u{e0100}-\u{e01ef}]/gu, "").trim().slice(0, max) : "";
}
export const line = (v: unknown, max: number) => text(v, max * 2).replace(/\s+/g, " ").slice(0, max);
const number = (v: unknown, max: number, whole = true): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? (whole ? Math.round(v) : v) : null;
const words = (v: unknown) => list(v).filter((x): x is string => typeof x === "string" && /^[a-z][a-z_ ]{0,39}$/.test(x)).slice(0, 12);

function cleanSet(v: unknown, guessed: boolean): RoutineSet | null {
  if (!isObject(v)) return null;
  const type = TYPES.find((x) => x === v.set_type);
  if (!type) return null;
  const [low, high] = [number(v.reps_min, 1000), number(v.reps_max, 1000)];
  const out: RoutineSet = { set_type: type, reps_min: low ?? high, reps_max: high ?? low, load_kg: null, load_mode: null };
  const load = guessed && type !== "warmup" ? number(v.load_kg, 1000, false) : null;
  if (load) Object.assign(out, { load_kg: load, load_mode: MODES.find((x) => x === v.load_mode) ?? null });
  if (out.reps_min! > out.reps_max!) [out.reps_min, out.reps_max] = [out.reps_max, out.reps_min];
  const more = { duration_s: number(v.duration_s, 86_400), distance_m: number(v.distance_m, 1_000_000, false), rir: number(v.rir, 10), rest_s: number(v.rest_s, 3600) };
  for (const [key, value] of Object.entries(more)) if (value !== null) Object.assign(out, { [key]: value });
  return out;
}

export function cleanOwn(v: unknown): OwnExercise | null {
  if (!isObject(v)) return null;
  const name = line(v.name_en, MAX_NAME) || line(v.name_it, MAX_NAME);
  if (!name) return null;
  return {
    name_en: name,
    name_it: line(v.name_it, MAX_NAME) || null,
    tracking_type: TRACKING.find((x) => x === v.tracking_type) ?? "weight_reps",
    default_load_mode: MODES.find((x) => x === v.default_load_mode) ?? "total",
    equipment_kinds: words(v.equipment_kinds),
    primary_muscles: words(v.primary_muscles),
    secondary_muscles: words(v.secondary_muscles),
    category: words([v.category])[0] ?? "strength",
  };
}

/** Reads what someone sent; null when there is no routine in it. Fixed days are never taken, and of the loads only
 *  those that the sender's assistant estimated for whoever receives it. */
export function cleanShared(v: unknown, exercises: Map<string, Exercise>): Shared | null {
  if (!isObject(v) || !isObject(v.content)) return null;
  const own = new Map<string, OwnExercise>();
  const given = new Map<string, OwnExercise>();
  for (const e of list(v.exercises).slice(0, MAX_EXERCISES)) {
    const clean = cleanOwn(e);
    if (clean && isObject(e) && typeof e.id === "string") given.set(e.id.toLowerCase(), clean);
  }
  const gym = isObject(v.gym) && line(v.gym.name, MAX_NAME) ? v.gym : null;
  const lists = gym ? list(gym.loads).slice(0, MAX_EXERCISES) : [];
  const loads: number[][] = [];
  const items: RoutineExercise[] = [];
  let unknown = 0;
  list(v.content.exercises)
    .slice(0, MAX_EXERCISES)
    .forEach((e, index) => {
      if (!isObject(e) || typeof e.exercise_id !== "string") return void unknown++;
      const id = e.exercise_id.toLowerCase();
      const mine = given.get(id);
      const builtin = exercises.get(id)?.source === "builtin";
      const sets = list(e.sets).slice(0, MAX_SETS).flatMap((s) => cleanSet(s, e.estimated === true) ?? []);
      if (!mine && !builtin) return void unknown++;
      if (!builtin && mine) own.set(id, mine);
      const rest = number(e.rest_s, 3600);
      items.push({ key: `e${items.length + 1}`, exercise_id: id, superset_group: number(e.superset_group, 1000), ...(rest !== null && { rest_s: rest }), notes: text(e.notes, MAX_NOTE), sets, ...(sets.some((s) => s.load_kg != null) && { estimated: true }) });
      loads.push(list(lists[index]).filter((x): x is number => number(x, 2000, false) !== null).slice(0, MAX_LOADS).sort((a, b) => a - b));
    });
  const name = line(v.name, MAX_NAME);
  if (!name || items.length === 0) return null;
  return {
    name,
    from: line(v.from, 60) || null,
    message: text(v.message, MAX_MESSAGE) || null,
    gym: gym && { name: line(gym.name, MAX_NAME), loads },
    content: { notes: text(v.content.notes, MAX_NOTE), exercises: fromBlocks(blocksOf(items)) },
    own,
    unknown,
  };
}

const MAX_LOADS = 300;

/** What of a routine goes to someone else: never the loads, the week days or that it was for one workout. `forThem`: it was
 *  written for that person, and the estimated loads are theirs. */
export function toShare(routine: Pick<Routine, "name" | "content">, exercises: Map<string, Exercise>, notes: boolean, forThem = false): { name: string; content: RoutineContent; exercises: (OwnExercise & { id: string })[] } {
  const items = keep(routine.content.exercises, (e) => exercises.has(e.exercise_id));
  const own = new Map<string, OwnExercise & { id: string }>();
  for (const { exercise_id: id } of items) {
    const e = exercises.get(id)!;
    if (e.source !== "builtin") own.set(id, { id, ...cleanOwn(e)! });
  }
  return {
    name: line(routine.name, MAX_NAME),
    content: {
      notes: notes ? text(routine.content.notes, MAX_NOTE) : "",
      exercises: items.map((e) => ({
        key: e.key,
        exercise_id: e.exercise_id,
        superset_group: e.superset_group ?? null,
        ...(e.rest_s != null && { rest_s: e.rest_s }),
        notes: notes ? text(e.notes, MAX_NOTE) : "",
        ...(forThem && e.estimated && { estimated: true }),
        // Built again from what is known: nothing may go along that the person was not shown.
        sets: e.sets.flatMap((s) => cleanSet(s, forThem && e.estimated === true) ?? []),
      })),
    },
    exercises: [...own.values()],
  };
}

export const hasNotes = (content: RoutineContent): boolean => Boolean(content.notes?.trim()) || content.exercises.some((e) => e.notes?.trim());

// The short form for links and QR codes: lists in place of objects, equal sets counted, what is missing at the end left out.

const SHORT = 8;
const trimmed = (values: unknown[]): unknown[] => {
  let end = values.length;
  while (end > 0 && (values[end - 1] === null || values[end - 1] === undefined || values[end - 1] === "")) end--;
  return values.slice(0, end).map((v) => v ?? null);
};

function short(doc: ReturnType<typeof toShare>, from: string | null): unknown[] {
  const own = doc.exercises.map((e) => e.id);
  const sets = (all: RoutineSet[]) => {
    const out: unknown[][] = [];
    for (const s of all) {
      const next = trimmed([1, TYPES.indexOf(s.set_type), s.reps_min, s.reps_max === s.reps_min ? null : s.reps_max, s.duration_s, s.distance_m, s.rir, s.rest_s]);
      const last = out.at(-1);
      if (last && JSON.stringify(last.slice(1)) === JSON.stringify(next.slice(1))) (last[0] as number)++;
      else out.push(next);
    }
    return out;
  };
  return trimmed([
    1,
    doc.name,
    from,
    doc.content.exercises.map((e) => trimmed([own.includes(e.exercise_id) ? own.indexOf(e.exercise_id) : e.exercise_id.slice(0, SHORT), sets(e.sets), e.rest_s, e.superset_group, e.notes])),
    doc.exercises.map((e) => trimmed([e.name_en, TRACKING.indexOf(e.tracking_type), MODES.indexOf(e.default_load_mode), e.primary_muscles, e.secondary_muscles, e.equipment_kinds, e.name_it, e.category])),
    doc.content.notes,
  ]);
}

function long(v: unknown, exercises: Map<string, Exercise>): unknown {
  const all = list(v);
  if (all[0] !== 1) return null;
  const [, name, from, items, own, notes] = all;
  const ids = new Map([...exercises.values()].filter((e) => e.source === "builtin").map((e) => [e.id.slice(0, SHORT), e.id]));
  return {
    name,
    from,
    exercises: list(own).map((o, i) => {
      const [name_en, tracking, mode, primary_muscles, secondary_muscles, equipment_kinds, name_it, category] = list(o);
      return { id: `own${i}`, name_en, name_it, tracking_type: TRACKING[tracking as number], default_load_mode: MODES[mode as number], primary_muscles, secondary_muscles, equipment_kinds, category };
    }),
    content: {
      notes,
      exercises: list(items).slice(0, MAX_EXERCISES).map((item) => {
        const [id, sets, rest_s, superset_group, notes] = list(item);
        return {
          exercise_id: typeof id === "number" ? `own${id}` : (ids.get(String(id)) ?? ""),
          rest_s,
          superset_group,
          notes,
          sets: list(sets).slice(0, MAX_SETS).flatMap((s) => {
            const [times, type, reps_min, reps_max, duration_s, distance_m, rir, rest_s] = list(s);
            const set = { set_type: TYPES[type as number], reps_min, reps_max: reps_max ?? reps_min, duration_s, distance_m, rir, rest_s };
            return Array<typeof set>(number(times, MAX_SETS) ?? 0).fill(set);
          }),
        };
      }),
    },
  };
}

/** Digits for 0 to 12 bytes: a QR code holds digits in much less room than letters. */
const DIGITS = [0, 3, 5, 8, 10, 13, 15, 17, 20, 22, 25, 27, 29];

export function toDigits(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 12) {
    const part = bytes.subarray(i, i + 12);
    out += part.reduce((n, b) => n * 256n + BigInt(b), 0n).toString().padStart(DIGITS[part.length]!, "0");
  }
  return out;
}

export function fromDigits(digits: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < digits.length; i += 29) {
    const part = digits.slice(i, i + 29);
    const size = DIGITS.indexOf(part.length);
    let n = BigInt(part);
    if (size <= 0 || n >> BigInt(size * 8)) throw new Error("not a routine");
    const bytes = Array<number>(size);
    for (let k = size - 1; k >= 0; k--, n >>= 8n) bytes[k] = Number(n & 255n);
    out.push(...bytes);
  }
  return Uint8Array.from(out);
}

export const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const fromBase64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export interface Packed {
  /** For a link, short in letters. */
  link: string;
  /** For a QR code: what is before the digits, and the digits. */
  before: string;
  digits: string;
}

export async function pack(doc: ReturnType<typeof toShare>, from: string | null): Promise<Packed> {
  const bytes = await capped(new CompressionStream("deflate-raw"), new TextEncoder().encode(JSON.stringify(short(doc, from))), Infinity);
  const before = `${PUBLIC_APP}#${ROUTINE_PATH}`;
  return { link: `${before}z${toBase64(bytes)}`, before, digits: toDigits(bytes) };
}

/** The same data in the letters of a link, which are fewer: a phone app is opened with an address. */
export const inLetters = (data: string): string => (/^\d+$/.test(data) ? `z${toBase64(fromDigits(data))}` : data);

/** The data in a link, or the data alone; null when there are none. */
export function dataOf(pasted: string): string | null {
  const found = /(?:#?\/routine\/|routine[?/#])?(z[A-Za-z0-9_-]+|\d{8,})\s*$/.exec(pasted.trim());
  return found && found[1]!.length <= MAX_DATA ? found[1]! : null;
}

/** Null for a link cut in half, made by a newer app, or that holds something else. */
export async function unpack(data: string, exercises: Map<string, Exercise>): Promise<Shared | null> {
  try {
    if (data.length > MAX_DATA) return null;
    const bytes = data.startsWith("z") ? fromBase64(data.slice(1)) : /^\d+$/.test(data) ? fromDigits(data) : null;
    if (!bytes) return null;
    const raw = await capped(new DecompressionStream("deflate-raw"), bytes, MAX_UNPACKED);
    return cleanShared(long(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)), exercises), exercises);
  } catch {
    return null;
  }
}

/** A catalog with the exercises that come with the routine, to show it before it is kept. */
export function withOwn(shared: Pick<Shared, "own">, exercises: Map<string, Exercise>): Map<string, Exercise> {
  if (shared.own.size === 0) return exercises;
  return new Map([...exercises, ...[...shared.own].map(([id, e]) => [id, { ...e, id, source: "custom" } as Exercise] as const)]);
}

export interface Fitted {
  content: RoutineContent;
  /** Exercises with a load that this person has never done. */
  missing: string[];
}

/** The routine with the loads of who receives it. */
export function fitted(shared: Pick<Shared, "content" | "gym">, o: { exercises: Map<string, Exercise>; workouts: Iterable<Workout>; loadsFor: (e: Exercise) => number[]; stepFor: (e: Exercise) => number; now?: number }): Fitted {
  const gym = shared.gym;
  const place = new Map(shared.content.exercises.map((e, i) => [e.key, i]));
  const loadsFor = (e: Exercise, key: string) => {
    const there = gym?.loads[place.get(key)!];
    return there?.length ? there : o.loadsFor(e);
  };
  const { content, missing } = ownLoads(shared.content, { ...o, loadsFor });
  // One's own history says more than a guess: the estimated loads are only for what was never done.
  const guessed = new Set<string>();
  const exercises = content.exercises.map((item, i) => {
    const came = shared.content.exercises[i]!;
    const exercise = o.exercises.get(item.exercise_id);
    if (!came.estimated || !exercise || !missing.includes(item.exercise_id)) return item;
    guessed.add(item.exercise_id);
    const sets = came.sets.map((s): RoutineSet => {
      const loads = (s.load_mode ?? exercise.default_load_mode) === exercise.default_load_mode ? loadsFor(exercise, item.key) : [];
      const step = o.stepFor(exercise);
      // The number of a machine that helps is the help: less of it is harder.
      const load = s.load_kg == null ? null : assisted(exercise) ? (loads.find((l) => l >= s.load_kg!) ?? Math.ceil(s.load_kg / step) * step) : lowered(s.load_kg, loads, step);
      return { ...s, load_kg: load, load_mode: load === null ? null : (s.load_mode ?? exercise.default_load_mode) };
    });
    return { ...item, estimated: true, sets };
  });
  return { content: { ...content, exercises }, missing: missing.filter((id) => !guessed.has(id)) };
}

const plain = (name: string | null | undefined) => (name ?? "").trim().toLowerCase();

/**
 * The documents to save: the routine, and the exercises that this person does not have yet. Theirs with the same
 * name is used in place of the one that came.
 */
export function toKeep(shared: Pick<Shared, "name" | "from" | "own" | "message" | "gym">, content: RoutineContent, exercises: Map<string, Exercise>, o: { once: boolean; received: boolean; now?: number }): { routine: Routine; exercises: Exercise[] } {
  const now = o.now ?? Date.now();
  const made: Exercise[] = [];
  const ids = new Map<string, string>();
  for (const [id, e] of shared.own) {
    const mine = [...exercises.values()].find((x) => x.source === "custom" && !x.archived && !x.deleted_at && x.tracking_type === e.tracking_type && [x.name_en, x.name_it].some((n) => n && [plain(e.name_en), plain(e.name_it)].includes(plain(n))));
    if (mine) ids.set(id, mine.id);
    else {
      const next = { ...e, id: uuidv7(now + made.length), source: "custom" as const, source_ref: null, media_ref: null, archived: false, updated_at: nowIso(now), deleted_at: null };
      made.push(next);
      ids.set(id, next.id);
    }
  }
  const { once: _, ...rest } = content;
  const routine: Routine = {
    id: uuidv7(now),
    name: shared.name,
    folder_id: null,
    position: 0,
    content: { ...rest, ...(o.once && { once: true }), exercises: content.exercises.map((e) => ({ ...e, exercise_id: ids.get(e.exercise_id) ?? e.exercise_id })) },
    comment: null,
    ...(o.received && { received: { from: shared.from, at: nowIso(now), ...(shared.message && { message: shared.message }), ...(shared.gym && { gym: shared.gym.name }) } }),
    updated_at: nowIso(now),
    deleted_at: null,
  };
  return { routine, exercises: made };
}

/** A routine from what was done in a workout, with the goals it had; exercises this app no longer knows stay out. */
export function fromWorkout(w: Workout, exercises: Map<string, Exercise>): Shared {
  const done = w.exercises.filter((e) => e.sets.some((s) => s.completed));
  const known = done.filter((e) => exercises.has(e.exercise.id));
  const items = known.map((e, i): RoutineExercise => {
    const sets = e.sets.filter((s) => s.completed);
    const rest = sets.findLast((s) => s.set_type !== "warmup")?.rest_planned_s ?? null;
    return {
      key: `e${i + 1}`,
      exercise_id: e.exercise.id,
      superset_group: e.superset_group ?? null,
      ...(rest !== null && { rest_s: rest }),
      notes: e.planned_key ? (e.notes ?? "") : "",
      sets: sets.map((s) => {
        const goal = s.planned;
        const reps = s.reps ?? null;
        return {
          set_type: s.set_type,
          reps_min: goal?.reps_min ?? goal?.reps_max ?? reps,
          reps_max: goal?.reps_max ?? goal?.reps_min ?? reps,
          load_kg: s.load_kg,
          load_mode: s.load_kg === null ? null : s.load_mode,
          ...((goal?.duration_s ?? s.duration_s) != null && { duration_s: goal?.duration_s ?? s.duration_s }),
          ...((goal?.distance_m ?? s.distance_m) != null && { distance_m: goal?.distance_m ?? s.distance_m }),
          ...(goal?.rir != null && { rir: goal.rir }),
        };
      }),
    };
  });
  return { name: w.name, from: null, message: null, gym: null, content: { notes: "", exercises: fromBlocks(blocksOf(items)) }, own: new Map(), unknown: done.length - known.length };
}

/** What is sent to a friend: with a gym, the loads it can make for each exercise, by position. */
export function toSend(doc: ReturnType<typeof toShare>, o: { message: string; gym: { name: string; loadsFor: (e: Exercise | undefined) => number[] } | null; exercises: Map<string, Exercise> }) {
  const { gym } = o;
  const loads = gym ? doc.content.exercises.map((e) => gym.loadsFor(o.exercises.get(e.exercise_id)).slice(0, MAX_LOADS).map((l) => Math.round(l * 1000) / 1000)) : [];
  const all = { ...doc, message: text(o.message, MAX_MESSAGE) || null, gym: gym && { name: line(gym.name, MAX_NAME), loads } };
  // The server refuses more than 128 KB: the gym then goes without its loads.
  return gym && JSON.stringify(all).length > 100_000 ? { ...all, gym: { name: all.gym!.name, loads: [] } } : all;
}

export interface Code {
  before: string;
  digits: string;
  level: Level;
  withoutNotes: boolean;
}

/** Up to these sizes a phone reads the code from a normal distance (docs/shared-routine.md, "QR code"). */
const EASY = 20;
const LARGEST = 27;

/** The code to show: easier to read before anything, then without the notes; null when not even so it fits. */
export function codeOf(packed: Packed, bare: Packed | null): Code | null {
  const at = (p: Packed, level: Level, most: number, withoutNotes: boolean): Code | null =>
    (qrVersion(p.before, p.digits, level) ?? Infinity) <= most ? { before: p.before, digits: p.digits, level, withoutNotes } : null;
  return at(packed, "M", EASY, false) ?? at(packed, "L", LARGEST, false) ?? (bare && (at(bare, "M", EASY, true) ?? at(bare, "L", 40, true))) ?? (bare ? null : at(packed, "L", 40, false));
}

export const wasDone = (exerciseId: string, workouts: Iterable<Workout>): boolean =>
  [...workouts].some((w) => !w.deleted_at && w.ended_at && w.exercises.some((e) => e.exercise.id === exerciseId && e.sets.some((s) => s.completed)));

/** Exercises whose load is still to be chosen: never done, and with none in the routine. */
export function toWeigh(content: RoutineContent, exercises: Map<string, Exercise>, workouts: Iterable<Workout>): string[] {
  const { missing } = ownLoads(content, { exercises, workouts, loadsFor: () => [], stepFor: () => 1 });
  return missing.filter((id) => content.exercises.some((e) => e.exercise_id === id && e.sets.every((s) => s.load_kg == null)));
}
