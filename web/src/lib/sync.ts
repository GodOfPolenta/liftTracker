// SPDX-License-Identifier: AGPL-3.0-or-later
// Decisions of the sync engine (ADR 0016), kept pure so they can be tested without a network.

import type { DocKind } from "./types";

export interface Change {
  seq: number;
  kind: string;
  id: string;
  updated_at: string;
  deleted: boolean;
}

export interface PullPlan {
  /** Documents to download, newest change of each only. */
  fetch: { kind: DocKind; id: string }[];
  catalog: boolean;
  proposals: boolean;
  profile: boolean;
}

const FETCHED: readonly string[] = ["workout", "routine", "gym"];

export function docKey(kind: string, id: string): string {
  return `${kind}:${id}`;
}

/**
 * What to download for a page of the changes feed. A document with a local change still waiting in the
 * outbox is skipped: the push decides who wins (the server answers 409 when its copy is newer).
 */
export function planPull(changes: Change[], pending: ReadonlySet<string>): PullPlan {
  const plan: PullPlan = { fetch: [], catalog: false, proposals: false, profile: false };
  const seen = new Set<string>();
  for (const c of changes) {
    if (c.kind === "exercise") plan.catalog = true;
    else if (c.kind === "proposal") plan.proposals = true;
    else if (c.kind === "profile") plan.profile = !pending.has(docKey("profile", c.id)) || plan.profile;
    else if (FETCHED.includes(c.kind)) {
      const key = docKey(c.kind, c.id);
      if (seen.has(key) || pending.has(key)) continue;
      seen.add(key);
      plan.fetch.push({ kind: c.kind as DocKind, id: c.id });
    }
  }
  return plan;
}

export type PushOutcome =
  /** Stored: remove from the outbox. */
  | "done"
  /** The server copy is newer: download it over the local one, then remove from the outbox. */
  | "replace"
  /** Network or server trouble: keep and try again later. */
  | "retry"
  /** The server will never accept it (bad document, no rights): keep it visible as failed. */
  | "failed"
  /** The token is not valid any more: stop syncing and ask for it again. */
  | "unauthorized";

export function pushOutcome(status: number | null): PushOutcome {
  if (status === null) return "retry";
  if (status >= 200 && status < 300) return "done";
  if (status === 409) return "replace";
  if (status === 401) return "unauthorized";
  if (status === 408 || status === 429 || status >= 500) return "retry";
  return "failed";
}

export function endpoint(kind: DocKind, id: string): string {
  switch (kind) {
    case "workout":
      return `/api/v1/workouts/${id}`;
    case "routine":
      return `/api/v1/routines/${id}`;
    case "gym":
      return `/api/v1/gyms/${id}`;
    case "exercise":
      return `/api/v1/exercises/${id}`;
    case "measurement":
      return `/api/v1/measurements/${id}`;
    case "profile":
      return "/api/v1/me/profile";
  }
}
