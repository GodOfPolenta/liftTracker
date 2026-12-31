// SPDX-License-Identifier: AGPL-3.0-or-later
// Leaves the workout in progress on the server for a Garmin watch, and takes what the watch sent
// (docs/garmin.md, "Requests of the page"). The page stays the owner of the workout.

import { ApiFailure } from "./api";
import type { Workout } from "./types";

export interface Answer {
  connected: boolean;
  messages: object[];
  /** `made_ms` of the routines the server has for the watch. */
  routines?: number | null;
  /** What the workouts begun on the watch were made from. */
  prepared?: Workout[];
}

export interface Around {
  /** `workout` is null for a page without one in progress. */
  call(method: "GET" | "PUT", workout: string | null, snapshot?: string): Promise<Answer>;
  receive(message: string, prepared: Workout[]): void;
  /** Only on a phone: takes the workouts begun on the watch, and gives it the routines. */
  begun: boolean;
  /** There is a watch: routines are worth preparing. */
  wanted(): void;
  give(body: object): Promise<unknown>;
  visible(): boolean;
  now(): number;
  /** Calls once, later; the answer takes it back. */
  later(run: () => void, ms: number): () => void;
}

export const LOOK_EVERY_MS = 4000;
export const LOOK_IDLE_MS = 15_000;
const AGAIN_MS = 10_000;
/** Sets confirmed just before the end still arrive for this long. */
export const AFTER_END_MS = 180_000;

export class Mailbox {
  private id: string | null = null;
  private snapshot = "";
  private sent = "";
  /** Null until the server said it. */
  private connected: boolean | null = null;
  private until = Infinity;
  private routines: { made: number; body: () => object } | null = null;
  /** `made` of the last list given: another page may have given a later one, and is not fought. */
  private given = 0;
  private busy = false;
  private cancel: (() => void) | null = null;
  private readonly around: Around;

  constructor(around: Around) {
    this.around = around;
  }

  /** Whether there is a watch to prepare routines for. */
  get wantsRoutines(): boolean {
    return this.around.begun && this.connected === true;
  }

  /** The latest routines for the watch. */
  offerRoutines(made: number, body: () => object): void {
    this.routines = { made, body };
    this.back();
  }

  /** The snapshot to show, and the workout in it: null when none is in progress. */
  offer(workout: string | null, snapshot: string): void {
    this.snapshot = snapshot;
    if (workout && workout !== this.id) {
      this.follow(workout);
      this.until = Infinity;
    } else if (workout) this.until = Infinity;
    else if (this.id && this.until === Infinity) this.until = this.around.now() + AFTER_END_MS;
    if (this.id ? this.connected : this.around.begun && this.connected !== false) this.plan(0);
  }

  /** A workout that ended before this page was opened: what the watch still had is for it. */
  follow(workout: string): void {
    this.id = workout;
    this.until = this.around.now();
    this.connected = null;
    this.sent = "";
    this.plan(0);
  }

  /** The page is visible again: a watch may have been connected meanwhile, or have confirmed something. */
  back(): void {
    if (this.id || this.around.begun) this.plan(0);
  }

  private plan(ms: number): void {
    this.cancel?.();
    this.cancel = this.around.later(() => void this.look(), ms);
  }

  private async look(): Promise<void> {
    // Busy: it plans the next one itself when it ends.
    if (this.busy || !this.around.visible()) return;
    if (this.around.begun && this.id && this.around.now() >= this.until && this.snapshot === this.sent) this.id = null;
    const { id, snapshot } = this;
    if (!id && !this.around.begun) return;
    this.busy = true;
    let next: number | null = null;
    try {
      const put = this.connected === true && snapshot !== this.sent;
      const answer = await (put ? this.around.call("PUT", id, snapshot) : this.around.call("GET", id));
      if (id === this.id) {
        if (put) this.sent = snapshot;
        const before = this.wantsRoutines;
        this.connected = answer.connected;
        for (const message of answer.messages) this.around.receive(JSON.stringify(message), answer.prepared ?? []);
        if (this.wantsRoutines && !before) this.around.wanted();
        if (answer.connected && id && this.around.now() < this.until) next = LOOK_EVERY_MS;
        else if (this.wantsRoutines) next = LOOK_IDLE_MS;
        const { routines } = this;
        if (this.wantsRoutines && routines && routines.made !== answer.routines && routines.made > this.given) {
          await this.around.give(routines.body()).catch((e: unknown) => {
            // Refused, it would be refused again. Offline it is tried again with the rest.
            if (!(e instanceof ApiFailure) || e.status === null || e.status >= 500) throw e;
          });
          this.given = routines.made;
        }
        if ((answer.connected || answer.messages.length > 0) && this.snapshot !== this.sent) {
          this.connected = true;
          next = 0;
        }
      } else next = 0;
    } catch (e) {
      // A server that does not know this, or refuses: nothing more until the page comes back. Offline it tries again.
      if (id !== this.id) next = 0;
      else if (e instanceof ApiFailure && e.status !== null && e.status < 500) this.connected = false;
      else if (this.connected !== false) next = AGAIN_MS;
    }
    this.busy = false;
    if (next !== null) this.plan(next);
  }
}
