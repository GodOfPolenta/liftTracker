// SPDX-License-Identifier: AGPL-3.0-or-later
// Routines that friends have sent and that wait for an answer (docs/shared-routine.md): on this server, and on the
// other one when there is one. Each list is read on its own, so that a server that does not answer holds nobody up.

import { useSyncExternalStore } from "react";
import { request } from "./api";
import type { Named } from "./around";
import { LOCAL_BUILD } from "./local";
import { other } from "./other";
import { line, MAX_NAME } from "./shared";
import { getState } from "./store";

export interface Received {
  id: string;
  from: Named;
  sent_at: string;
  name: string;
  /** As it came: to be read with `cleanShared`. */
  routine: Record<string, unknown>;
}

const PLACES = ["/api/v1/me/received", "/api/v1/me/copy/received"] as const;
const isAway = (id: string) => id.startsWith("away:");

let lists: Received[][] = [[], []];
let waiting: Received[] = [];
const listeners = new Set<() => void>();

/** Answered on this device, until the server knows too: without a network an answer must not come back as a question. */
const ANSWERED = "lifttracker.answered";
const answered = () => (localStorage.getItem(ANSWERED) ?? "").split(",").filter(Boolean);

function tell(): void {
  const done = answered();
  waiting = lists.flat().filter((r) => !done.includes(r.id));
  for (const l of listeners) l();
}

/** What a server says, without what has not the form of a received routine. */
export function readable(list: unknown): Received[] {
  return (Array.isArray(list) ? list : []).flatMap((r: Partial<Received> | null) => {
    const name = r?.routine?.name;
    return typeof r?.id === "string" && /^[\w:-]+$/.test(r.id) && typeof r.from?.name === "string" && typeof name === "string" && typeof r.sent_at === "string" ? [{ ...(r as Received), name: line(name, MAX_NAME), from: { ...r.from, name: line(r.from.name, MAX_NAME) } as Named }] : [];
  });
}

async function tellServer(id: string): Promise<void> {
  await request(getState().token, "DELETE", `/api/v1/me/received/${id}`);
  localStorage.setItem(ANSWERED, answered().filter((x) => x !== id).join(","));
  lists = lists.map((l) => l.filter((r) => r.id !== id));
}

/** Asks for what has arrived. `there`: this person has friends on another server too. */
export async function readReceived(there: boolean): Promise<void> {
  const { token } = getState();
  if (LOCAL_BUILD || !token || other()) return;
  await Promise.all(
    PLACES.map(async (path, i) => {
      if (i === 1 && !there) return;
      try {
        const found = readable((await request<{ routines: unknown }>(token, "GET", path)).body.routines);
        if (getState().token !== token) return;
        lists[i] = found;
        tell();
        for (const id of answered().filter((x) => isAway(x) === (i === 1))) {
          if (found.some((r) => r.id === id)) await tellServer(id);
          else localStorage.setItem(ANSWERED, answered().filter((x) => x !== id).join(","));
        }
      } catch {
        // An older server, or no network: what was there stays, and it is asked again.
      }
    }),
  );
}

/** Taken or declined: it is gone from here at once, and from the server as soon as that answers. */
export function answerReceived(id: string): void {
  localStorage.setItem(ANSWERED, [...answered().filter((x) => x !== id), id].join(","));
  tell();
  tellServer(id).catch(() => undefined);
}

const listen = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useReceived = (): Received[] => useSyncExternalStore(listen, () => waiting);

export const receivedPath = (r: Received): string => `/received/${r.id}`;
