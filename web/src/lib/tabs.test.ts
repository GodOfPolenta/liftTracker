// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { closePage, inCommon, type Left, type Nav, openPage, openTabOf, tabOf } from "./tabs";

const nav = (tab: string, ...paths: string[]): Nav => ({ tab, pages: paths.map((path) => ({ path })) });
const paths = (n: Nav) => [n.tab, ...n.pages.map((p) => p.path)];
const none = (): Left => new Map();

describe("pages of a tab", () => {
  it("stay in the tab they were opened from", () => {
    expect(paths(openPage(nav("", "/"), none(), "/routines/a", "/"))).toEqual(["", "/", "/routines/a"]);
    expect(paths(openPage(nav("history", "/", "/history", "/history/a"), none(), "/exercise/b", "/"))).toEqual(["history", "/", "/history", "/history/a", "/exercise/b"]);
  });

  it("the page of another tab opens that tab, and the one before is kept", () => {
    const left = none();
    expect(paths(openPage(nav("", "/", "/more"), left, "/people", "/"))).toEqual(["people", "/", "/people"]);
    expect(paths(left.get("")!)).toEqual(["", "/", "/more"]);
    expect(paths(openPage(nav("", "/", "/more"), none(), "/people", "/", { inside: true }))).toEqual(["", "/", "/more", "/people"]);
  });

  it("a deleted page is not found again", () => {
    expect(paths(openPage(nav("history", "/", "/history", "/history/a"), none(), "/history", "/", { replace: true }))).toEqual(["history", "/", "/history"]);
    const left = none();
    expect(paths(openPage(nav("", "/", "/routines/a"), left, "/routines", "/", { replace: true }))).toEqual(["routines", "/", "/routines"]);
    expect(paths(left.get("")!)).toEqual(["", "/"]);
  });

  it("closing a page finds the one under it, not a copy", () => {
    expect(paths(openPage(nav("history", "/", "/history", "/history/a", "/workout"), none(), "/history/a", "/", { replace: true }))).toEqual(["history", "/", "/history", "/history/a"]);
  });

  it("the workout in progress is open once", () => {
    const left: Left = new Map([["routines", nav("routines", "/", "/routines", "/routines/a", "/workout")]]);
    expect(paths(openPage(nav("progress", "/", "/progress"), left, "/workout", "/"))).toEqual(["routines", "/", "/routines", "/routines/a", "/workout"]);
    expect(left.has("progress")).toBe(true);
    expect(paths(openPage(nav("", "/", "/workout", "/assistant"), none(), "/workout", "/", { replace: true }))).toEqual(["", "/", "/workout"]);
    expect(paths(openPage(nav("progress", "/", "/progress"), none(), "/workout", "/"))).toEqual(["progress", "/", "/progress", "/workout"]);
  });
});

describe("tabs", () => {
  it("are found as they were left, whatever the order of the taps", () => {
    const left = none();
    const routine = nav("routines", "/", "/routines", "/routines/a");
    routine.pages[2]!.y = 300;
    const progress = openTabOf(routine, left, "progress", "/");
    expect(paths(progress)).toEqual(["progress", "/", "/progress"]);
    const home = openTabOf(progress, left, "", "/");
    expect(paths(home)).toEqual(["", "/"]);
    expect(openTabOf(home, left, "routines", "/")).toEqual(routine);
  });

  it("in sight are not among those left: what was closed there does not come back", () => {
    const left = none();
    const history = openTabOf(nav("routines", "/", "/routines", "/routines/a", "/workout"), left, "history", "/");
    expect([...left.keys()]).toEqual(["routines"]);
    openTabOf(history, left, "routines", "/");
    expect([...left.keys()]).toEqual(["history"]);
    openPage(nav("routines", "/", "/routines"), left, "/history", "/");
    expect([...left.keys()]).toEqual(["routines"]);
    const workout: Left = new Map([["", nav("", "/", "/workout")]]);
    openPage(nav("progress", "/", "/progress"), workout, "/workout", "/");
    expect([...workout.keys()]).toEqual(["progress"]);
  });

  it("a page closed by itself leaves the one under it", () => {
    expect(paths(closePage(nav("routines", "/", "/routines", "/workout"))!)).toEqual(["routines", "/", "/routines"]);
    expect(closePage(nav("", "/workout"))).toBeNull();
  });

  it("the open one goes back to its first page", () => {
    expect(paths(openTabOf(nav("routines", "/", "/routines", "/routines/a", "/routines/a/edit"), none(), "routines", "/"))).toEqual(["routines", "/", "/routines"]);
  });

  it("the list of what to do after the first profile does not wait under the first tab", () => {
    const left = none();
    const routines = openPage(nav("", "/welcome"), left, "/routines", "/", { replace: true });
    expect(paths(openTabOf(routines, left, "", "/"))).toEqual(["", "/"]);
  });

  it("have their first page also under one opened by its address", () => {
    const left = none();
    const home = openTabOf(nav(tabOf("/cardio/a"), "/cardio/a"), left, "", "/");
    expect(paths(openTabOf(home, left, "history", "/"))).toEqual(["history", "/", "/history", "/cardio/a"]);
  });

  it("start from the routines when looking at someone else", () => {
    expect(paths(openTabOf(nav("routines", "/routines"), none(), "history", "/routines"))).toEqual(["history", "/routines", "/history"]);
  });
});

it("only the pages that differ are changed", () => {
  expect(inCommon(nav("", "/", "/more"), nav("routines", "/", "/routines"))).toBe(1);
  expect(inCommon(nav("", "/", "/people"), nav("people", "/", "/people"))).toBe(1);
  expect(inCommon(nav("routines", "/", "/routines", "/routines/a"), nav("routines", "/", "/routines"))).toBe(2);
  expect(inCommon(nav("history", "/history/a"), nav("", "/"))).toBe(0);
});
