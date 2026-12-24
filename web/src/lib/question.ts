// SPDX-License-Identifier: AGPL-3.0-or-later
// Questions and notices over the page, instead of the boxes of the browser, which show the address of the server.

export interface Question {
  text: string;
  /** Name of the button that goes on; without it there is nothing to choose, only something to read. */
  action?: string;
  /** Something is lost: the button is red. */
  danger?: boolean;
}

interface Open extends Question {
  resolve: (yes: boolean) => void;
}

let open: Open | null = null;
const listeners = new Set<() => void>();

function set(next: Open | null): void {
  open = next;
  for (const l of listeners) l();
}

export function openQuestion(): Question | null {
  return open;
}

export function onQuestion(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Asks and waits for the answer. The page goes on living meanwhile, unlike with `confirm`: what the answer
 * acts on must be read again after it. A second question while one is open gets a no.
 */
export function ask(question: Question): Promise<boolean> {
  if (open) return Promise.resolve(false);
  return new Promise((resolve) => set({ ...question, resolve }));
}

export function answer(yes: boolean): void {
  const asked = open;
  if (!asked) return;
  set(null);
  asked.resolve(yes);
}

/** The question itself and, apart, what it means: "Delete it? It also leaves records." */
export function splitQuestion(text: string): [string, string] {
  const end = text.indexOf("? ");
  return end < 0 ? [text, ""] : [text.slice(0, end + 1), text.slice(end + 2)];
}
