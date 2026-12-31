// SPDX-License-Identifier: AGPL-3.0-or-later
// Connects the store with the watch: through the app around the page (docs/app-host.md), and for a Garmin watch
// through the server (docs/garmin.md).

import { request } from "./api";
import { figureModel, type Named, watchIcon } from "./art";
import { reportEvent } from "./events";
import { gymInUse } from "./gyms";
import { addHeart, parseWatchHeart, type WatchHeart } from "./heart";
import { host, reportRest } from "./host";
import { pickLocale } from "./i18n";
import { idb } from "./idb";
import { SERVER } from "./local";
import { type Answer, Mailbox } from "./mailbox";
import { other } from "./other";
import { platformOf } from "./pairing";
import { loadsFor } from "./plates";
import { finished } from "./plan";
import { loggedName, nameLocale } from "./search";
import { closeReopened, discardLocalWorkout, getState, save, setActiveWorkout, type State, subscribe } from "./store";
import { closeRecording, recordedIn } from "./treadmill";
import type { Workout } from "./types";
import { unitsOf } from "./units";
import { gearOf } from "./versions";
import { type Acks, applyWatchEvent, parseWatchEvents, restoreFinished, storedLoads, type WatchEvent, watchSnapshot } from "./watch";
import { begunWorkout, contentOf, endedWorkout, keptLists, type Prepared, prepareRoutines } from "./watch-routines";

let acks: Acks = {};
let heartAcks: Acks = {};
/** The last workout in progress as it was before it was finished. */
let unfinished: Workout | null = null;
let seen: { state: State; active: Workout | undefined; acks: Acks; heartAcks: Acks; recording: string | null; since: number | null } | null = null;
let published = "";
/** The set being recorded on a machine, asked only when it may have changed. */
let recording: string | null = null;
let recordingSince: number | null = null;
let started = false;
let mailbox: Mailbox | null = null;

/** Later than this, an event for the home automations would only confuse them. */
const EVENT_MS = 10 * 60_000;
const PREPARE_AFTER_MS = 2_000;
/** The routines given to the watch, and what a workout started there is made from. */
interface Given {
  lists: Prepared[];
  /** Per watch, `made` of the list it holds. */
  held: Record<string, number>;
  /** The latest message, and what it says. */
  json: string;
  content: string;
}
let given: Given = { lists: [], held: {}, json: "", content: "" };
let handed = "";
/** What the workouts just begun on a Garmin watch were made from, when another page prepared them. */
let borrowed: Workout[] = [];
/** Begun on a watch and closed at once because another one goes on: as they were, for the sets still on their way. */
const late = new Map<string, Workout>();
let preparing: ReturnType<typeof setTimeout> | null = null;
/** What the last list was made from, and on which day. */
let preparedFrom: unknown[] = [];
/** The workout in progress that was started on a watch. */
let begun: { workout: string; watch: string } | null = null;

function active(state: State): Workout | undefined {
  return state.activeWorkoutId ? state.workouts.get(state.activeWorkoutId) : undefined;
}

/** What a workout looks like on the watch, whichever it is. */
function contextOf(state: State) {
  const locale = pickLocale(state.profile.locale, navigator.languages);
  return {
    exercises: state.exercises,
    gym: gymInUse(state),
    locale,
    naming: nameLocale(state.profile, locale),
    units: unitsOf(state.profile, locale),
    beep: state.profile.rest_beep_watch,
    pushSpeed: state.profile.push_speed,
    icon: (e: Named) => watchIcon(e, gearOf(state.profile, e) === "gym", figureModel(state.profile) === "woman"),
  };
}

function keepGiven(next: Given): void {
  given = next;
  void idb.set("kv", "watchRoutines", next).catch(() => undefined);
}

function routinesWanted(): boolean {
  return Boolean(host()?.watchRoutines || mailbox?.wantsRoutines);
}

