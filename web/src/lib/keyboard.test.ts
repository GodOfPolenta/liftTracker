// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { keyboardOf, takesText } from "./keyboard";

const still = { moved: 0, zoomed: false };

describe("keyboardOf", () => {
  it("covers nothing where the page gets shorter", () => {
    expect(keyboardOf({ page: 480, seen: 480, ...still }, 800, false, true)).toEqual({ open: true, covered: 0, over: 0 });
  });

  it("says how much is covered where the keyboard lies over the page, moved or not", () => {
    expect(keyboardOf({ page: 800, seen: 480, ...still }, 800, false, true)).toEqual({ open: true, covered: 320, over: 320 });
    expect(keyboardOf({ page: 800, seen: 480, moved: 200, zoomed: false }, 800, true, true)).toEqual({ open: true, covered: 120, over: 320 });
  });

  it("takes neither a browser's bars nor a short window for a keyboard", () => {
    expect(keyboardOf({ page: 740, seen: 740, ...still }, 800, false, true).open).toBe(false);
    expect(keyboardOf({ page: 480, seen: 480, ...still }, 800, false, false).open).toBe(false);
  });

  it("stays open between two fields and closes with the field still chosen", () => {
    expect(keyboardOf({ page: 480, seen: 480, ...still }, 800, true, false).open).toBe(true);
    expect(keyboardOf({ page: 800, seen: 800, ...still }, 800, true, true).open).toBe(false);
  });

  it("lifts nothing while the page is enlarged", () => {
    expect(keyboardOf({ page: 800, seen: 300, moved: 50, zoomed: true }, 800, true, true)).toEqual({ open: true, covered: 0, over: 0 });
  });
});

describe("takesText", () => {
  it("knows the fields that open the keyboard", () => {
    expect(takesText("TEXTAREA")).toBe(true);
    expect(takesText("INPUT", "number")).toBe(true);
    expect(takesText("INPUT", "checkbox")).toBe(false);
    expect(takesText("INPUT", "text", true)).toBe(false);
    expect(takesText("BUTTON", "submit")).toBe(false);
    expect(takesText("SELECT", "select-one")).toBe(false);
  });
});
