// SPDX-License-Identifier: AGPL-3.0-or-later
// Looking at someone else, as their friend or their coach (docs/api.md, "Seeing someone else"): the whole app shows
// that person until one goes back. Only this tab or window, and only until it is closed.

export interface Other {
  id: string;
  name: string;
  /** A friend only looks; a coach also sees health data and writes routines. */
  level: "friend" | "coach";
  /** Coached by invitation: the coach can end it. */
  invited?: boolean;
}

const KEY = "lifttracker.other";

export function parseOther(text: string | null): Other | null {
  try {
    const o = JSON.parse(text ?? "null") as Partial<Other> | null;
    return typeof o?.id === "string" && typeof o.name === "string" ? { id: o.id, name: o.name, level: o.level === "coach" ? "coach" : "friend", ...(o.invited === true && { invited: true }) } : null;
  } catch {
    return null;
  }
}

const current: Other | null = typeof sessionStorage === "undefined" ? null : parseOther(sessionStorage.getItem(KEY));

/** Who is being looked at; null when it is oneself. It changes only with a new start of the page. */
export function other(): Other | null {
  return current;
}

/** Starts the page again as this person, or as oneself. */
export function restartAs(next: Other | null, path: string): void {
  if (next) sessionStorage.setItem(KEY, JSON.stringify(next));
  else sessionStorage.removeItem(KEY);
  history.replaceState({}, "", `#${path}`);
  location.reload();
}

/** Goes with every request made for that person. */
export function otherHeader(): Record<string, string> {
  return current ? { "X-Person": current.id } : {};
}

const PREFIX = "lifttracker-";

/** The data of each person stays in a database of its own, so that they never mix. */
export function databaseOf(person: Other | null): string {
  return person ? PREFIX + person.id : "lifttracker";
}

export function isDatabaseOfOther(name: string | undefined): name is string {
  return name !== undefined && name.startsWith(PREFIX);
}
