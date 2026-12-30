// SPDX-License-Identifier: AGPL-3.0-or-later
// Connects the store with the watch: through the app around the page (docs/app-host.md), and for a Garmin watch
// through the server (docs/garmin.md).

import { request } from "./api";
import { addHeart, parseWatchHeart, type WatchHeart } from "./heart";
import { host } from "./host";
import { pickLocale } from "./i18n";
import { idb } from "./idb";
import { SERVER } from "./local";
import { type Answer, Mailbox } from "./mailbox";
import { other } from "./other";
import { platformOf } from "./pairing";
import { loadsFor } from "./plates";
import { nameLocale } from "./search";
import { getState, save, type State, subscribe } from "./store";
import { recordingSet } from "./treadmill";
import type { Workout } from "./types";
import { unitsOf } from "./units";
import { type Acks, applyWatchEvent, parseWatchEvents, restoreFinished, storedLoads, watchSnapshot } from "./watch";

let acks: Acks = {};
let heartAcks: Acks = {};
/** The last workout in progress as it was before it was finished. */
let unfinished: Workout | null = null;
let seen: { state: State; active: Workout | undefined; acks: Acks; heartAcks: Acks; recording: string | null } | null = null;
let published = "";
/** The set being recorded on a machine, asked only when it may have changed. */
let recording: string | null = null;
let started = false;
let mailbox: Mailbox | null = null;

function active(state: State): Workout | undefined {
  return state.activeWorkoutId ? state.workouts.get(state.activeWorkoutId) : undefined;
}

function gymOf(state: State) {
  const id = state.profile.default_gym_id;
  return id ? state.gyms.get(id) : [...state.gyms.values()][0];
}

function update(): void {
  const state = getState();
  const workout = active(state);
  if (workout && !workout.ended_at) unfinished = workout;
  else if (seen?.active && !workout) void idb.set("kv", "watchUnfinished", unfinished).catch(() => undefined);
  const same =
    seen &&
    seen.active === workout &&
    seen.acks === acks &&
    seen.heartAcks === heartAcks &&
    seen.recording === recording &&
    seen.state.gyms === state.gyms &&
    seen.state.exercises === state.exercises &&
    seen.state.profile === state.profile;
  seen = { state, active: workout, acks, heartAcks, recording };
  if (same) return;
  const locale = pickLocale(state.profile.locale, navigator.languages);
  const json = JSON.stringify(
    watchSnapshot(workout, {
      exercises: state.exercises,
      gym: gymOf(state),
      locale,
      naming: nameLocale(state.profile, locale),
      units: unitsOf(state.profile, locale),
      acks,
      heartAcks,
      recording,
      beep: state.profile.rest_beep_watch,
      pushSpeed: state.profile.push_speed,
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
  recording = id ? recordingSet(id) : null;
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
  if (events.length === 0) return repeat();
  const usual = (exerciseId: string) => getState().exercises.get(exerciseId)?.default_load_mode ?? "total";
  const stored = storedLoads(unitsOf(getState().profile, "en"), (exerciseId) => loadsFor(gymOf(getState()), getState().exercises.get(exerciseId)));
  // The workout first, then the acknowledgement: stopped in between, the events come again and change nothing.
  for (const id of new Set(events.map((e) => e.workout))) {
    const mine = events.filter((e) => e.workout === id);
    const state = getState();
    const workout = state.workouts.get(id);
    if (!workout || workout.deleted_at) continue;
    if (id === state.activeWorkoutId) {
      const next = mine.reduce((w, e) => applyWatchEvent(w, e, usual, Date.now(), stored), workout);
      if (next !== workout) save("workout", next, { local: true });
    } else if (workout.ended_at && unfinished?.id === id) {
      const next = restoreFinished(workout, unfinished, mine, usual, Date.now(), stored);
      if (next !== workout) save("workout", next);
      // The second side of a set may come later than the first.
      unfinished = mine.reduce((w, e) => applyWatchEvent(w, e, usual, Date.now(), stored), unfinished);
    }
  }
  acks = { ...acks, [message.watch]: events.at(-1)!.seq };
  void idb.set("kv", "watchAcks", acks).catch(() => undefined);
  update();
}

/** A Garmin watch can be connected to the server; with the Android app it has a nearer way (docs/garmin.md). */
export function garminThroughServer(): boolean {
  return SERVER && !(host() && platformOf(navigator.userAgent, navigator.maxTouchPoints) === "android");
}

function onServer(): Mailbox {
  const box = new Mailbox({
    call: (method, workout, snapshot) =>
      request<Answer>(getState().token, method, `/api/v1/watch-workout/${workout}`, snapshot && JSON.parse(snapshot), {}, 15_000).then((r) => r.body),
    receive,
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
  try {
    acks = (await idb.get<Acks>("kv", "watchAcks")) ?? {};
    heartAcks = (await idb.get<Acks>("kv", "watchHeartAcks")) ?? {};
    unfinished = (await idb.get<Workout | null>("kv", "watchUnfinished")) ?? null;
  } catch {
    // Without storage it still works until the page is closed.
  }
  (globalThis as { LiftTrackerWatch?: object }).LiftTrackerWatch = { receive };
  started = true;
  if (server) mailbox = onServer();
  if (unfinished && !active(getState())) mailbox?.follow(unfinished.id);
  askRecording();
  subscribe(update);
  update();
}
