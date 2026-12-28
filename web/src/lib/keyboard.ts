// SPDX-License-Identifier: AGPL-3.0-or-later
// The keyboard of a phone, on every page. Browsers and apps answer it in two ways: they make the page
// shorter (our Android and iPhone apps, Chrome) or lay the keyboard over it (Safari). `watchKeyboard`
// tells the styles which it is, so that no page has to know (docs/design.md, "Keyboard").

/** What a keyboard takes at least; the bars of a browser that come and go take less. */
const LEAST = 120;
/** A keyboard that has not come by now does not come: a computer's keyboard is in use. */
const WAIT_MS = 700;

export interface Room {
  /** The page as the styles measure it. */
  page: number;
  /** The part in sight. */
  seen: number;
  /** How far the part in sight has moved down over the page. */
  moved: number;
  /** Enlarged with two fingers: the part in sight says nothing about the keyboard. */
  zoomed: boolean;
}

export interface Keyboard {
  open: boolean;
  /** From the bottom of the page to the top of the keyboard, where it lies over the page. */
  covered: number;
  /** The same when the page is not moved: what a page needs more to show its end. */
  over: number;
}

/** `tallest`: the part in sight without a keyboard, at this width. */
export function keyboardOf(room: Room, tallest: number, wasOpen: boolean, writing: boolean): Keyboard {
  if (room.zoomed) return { open: wasOpen, covered: 0, over: 0 };
  // Only a field opens it; once open, it stays until the room is back, also between two fields.
  const open = (writing || wasOpen) && tallest - room.seen > LEAST;
  if (!open) return { open, covered: 0, over: 0 };
  const over = Math.max(0, Math.round(room.page - room.seen));
  return { open, covered: Math.max(0, Math.round(room.page - room.seen - room.moved)), over };
}

const NOT_WRITTEN = ["button", "checkbox", "color", "date", "datetime-local", "file", "hidden", "image", "month", "radio", "range", "reset", "submit", "time", "week"];

/** Whether a touch on it opens the keyboard. */
export function takesText(tag: string, type = "text", readOnly = false): boolean {
  if (readOnly) return false;
  return tag === "TEXTAREA" || (tag === "INPUT" && !NOT_WRITTEN.includes(type));
}

function writing(): boolean {
  const field = document.activeElement as HTMLInputElement | null;
  return field !== null && takesText(field.tagName, field.type, field.readOnly);
}

/** Keeps `data-keyboard`, `--keyboard` and `--keyboard-over` of the page up to date. */
export function watchKeyboard(): void {
  const part = window.visualViewport;
  if (!part) return;
  const page = document.documentElement;
  const touch = matchMedia("(pointer: coarse)");
  let width = 0;
  let tallest = 0;
  let open = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** A field was just chosen: the bars go before the keyboard comes, not after riding on it. */
  let coming = false;
  /** The last field brought no keyboard (a real one is connected): the bars wait to see it. */
  let doubted = false;

  const show = () => {
    const zoomed = Math.abs(part.scale - 1) > 0.02;
    const room = { page: innerHeight, seen: part.height, moved: part.offsetTop, zoomed };
    if (!zoomed) {
      if (innerWidth !== width) {
        // A turned phone, or a window made wider: the old measure says nothing, and with the keyboard
        // open there is no new one. Leaving the field closes it.
        tallest = 0;
        if (open) (document.activeElement as HTMLElement | null)?.blur();
      }
      width = innerWidth;
      tallest = Math.max(tallest, room.seen, room.page);
    }
    const now = keyboardOf(room, tallest, open, touch.matches && writing());
    open = now.open;
    if (open) doubted = false;
    if (open || !writing()) coming = false;
    page.toggleAttribute("data-keyboard", open || coming);
    page.style.setProperty("--keyboard", `${now.covered}px`);
    page.style.setProperty("--keyboard-over", `${now.over}px`);
  };

  part.addEventListener("resize", show);
  part.addEventListener("scroll", show);
  addEventListener("resize", show);
  const settle = () => {
    if (coming) doubted = true;
    coming = false;
    if (open && !writing() && document.activeElement?.tagName !== "SELECT") {
      // The keyboard is gone and the room is not back: it is just a shorter window.
      open = false;
      tallest = 0;
    }
    show();
  };
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(settle, WAIT_MS);
    show();
  };
  const chosen = () => {
    coming = !open && !doubted && touch.matches && writing();
    changed();
  };
  document.addEventListener("focusin", chosen);
  // The keyboard was closed with the field still chosen: touching the field again opens it.
  document.addEventListener("click", (e) => {
    if (!open && e.target === document.activeElement && writing()) chosen();
  });
  document.addEventListener("focusout", changed);
  show();
}
