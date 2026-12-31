// SPDX-License-Identifier: AGPL-3.0-or-later
// Where the person is, tab by tab (docs/design.md, "Moving around"). Each tab keeps the pages opened in it; the
// history of the browser holds only those of the tab in sight, with the first tab underneath. The browser's side is in ui.tsx.

export interface Page {
  /** As in the address, after the "#". */
  path: string;
  /** Where the page was scrolled when it was left. */
  y?: number;
  /** What was typed in the search of the page. */
  find?: string;
}

/** The tab in sight and its pages, the open one last. Under the pages of any other tab there is the page of the first one. */
export interface Nav {
  tab: string;
  pages: Page[];
}

/** The tabs that were left, each as it was. Never the one in sight: what is closed there must not come back. */
export type Left = Map<string, Nav>;

const ROOTS = ["/", "/routines", "/history", "/progress", "/people"];
const WORKOUT = "/workout";

const rootOf = (tab: string) => `/${tab}`;

/** The tab of a page opened by its address, with nothing before it. */
export function tabOf(path: string): string {
  const [, section = "", id] = path.split("/");
  if (section === "cardio") return "history";
  if (section === "exercise") return "progress";
  if (section === "coach" || (section === "more" && (id === "groups" || id === "copy"))) return "people";
  if (["routine", "ownai", "ready"].includes(section)) return "routines";
  return ["routines", "history", "progress", "people", "more"].includes(section) ? section : "";
}

/** A tab opened for the first time. `first` is the page of the first tab. */
function fresh(tab: string, first: string): Nav {
  const root = rootOf(tab);
  return { tab, pages: root === first ? [{ path: root }] : [{ path: first }, { path: root }] };
}

/** With the page of the tab under the others: it is missing when one of them was opened by its address. */
function grounded(nav: Nav, first: string): Nav {
  if (nav.pages.some((p) => p.path === rootOf(nav.tab))) return nav;
  return { tab: nav.tab, pages: [...fresh(nav.tab, first).pages, ...nav.pages.filter((p) => p.path !== first)] };
}

/** `nav` closed down to `path`; null when that page is not open there. */
function downTo(nav: Nav | undefined, path: string): Nav | null {
  const at = nav?.pages.findLastIndex((p) => p.path === path) ?? -1;
  return at < 0 ? null : { tab: nav!.tab, pages: nav!.pages.slice(0, at + 1) };
}

/**
 * A page opened from the one in sight. It stays in the same tab, wherever it is usually found, so that going back
 * never changes tab. The page of a tab instead opens that tab, and the workout in progress is open only once.
 * `replace` closes the current page; `inside` keeps the page of a tab in this one as well.
 */
export function openPage(now: Nav, left: Left, path: string, first: string, options: { replace?: boolean; inside?: boolean } = {}): Nav {
  const kept = { tab: now.tab, pages: options.replace ? now.pages.slice(0, -1) : now.pages };
  if (ROOTS.includes(path) && !options.inside) {
    const tab = path.slice(1);
    if (tab === now.tab) return downTo(kept, path) ?? fresh(tab, first);
    left.set(now.tab, kept);
    left.delete(tab);
    return fresh(tab, first);
  }
  if (path === WORKOUT) {
    const here = downTo(kept, path);
    if (here) return here;
    for (const [tab, nav] of left) {
      const there = tab === now.tab ? null : downTo(nav, path);
      if (!there) continue;
      left.set(now.tab, kept);
      left.delete(tab);
      return there;
    }
  }
  // Closing a page to show the one it was opened from: that one is already there.
  if (kept.pages.at(-1)?.path === path) return kept;
  return { tab: now.tab, pages: [...kept.pages, { path }] };
}

/** A tap on a tab: another one is found as it was left, the open one goes back to its first page. */
export function openTabOf(now: Nav, left: Left, tab: string, first: string): Nav {
  if (tab === now.tab) return downTo(now, rootOf(tab)) ?? fresh(tab, first);
  left.set(now.tab, now);
  const before = left.get(tab);
  left.delete(tab);
  return before ? grounded(before, first) : fresh(tab, first);
}

/** The page in sight closed; null when there is nothing under it. */
export function closePage(now: Nav): Nav | null {
  return now.pages.length > 1 ? { tab: now.tab, pages: now.pages.slice(0, -1) } : null;
}

/** How many of the pages open now stay where they are when `next` takes their place. */
export function inCommon(now: Nav, next: Nav): number {
  const most = now.tab === next.tab ? Math.min(now.pages.length, next.pages.length) : 1;
  let n = 0;
  while (n < most && now.pages[n]!.path === next.pages[n]!.path) n++;
  return n;
}
