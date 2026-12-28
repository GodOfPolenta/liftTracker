// SPDX-License-Identifier: AGPL-3.0-or-later
// The chat with the assistant of the server (docs/assistant.md): what it says, as text only.

export type Problem = "unreachable" | "busy" | "key" | "credit" | "refused" | "too_long" | "limit" | "interrupted" | "failed";

/** What an answer left behind: a routine to approve, or a note. */
export interface Done {
  kind: "proposal" | "note";
  id: string;
  name: string;
  /** The routine it changes, or made once approved. */
  routine_id?: string | null;
  status?: "pending" | "approved" | "rejected" | "superseded" | null;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  at: string;
  problem?: Problem | null;
  done?: Done[];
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
