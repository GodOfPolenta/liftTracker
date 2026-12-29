// SPDX-License-Identifier: AGPL-3.0-or-later
// The workout in progress for an assistant that the person connected (docs/api.md, "Workout in progress"): the server gets
// a copy only while there is such an assistant, and says what it proposes, which the page of the workout shows.

import { ApiFailure, request } from "./api";
import { other } from "./other";
import { activeWorkout, getState, subscribe } from "./store";
import type { Workout } from "./types";
import { forAssistant, type WorkoutChange } from "./workoutchange";

export interface WaitingChange {
  id: string;
  at: string;
  workout_id: string;
  change: WorkoutChange;
}
interface Answer {
  wanted: boolean;
  change: WaitingChange | null;
}

const SEND_AFTER_MS = 2000;
const LOOK_EVERY_MS = 15_000;
const TIMEOUT_MS = 15_000;

let current: string | null = null;
/** Null until the server said it. */
let wanted: boolean | null = null;
let sent: Workout | null = null;
let waiting: WaitingChange | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const DECIDED = "lifttracker.changesDecided";
/** What was chosen here, told again when the server did not hear it: after a new start of the page too. */
const decided = new Map<string, boolean>(remembered());
function remembered(): [string, boolean][] {
  try {
    return JSON.parse(localStorage.getItem(DECIDED) ?? "[]") as [string, boolean][];
  } catch {
    return [];
  }
}
const listeners = new Set<() => void>();

export const waitingChange = () => waiting;
export function onWaitingChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function show(change: WaitingChange | null): void {
  if (change?.id === waiting?.id) return;
  waiting = change;
  for (const l of listeners) l();
}

const call = <T>(method: string, path: string, body?: unknown) => request<T>(getState().token, method, `/api/v1${path}`, body, {}, TIMEOUT_MS).then((r) => r.body);

/** The workout being logged now. One that was reopened is a correction: the server has it already. */
function open(): Workout | undefined {
  const state = getState();
  const w = activeWorkout(state);
  return w && state.token && state.reopened?.id !== w.id ? w : undefined;
}

async function tell(id: string, approve: boolean): Promise<void> {
  try {
    await call("PUT", `/workout-changes/${id}`, { approve });
  } catch (e) {
    // Offline it is told again at the next look; an answer, whatever it is, closes the matter.
    if (e instanceof ApiFailure && e.status === null) return;
  }
}

/** The page has already applied the change, or left it. */
export function decideChange(id: string, approve: boolean): Promise<void> {
  decided.set(id, approve);
  try {
    localStorage.setItem(DECIDED, JSON.stringify([...decided].slice(-20)));
  } catch {
    // Only until the page is closed, then.
  }
  if (waiting?.id === id) show(null);
  return tell(id, approve);
}

/** The copy goes away with the workout; offline it is tried again while the page lives. */
function forget(id: string): void {
  call("DELETE", `/workout-in-progress/${id}`).catch((e) => {
    if (e instanceof ApiFailure && e.status === null) setTimeout(() => forget(id), 60_000);
  });
}

/** Asks what is new, sending the workout first when somebody can read it. */
async function look(): Promise<void> {
  clearTimeout(timer);
  const w = open();
  if (!w || document.visibilityState === "hidden") return;
  const path = `/workout-in-progress/${w.id}`;
  try {
    let answer: Answer;
    let copied = false;
    if (wanted && w !== sent) {
      answer = await call<Answer>("PUT", path, forAssistant(w));
      copied = true;
    } else answer = await call<Answer>("GET", path);
    if (current !== w.id) {
      // It ended while the copy was on its way.
      if (copied) forget(w.id);
      return;
    }
    if (copied) sent = w;
    const first = answer.wanted && !wanted;
    wanted = answer.wanted;
    const mine = answer.change ? decided.get(answer.change.id) : undefined;
    if (answer.change && mine !== undefined) void tell(answer.change.id, mine);
    show(mine === undefined ? answer.change : null);
    if (first) return look();
  } catch (e) {
    // A server that does not know this, or refuses: nothing more for this workout. Offline it tries again.
    if (e instanceof ApiFailure && e.status !== null && e.status < 500) wanted = false;
  }
  if (wanted !== false && current === w.id) plan(LOOK_EVERY_MS);
}

function plan(ms: number): void {
  clearTimeout(timer);
  timer = setTimeout(() => void look(), ms);
}

function changed(): void {
  const w = open();
  const id = w?.id ?? null;
  if (id !== current) {
    if (current && wanted) forget(current);
    current = id;
    wanted = null;
    sent = null;
    show(null);
    clearTimeout(timer);
    if (id) plan(0);
  } else if (w && wanted && w !== sent) plan(SEND_AFTER_MS);
}

/** Starts to follow the workout in progress, for as long as the page lives. */
export function followWorkout(): void {
  if (other()) return;
  subscribe(changed);
  document.addEventListener("visibilitychange", () => {
    // The person may be back from the chat where they asked for the change, or have connected an assistant.
    if (document.visibilityState === "visible" && current) void look();
  });
  changed();
}