/** Makes the routines for the watch again when something they are made from has changed. */
function prepareLater(): void {
  const state = getState();
  if (!routinesWanted() || active(state) || preparing) return;
  const from = [state.routines, state.workouts, state.exercises, state.gyms, state.profile, new Date().toDateString()];
  if (from.every((x, i) => x === preparedFrom[i])) return;
  preparing = setTimeout(() => {
    preparing = null;
    prepareNow();
  }, PREPARE_AFTER_MS);
}

function prepareNow(): void {
  const state = getState();
  // During a workout they would change with every set: at its end they are made once.
  if (active(state)) return;
  preparedFrom = [state.routines, state.workouts, state.exercises, state.gyms, state.profile, new Date().toDateString()];
  try {
    const { message, prepared } = prepareRoutines({
      ...contextOf(state),
      routines: state.routines.values(),
      workouts: state.workouts.values(),
      start: {
        defaultRestS: state.profile.default_rest_s,
        loadsFor: (e) => loadsFor(gymInUse(state), e),
        stepKg: unitsOf(state.profile, "en").stepKg,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    }, Date.now(), Math.max(0, ...given.lists.map((l) => l.made), ...Object.values(given.held)));
    // Also a new list after every workout: with it the watch forgets which routines were started since.
    const latest = finished(state.workouts.values()).at(0)?.id ?? "";
    const content = latest + contentOf({ message, prepared });
    if (content !== given.content) {
      keepGiven({ ...given, lists: keptLists([...given.lists, prepared], given.held), json: JSON.stringify(message), content });
    }
    if (given.json === handed) return;
    handed = given.json;
    host()?.watchRoutines?.(given.json);
    const { lists, json } = given;
    const list = lists.at(-1);
    if (list) mailbox?.offerRoutines(list.made, () => ({ list: JSON.parse(json) as object, workouts: list.workouts }));
  } catch {
    // The watch keeps the routines it has.
  }
}

function update(): void {
  const state = getState();
  prepareLater();
  const workout = active(state);
  if (workout && !workout.ended_at) unfinished = workout;
  else if (seen?.active && !workout) void idb.set("kv", "watchUnfinished", unfinished).catch(() => undefined);
  const same =
    seen &&
    seen.active === workout &&
    seen.acks === acks &&
    seen.heartAcks === heartAcks &&
    seen.recording === recording &&
    seen.since === recordingSince &&
    seen.state.gyms === state.gyms &&
    seen.state.exercises === state.exercises &&
    seen.state.reopened === state.reopened &&
    seen.state.profile === state.profile;
  seen = { state, active: workout, acks, heartAcks, recording, since: recordingSince };
  if (same) return;
  const json = JSON.stringify(
    watchSnapshot(workout, {
      ...contextOf(state),
      acks,
      heartAcks,
      recording,
      recordingSince,
      canEnd: workout !== undefined && state.reopened?.id !== workout.id,
      begunOn: begun && begun.workout === workout?.id ? begun.watch : null,
    }),
  );
  if (json === published) return;
  published = json;
  try {
    host()?.watchPublish?.(json);
  } catch {
    // The workout goes on without the watch.
  }
  mailbox?.offer(workout && !workout.ended_at ? workout.id : null, json);
}

/** The app says that the set being recorded on a machine may be another. */
export function recordingChanged(): void {
  if (!started) return;
  askRecording();
  update();
}

function askRecording(): void {
  const id = getState().activeWorkoutId;
  const session = id ? recordedIn(id) : null;
  recording = session?.set ?? null;
  recordingSince = session?.since ?? null;
}

/** The watch has not seen the acknowledgement yet: sends it again. */
function repeat(): void {
  published = "";
  seen = null;
  update();
}

function receiveHeart(message: WatchHeart): void {
  const last = message.samples.at(-1)![0];
  const done = heartAcks[message.watch] ?? 0;
  if (last <= done) return repeat();
  const state = getState();
  const workout = state.workouts.get(message.workout);
  // The workout first, then the acknowledgement. A workout that is gone needs no samples.
  if (workout && !workout.deleted_at) {
    const next = addHeart(workout, message.samples.filter(([t]) => t > done));
    if (next !== workout) save("workout", next, { local: workout.id === state.activeWorkoutId });
  }
  heartAcks = { ...heartAcks, [message.watch]: last };
  void idb.set("kv", "watchHeartAcks", heartAcks).catch(() => undefined);
  update();
}

function receive(json: string): void {
  // At least once a minute: an app that does not call `changed` when a session starts is heard too.
  askRecording();
  const heart = parseWatchHeart(json);
  if (heart) return receiveHeart(heart);
  const message = parseWatchEvents(json);
  if (!message) return;
  const done = acks[message.watch] ?? 0;
  const events = message.events.filter((e) => e.seq > done).sort((a, b) => a.seq - b.seq);
  // The workout first, then the acknowledgement: stopped in between, the events come again and change nothing.
  apply(events, message.watch);
  // After the events: they may start from a list older than the one the watch holds now.
  if (message.routines !== null && given.held[message.watch] !== message.routines) {
    const held = { ...given.held, [message.watch]: message.routines };
    keepGiven({ ...given, held, lists: keptLists(given.lists, held) });
  }
  if (events.length === 0) {
    // Without events it only said which routines it holds.
    if (message.events.length > 0) repeat();
    return;
  }
  acks = { ...acks, [message.watch]: events.at(-1)!.seq };
  void idb.set("kv", "watchAcks", acks).catch(() => undefined);
  update();
}

/** In the order they happened, those of the same workout together. */
function apply(events: WatchEvent[], watch: string): void {
  for (let i = 0; i < events.length; ) {
    const event = events[i]!;
    if (event.type === "begin") begin(event, watch);
    else if (event.type === "end") end(event);
    if (event.type === "begin" || event.type === "end") {
      i++;
      continue;
    }
    let next = i + 1;
    while (events[next]?.workout === event.workout && events[next]!.type !== "begin" && events[next]!.type !== "end") next++;
    tick(event.workout, events.slice(i, next));
    i = next;
  }
  // Started on the watch before the one in progress here: it is not going on.
  for (const id of new Set(events.filter((e) => e.type === "begin").map((e) => e.workout))) {
    const w = getState().workouts.get(id);
    if (w && !w.ended_at && id !== getState().activeWorkoutId) {
      late.set(id, w);
      close(w, Infinity, true);
    }
  }
}

function tick(id: string, mine: WatchEvent[]): void {
  const usual = (exerciseId: string) => getState().exercises.get(exerciseId)?.default_load_mode ?? "total";
  const stored = storedLoads(unitsOf(getState().profile, "en"), (exerciseId) => loadsFor(gymInUse(getState()), getState().exercises.get(exerciseId)));
  const state = getState();
  const closed = late.get(id);
  if (closed) {
    const next = mine.reduce((w, e) => applyWatchEvent(w, e, usual, Date.now(), stored), closed);
    late.set(id, next);
    return close(next, Infinity, true);
  }
  const workout = state.workouts.get(id);
  if (!workout || workout.deleted_at) return;
  if (id === state.activeWorkoutId || !workout.ended_at) {
    const next = mine.reduce((w, e) => applyWatchEvent(w, e, usual, Date.now(), stored), workout);
    if (next !== workout) save("workout", next, { local: true });
  } else if (unfinished?.id === id) {
    const next = restoreFinished(workout, unfinished, mine, usual, Date.now(), stored);
    if (next !== workout) save("workout", next);
    // The second side of a set may come later than the first.
    unfinished = mine.reduce((w, e) => applyWatchEvent(w, e, usual, Date.now(), stored), unfinished);
  }
}

function begin(event: WatchEvent, watch: string): void {
  const state = getState();
  if (state.workouts.has(event.workout)) return;
  const workout = begunWorkout(event, [...given.lists, { made: 0, workouts: borrowed }]);
  if (!workout) return;
  const before = active(state);
  // The one started last goes on.
  const goesOn = !before || before.started_at <= workout.started_at;
  if (before && goesOn) close(before, Infinity, true);
  save("workout", workout, { local: true });
  if (!goesOn) return;
  begun = { workout: workout.id, watch };
  void idb.set("kv", "watchBegun", begun).catch(() => undefined);
  setActiveWorkout(workout.id);
  if (Date.now() - event.at_ms < EVENT_MS) reportEvent(state.token, "workout.started");
}

function end(event: WatchEvent): void {
  const state = getState();
  const closed = late.get(event.workout);
  if (closed) return close(closed, event.at_ms, false);
  const workout = state.workouts.get(event.workout);
  if (!workout || workout.ended_at || workout.deleted_at || state.reopened?.id === workout.id) return;
  const wasActive = workout.id === state.activeWorkoutId;
  close(workout, event.at_ms, false);
  if (wasActive && Date.now() - event.at_ms < EVENT_MS) reportEvent(state.token, "workout.ended");
}

/** Finishes a workout with the sets done, or throws it away without any. `atLastSet`: another one takes its place. */
function close(w: Workout, at: number, atLastSet: boolean): void {
  const state = getState();
  const reopened = state.reopened?.id === w.id ? state.reopened : null;
  const recorded = w.id === state.activeWorkoutId ? closeRecording(w) : w;
  const naming = contextOf(state).naming;
  const last = Math.max(Date.parse(w.started_at), ...recorded.exercises.flatMap((e) => e.sets.map((s) => (s.completed && s.ended_at ? Date.parse(s.ended_at) : 0))));
  const done = endedWorkout(recorded, atLastSet ? last : at, (e) => loggedName(e.exercise, state.exercises, naming), reopened?.ended_at);
  if (w.id === state.activeWorkoutId) reportRest(null);
  if (!done) return discardLocalWorkout(w.id);
  if (reopened) closeReopened();
  save("workout", done);
  if (w.id === state.activeWorkoutId) setActiveWorkout(null);
}

/** A Garmin watch can be connected to the server; with the Android app it has a nearer way (docs/garmin.md). */
export function garminThroughServer(): boolean {
  return SERVER && !(host() && platformOf(navigator.userAgent, navigator.maxTouchPoints) === "android");
}

function onServer(): Mailbox {
  const begun = garminThroughServer() && platformOf(navigator.userAgent, navigator.maxTouchPoints) !== "other";
  const box = new Mailbox({
    begun,
    call: (method, workout, snapshot) =>
      request<Answer>(getState().token, method, `/api/v1/watch-workout/${workout ?? "none"}${begun ? "?begun=true" : ""}`, snapshot && JSON.parse(snapshot), {}, 15_000).then((r) => r.body),
    receive: (message, prepared) => {
      borrowed = prepared;
      receive(message);
      borrowed = [];
    },
    wanted: prepareLater,
    give: (body) => request(getState().token, "PUT", "/api/v1/watch-routines", body, {}, 15_000),
    visible: () => document.visibilityState === "visible" && getState().token !== null,
    now: Date.now,
    later: (run, ms) => {
      const id = setTimeout(run, ms);
      return () => clearTimeout(id);
    },
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") box.back();
  });
  return box;
}

/** Call once, after the store is loaded. */
export async function startWatch(): Promise<void> {
  const server = SERVER && !other();
  if (!host()?.watchPublish && !server) return;
  // Without what is stored a workout started on the watch cannot be made, and an acknowledgement would delete it there.
  if (getState().unreadable) return;
  try {
    given = (await idb.get<Given>("kv", "watchRoutines")) ?? given;
    begun = (await idb.get<typeof begun>("kv", "watchBegun")) ?? null;
    acks = (await idb.get<Acks>("kv", "watchAcks")) ?? {};
    heartAcks = (await idb.get<Acks>("kv", "watchHeartAcks")) ?? {};
    unfinished = (await idb.get<Workout | null>("kv", "watchUnfinished")) ?? null;
  } catch {
    return;
  }
  (globalThis as { LiftTrackerWatch?: object }).LiftTrackerWatch = { receive };
  started = true;
  if (server) mailbox = onServer();
  if (unfinished && !active(getState())) mailbox?.follow(unfinished.id);
  askRecording();
  subscribe(update);
  // Opened again on another day, the routines are in another order.
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && prepareLater());
  update();
}
