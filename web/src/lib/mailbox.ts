// SPDX-License-Identifier: AGPL-3.0-or-later
// Leaves the workout in progress on the server for a Garmin watch, and takes what the watch sent
// (docs/garmin.md, "Requests of the page"). The page stays the owner of the workout.

import { ApiFailure } from "./api";

export interface Answer {
  connected: boolean;
  messages: object[];
}

export interface Around {
  call(method: "GET" | "PUT", workout: string, snapshot?: string): Promise<Answer>;
  receive(message: string): void;
  visible(): boolean;
  now(): number;
  /** Calls once, later; the answer takes it back. */
  later(run: () => void, ms: number): () => void;
}

export const LOOK_EVERY_MS = 4000;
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
  private busy = false;
  private cancel: (() => void) | null = null;
  private readonly around: Around;

  constructor(around: Around) {
    this.around = around;
  }

  /** The snapshot to show, and the workout in it: null when none is in progress. */
  offer(workout: string | null, snapshot: string): void {
    this.snapshot = snapshot;
    if (workout && workout !== this.id) {
      this.follow(workout);
      this.until = Infinity;
    } else if (workout) this.until = Infinity;
    else if (this.id && this.until === Infinity) this.until = this.around.now() + AFTER_END_MS;
    if (this.connected && this.id) this.plan(0);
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
    if (this.id) this.plan(0);
  }

  private plan(ms: number): void {
    this.cancel?.();
    this.cancel = this.around.later(() => void this.look(), ms);
  }

  private async look(): Promise<void> {
    const { id, snapshot } = this;
    // Busy: it plans the next one itself when it ends.
    if (!id || this.busy || !this.around.visible()) return;
    this.busy = true;
    let next: number | null = null;
    try {
      const put = this.connected === true && snapshot !== this.sent;
      const answer = await (put ? this.around.call("PUT", id, snapshot) : this.around.call("GET", id));
      if (id === this.id) {
        if (put) this.sent = snapshot;
        this.connected = answer.connected;
        for (const message of answer.messages) this.around.receive(JSON.stringify(message));
        if (answer.connected && this.around.now() < this.until) next = LOOK_EVERY_MS;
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
