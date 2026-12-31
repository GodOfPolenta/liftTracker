// SPDX-License-Identifier: AGPL-3.0-or-later
// Who is in sight of this person: friends, coaches, people to coach (docs/api.md, "Groups"). One answer for
// the whole app, because the tab, the home page and the page of the people all depend on it.

import { useSyncExternalStore } from "react";
import { request } from "./api";
import { LOCAL_BUILD } from "./local";
import { other } from "./other";
import { readReceived } from "./received";
import { getState } from "./store";

export interface Named {
  id: string;
  name: string;
}

/** The last thing a person did: a workout, or with `kind` a cardio session of that machine. */
export interface Last {
  name: string;
  started_at: string;
  kind: string | null;
  sets_per_muscle: Record<string, number>;
  /** Whose picture to show when there are no muscles to show. */
  exercise: { name: string; name_it: string | null; source_ref: string | null } | null;
}

/** `last` is missing from an older server. */
export interface Friend extends Named {
  last?: Last | null;
}

/** What friends see of a workout besides sets and loads. */
export const CHOICES = ["heart_rate", "routine_notes", "session_notes"] as const;
export type Choice = (typeof CHOICES)[number];

/** `accepted_at` and `invited` are missing from an older server. */
interface Answer {
  accepted: boolean;
  accepted_at?: string | null;
  /** By invitation, without a group: the coach can end it too. */
  invited?: boolean;
}

export interface Around {
  /** Missing from an older server. */
  friends_see?: Record<Choice, boolean>;
  groups: (Named & { friends: boolean })[];
  friends: Friend[];
  coaches: (Named & Answer)[];
  athletes: (Friend & Answer)[];
  /** Whether anybody else has a profile on this server. Missing from an older one. */
  others?: boolean;
}

interface Known {
  around: Around | null;
  /** This server sends copies to another one, where the person may have friends. */
  copies: boolean;
  /** The last question had no answer. */
  failed: boolean;
}

/** Whether there is a reason to have the page: someone else on this server, who may invite or be invited, or friends elsewhere. */
export function hasPeople(around: Around, copies: boolean): boolean {
  return copies || around.others === true || around.groups.length > 0 || around.coaches.length > 0 || around.athletes.length > 0;
}

/** Whoever did something last comes first; who did nothing yet, last. */
export function byLast<T extends Friend>(people: T[]): T[] {
  const at = (p: T) => (p.last ? Date.parse(p.last.started_at) : 0);
  return [...people].sort((a, b) => at(b) - at(a) || a.name.localeCompare(b.name));
}

let known: Known = { around: null, copies: false, failed: false };
const listeners = new Set<() => void>();
function tell(next: Partial<Known>): void {
  known = { ...known, ...next };
  for (const l of listeners) l();
}
const listen = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** The person who had the tab the last time: it is in its place from the start, and stays without a network. */
const TAB = "lifttracker.people";
/** Gyms and groups whose line on the home page was followed on this device, each after the person's id. */
const SEEN = "lifttracker.seen";
const seenBy = () => (localStorage.getItem(SEEN) ?? "").split(",").filter(Boolean);
export const GROUPS = "groups";
export const isSeen = (me: string | undefined, what: string): boolean => seenBy().includes(`${me}:${what}`);

export function markSeen(me: string | undefined, what: string[]): void {
  if (other() || !me || what.every((w) => isSeen(me, w))) return;
  localStorage.setItem(SEEN, [...new Set([...seenBy(), ...what.map((w) => `${me}:${w}`)])].join(","));
  tell({});
}

/** Coaches told "Not now" on this device. */
const LATER = "lifttracker.seenCoaches";
const later = () => (localStorage.getItem(LATER) ?? "").split(",").filter(Boolean);

export function setAround(around: Around, copies = known.copies): void {
  const me = getState().me?.id;
  if (me && hasPeople(around, copies)) localStorage.setItem(TAB, me);
  else localStorage.removeItem(TAB);
  tell({ around, copies, failed: false });
}

export async function readAround(): Promise<void> {
  const { token } = getState();
  if (LOCAL_BUILD || !token || other()) return;
  try {
    const [around, copy] = await Promise.all([
      request<Around>(token, "GET", "/api/v1/me/groups"),
      request<{ server: string | null }>(token, "GET", "/api/v1/me/copy"),
    ]);
    if (getState().token !== token) return;
    setAround(around.body, copy.body.server !== null);
    void readReceived(copy.body.server !== null);
  } catch {
    tell({ failed: true });
  }
}

export function answerLater(coach: string): void {
  localStorage.setItem(LATER, [...new Set([...later(), coach])].join(","));
  tell({});
}

export const useAround = (): Known => useSyncExternalStore(listen, () => known);

/** Whether this person has the tab. */
export function useHasPeople(me: string | undefined): boolean {
  useAround();
  return me !== undefined && localStorage.getItem(TAB) === me;
}

/** Who has said yes to an invitation of this person between two answers of the server. */
export function justAccepted(before: Around, now: Around): Around["athletes"][number] | null {
  const at = new Map(before.athletes.map((a) => [a.id, a.accepted_at]));
  return now.athletes.find((a) => a.accepted && a.invited && at.get(a.id) !== a.accepted_at) ?? null;
}

/** Coaches still without an answer, except those told "Not now". */
export function askingCoaches(around: Around | null): Named[] {
  const seen = later();
  return (around?.coaches ?? []).filter((c) => !c.accepted && !seen.includes(c.id));
}
