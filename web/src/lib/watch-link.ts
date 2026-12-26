// SPDX-License-Identifier: AGPL-3.0-or-later
// Connects the store with the watch through the Android app around the page (docs/app-host.md).

import { addHeart, parseWatchHeart, type WatchHeart } from "./heart";
import { host } from "./host";
import { pickLocale } from "./i18n";
import { idb } from "./idb";
import { nameLocale } from "./search";
import { getState, save, type State, subscribe } from "./store";
import type { Workout } from "./types";
import { type Acks, applyWatchEvent, parseWatchEvents, restoreFinished, watchSnapshot } from "./watch";

let acks: Acks = {};
let heartAcks: Acks = {};
/** The last workout in progress as it was before it was finished. */
let unfinished: Workout | null = null;
let seen: { state: State; active: Workout | undefined; acks: Acks; heartAcks: Acks } | null = null;
let published = "";

function active(state: State): Workout | undefined {
  return state.activeWorkoutId ? state.workouts.get(state.activeWorkoutId) : undefined;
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
    seen.state.gyms === state.gyms &&
    seen.state.exercises === state.exercises &&
    seen.state.profile === state.profile;
  seen = { state, active: workout, acks, heartAcks };
  if (same) return;
  const locale = pickLocale(state.profile.locale, navigator.languages);
  const gymId = state.profile.default_gym_id;
  const json = JSON.stringify(
    watchSnapshot(workout, {
      exercises: state.exercises,
      gym: gymId ? state.gyms.get(gymId) : [...state.gyms.values()][0],
      locale,
      naming: nameLocale(state.profile, locale),
      acks,
      heartAcks,
    }),
  );
  if (json === published) return;
  published = json;
  try {
    host()?.watchPublish?.(json);
  } catch {
    // The workout goes on without the watch.
  }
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
  const heart = parseWatchHeart(json);
  if (heart) return receiveHeart(heart);
  const message = parseWatchEvents(json);
  if (!message) return;
  const done = acks[message.watch] ?? 0;
  const events = message.events.filter((e) => e.seq > done).sort((a, b) => a.seq - b.seq);
  if (events.length === 0) return repeat();
  const usual = (exerciseId: string) => getState().exercises.get(exerciseId)?.default_load_mode ?? "total";
  // The workout first, then the acknowledgement: stopped in between, the events come again and change nothing.
  for (const id of new Set(events.map((e) => e.workout))) {
    const mine = events.filter((e) => e.workout === id);
    const state = getState();
    const workout = state.workouts.get(id);
    if (!workout || workout.deleted_at) continue;
    if (id === state.activeWorkoutId) {
      const next = mine.reduce((w, e) => applyWatchEvent(w, e, usual), workout);
      if (next !== workout) save("workout", next, { local: true });
    } else if (workout.ended_at && unfinished?.id === id) {
      const next = restoreFinished(workout, unfinished, mine, usual);
      if (next !== workout) save("workout", next);
    }
  }
  acks = { ...acks, [message.watch]: events.at(-1)!.seq };
  void idb.set("kv", "watchAcks", acks).catch(() => undefined);
  update();
}

/** Call once, after the store is loaded. Does nothing in a browser. */
export async function startWatch(): Promise<void> {
  if (!host()?.watchPublish) return;
  try {
    acks = (await idb.get<Acks>("kv", "watchAcks")) ?? {};
    heartAcks = (await idb.get<Acks>("kv", "watchHeartAcks")) ?? {};
    unfinished = (await idb.get<Workout | null>("kv", "watchUnfinished")) ?? null;
  } catch {
    // Without storage it still works until the page is closed.
  }
  (globalThis as { LiftTrackerWatch?: object }).LiftTrackerWatch = { receive };
  subscribe(update);
  update();
}
