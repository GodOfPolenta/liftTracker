// SPDX-License-Identifier: AGPL-3.0-or-later
// Routines prepared for the watch, and a workout started and finished there (docs/watch-protocol.md, ADR 0041). Pure functions.

import { expectedS, roundedS } from "./estimate";
import { capital, minutes, nearDay, pastDay } from "./format";
import { translate } from "./i18n";
import { nowIso, uuidv7 } from "./ids";
import type { MessageKey } from "./messages";
import { finished, lastOf, routinesInTurn, turnOf } from "./plan";
import type { Routine, Workout, WorkoutExercise } from "./types";
import { shownWorkout, type SnapshotContext, type WatchEvent } from "./watch";
import { finishWorkout, lastCompleted, setsInOrder, startWorkout, type StartOptions } from "./workout";

/** Today and the next days: after that the order says less than it costs. */
const DAYS = 7;
const MOST = 30;
/** How many lists are kept while no watch says which one it holds. */
const LISTS = 20;
/** A workout nobody touched for so long was forgotten: it ended with its last set. */
export const FORGOTTEN_MS = 3 * 3_600_000;

export interface PrepareContext extends Omit<SnapshotContext, "acks"> {
  routines: Iterable<Routine>;
  workouts: Iterable<Workout>;
  start: Pick<StartOptions, "defaultRestS" | "loadsFor" | "stepKg" | "timeZone">;
}

export interface Prepared {
  made: number;
  workouts: Workout[];
}

function localDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Every routine as the workout it would be now: the message for the watch, and the workouts kept here.
 * `after`: when the list before was made; the new one counts as later also with the clock set back. */
export function prepareRoutines(c: PrepareContext, now = Date.now(), after = 0): { message: object; prepared: Prepared } {
  const t = (key: MessageKey, values?: Record<string, string | number>) => translate(c.locale, key, values);
  const made = Math.max(now, after + 1);
  const done = finished(c.workouts);
  const options = { exercises: c.exercises, history: done, name: "", now, ...c.start };
  const ready = routinesInTurn(c.routines, done, now)
    .map((routine) => ({ routine, workout: startWorkout({ ...options, routine }) }))
    .filter(({ workout }) => setsInOrder(workout).length > 0)
    .slice(0, MOST);
  const about = ({ routine, workout }: (typeof ready)[number]) => {
    const n = workout.exercises.length;
    const s = expectedS(routine, done, { exercises: c.exercises, defaultRestS: c.start.defaultRestS });
    return [n === 1 ? t("routines.exercisesOne") : t("routines.exercises", { n }), ...(s ? [t("home.about", { time: minutes(roundedS(s)) })] : [])].join(", ");
  };
  const routines = ready.map(({ routine }) => routine);
  const days = Array.from({ length: DAYS }, (_, ahead) => {
    const today = new Date(now);
    // Today as it is now, the other days from their first minute.
    const at = ahead === 0 ? today : new Date(today.getFullYear(), today.getMonth(), today.getDate() + ahead, 0, 1);
    const line = (routine: Routine, first: boolean) => {
      const { why, day } = turnOf(routine, done, at.getTime());
      if (why === "today") return t("home.today");
      if (why === "missed") return t("home.missed", { day: nearDay(day!, c.locale, at) });
      if (why === "planned") return t("home.planned", { day: nearDay(day!, c.locale, at) });
      if (routine.content.once) return capital(t("routines.once"));
      if (first) return t("home.next");
      const last = lastOf(routine, done);
      return last ? t("home.last", { day: pastDay(last.started_at, c.locale, at) }) : t("home.never");
    };
    return [localDate(at), routinesInTurn(routines, done, at.getTime()).map((r, i) => [routines.indexOf(r), line(r, i === 0)])] as const;
  });
  return {
    message: {
      schema: "lifttracker.watch-routines/1",
      made_ms: made,
      routines: ready.map((r) => ({ about: about(r), workout: shownWorkout(r.workout, c) })),
      days: Object.fromEntries(days),
    },
    prepared: { made, workouts: ready.map(({ workout }) => workout) },
  };
}

const NEW_EACH_TIME = new Set(["id", "made", "made_ms", "started_at", "updated_at"]);

/** What a list says and what its workouts hold, without what is new each time: two with the same are the same list. */
export function contentOf(list: { message: object; prepared: Prepared }): string {
  return JSON.stringify(list, (key, value: unknown) => (NEW_EACH_TIME.has(key) ? undefined : value));
}

/** The lists a workout may still be started from: those the watches hold and the later ones. */
export function keptLists(lists: Prepared[], held: Record<string, number>): Prepared[] {
  const oldest = Math.min(...Object.values(held));
  const sorted = [...lists].sort((a, b) => a.made - b.made);
  const kept = sorted.filter((l) => !Number.isFinite(oldest) || l.made >= oldest);
  const recent = new Set(kept.slice(-LISTS));
  return kept.filter((l) => recent.has(l) || Object.values(held).includes(l.made));
}

/** The workout a `begin` starts; null when what it was prepared from is not here any more. */
export function begunWorkout(event: WatchEvent, lists: Prepared[], now = Date.now()): Workout | null {
  const from = lists.flatMap((l) => l.workouts).find((w) => w.id === event.from);
  const order = from ? setsInOrder(from).map(({ set }) => set.id) : [];
  // One set may be several entries on the watch, told apart after a colon.
  const news = [...new Set(event.sets?.map((id) => id.split(":")[0]!))];
  if (!from || order.length !== news.length) return null;
  const at = Math.min(event.at_ms, now);
  const ids = new Map(order.map((id, i) => [id, news[i]!]));
  const exercises = from.exercises.map((e, i): WorkoutExercise => ({ ...e, id: uuidv7(at + i), sets: e.sets.map((s) => ({ ...s, id: ids.get(s.id)! })) }));
  return { ...from, id: event.workout, started_at: nowIso(at), updated_at: nowIso(now), exercises };
}

/** Finished at `at`, or with its last set when that was long before; null when no set was done. */
export function endedWorkout(w: Workout, at: number, nameOf?: (e: WorkoutExercise) => string, endedAt: string | null = null, now = Date.now()): Workout | null {
  const last = lastCompleted(w)?.set.ended_at;
  if (!last && !w.exercises.some((e) => e.sets.some((s) => s.completed))) return null;
  const lastMs = last ? Date.parse(last) : Date.parse(w.started_at);
  const end = Math.max(lastMs, Math.min(at, now));
  return { ...finishWorkout(w, end - lastMs > FORGOTTEN_MS ? lastMs : end, endedAt, nameOf), updated_at: nowIso(now) };
}
