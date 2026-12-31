// SPDX-License-Identifier: AGPL-3.0-or-later
// The chat with the assistant of the server (docs/assistant.md): what it says, as text only.

import type { Equipment } from "./types";
import type { WorkoutChange } from "./workoutchange";

export type Problem = "unreachable" | "busy" | "key" | "credit" | "refused" | "too_long" | "limit" | "interrupted" | "failed";

/** What an answer left behind: a routine to approve, or a note. */
export interface Done {
  kind: "proposal" | "note";
  id: string;
  name: string;
  /** The routine it changes, or made once approved. */
  routine_id?: string | null;
  status?: "pending" | "approved" | "rejected" | "superseded" | null;
  /** Name of the friend it is for. */
  send_to?: string;
}

/** Feedback on the app, which the person sends or not. */
export interface Told {
  kind: "feedback";
  id: string;
  /** The whole text. */
  name: string;
  status?: "draft" | "sent" | "dismissed" | "done";
}

/** A change to a gym, or a new one, which the person approves or not. */
export interface GymDone {
  kind: "gym";
  id: string;
  /** Of the gym. */
  name: string;
  status?: "pending" | "approved" | "dismissed";
  /** Once approved, the gym that has the change: a new one too. */
  gym_id?: string | null;
  /** What it does to the gym as it is now; only while it is still to decide. */
  change?: {
    new: boolean;
    copy: boolean;
    gym: string;
    name: string;
    add: Equipment[];
    change: { before: Equipment; after: Equipment }[];
    remove: Equipment[];
    /** Sent back with the approval: the server saves only what was shown. */
    seen: string;
  };
}

/** A change to a workout, in progress or finished, which the person approves or not. The app applies it. */
export interface WorkoutDone {
  kind: "workout";
  id: string;
  /** Of the workout. */
  name: string;
  workout_id: string;
  status?: "pending" | "approved" | "dismissed";
  /** Only while it is still to decide. */
  change?: WorkoutChange;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  at: string;
  problem?: Problem | null;
  /** The gym a message of the person is about. */
  gym_id?: string | null;
  /** How many came with a message of the person. */
  pictures?: number;
  done?: (Done | Told | GymDone | WorkoutDone)[];
}

export type ChatState =
  | { state: "off" }
  | {
      state: "ask" | "ready";
      health: boolean;
      working: "thinking" | "reading" | "writing" | null;
      used_percent: number;
      limit: "person" | "server" | null;
      messages: ChatMessage[];
    };

export interface Words {
  text: string;
  bold: boolean;
}
export type Block = { list: false; words: Words[] } | { list: true; items: Words[][] };

/** Splits on **bold**. An asterisk without its pair stays an asterisk. */
export function words(text: string): Words[] {
  return text
    .split(/(\*\*[^*\n]+\*\*)/)
    .filter(Boolean)
    .map((part) => (/^\*\*[^*\n]+\*\*$/.test(part) ? { text: part.slice(2, -2), bold: true } : { text: part, bold: false }));
}

/**
 * An answer as paragraphs and lists. Nothing else is recognised on purpose: a link, a picture or HTML written by the
 * model, or by a text it read, stays plain text that leads nowhere.
 */
export function blocks(text: string): Block[] {
  const found: Block[] = [];
  let open: Block | null = null;
  for (const line of text.split("\n")) {
    const item = /^\s*[-*•]\s+(.*)$/.exec(line);
    if (item) {
      if (!open?.list) found.push((open = { list: true, items: [] }));
      open.items.push(words(item[1]!));
    } else if (line.trim() === "") open = null;
    else if (open && !open.list) open.words.push(...words(`\n${line}`));
    else found.push((open = { list: false, words: words(line) }));
  }
  return found;
}

/** Whether sending the same message again may help. */
export function canRetry(problem: Problem): boolean {
  return problem !== "refused" && problem !== "limit" && problem !== "key" && problem !== "credit";
}

export interface Choice {
  id: string;
  /** In milliseconds. */
  at: number;
}

/** After these hours it is another day of training: the chat goes back to the person's own gym. */
const CHOICE_HOURS = 6;

/** The gym chosen most recently, in the field or for a message; null when it was long ago. */
export function lastChoice(messages: readonly ChatMessage[], chosen: Choice | null, now: number): string | null {
  const last = messages.findLast((m) => m.role === "user" && m.gym_id);
  const said = last ? { id: last.gym_id!, at: Date.parse(last.at) } : null;
  const newest = chosen && (!said || chosen.at >= said.at) ? chosen : said;
  return newest && now - newest.at < CHOICE_HOURS * 3_600_000 ? newest.id : null;
}

/** The gym a chat writes for: the one chosen there, else the person's own, else their only one. */
export function gymFor(gyms: readonly { id: string }[], chosen: string | null, own: string | null | undefined): string | null {
  const there = (id: string | null | undefined) => gyms.find((g) => g.id === id)?.id;
  return there(chosen) ?? there(own) ?? (gyms.length === 1 ? gyms[0]!.id : null);
}
