// SPDX-License-Identifier: AGPL-3.0-or-later
// Moves an open page to the version the server has now. The Android app keeps its page alive for days,
// and without this it would go on showing the version it was opened with.
import { idb, type StoreName } from "./idb";
import { activeWorkout } from "./store";

const EVERY_MS = 60_000;

/** The built script a page starts from: its name changes with every version. */
export function scriptOf(html: string): string | null {
  return /\/assets\/index-[\w-]+\.js/.exec(html)?.[0] ?? null;
}

/** Where a reload loses nothing: the lists, with no workout in progress and nothing open or being typed. */
export function canReload(at: { hash: string; workout: boolean; busy: boolean }): boolean {
  return !at.workout && !at.busy && ["", "#", "#/", "#/routines"].includes(at.hash);
}

const safe = () =>
  canReload({
    hash: location.hash,
    workout: activeWorkout() !== undefined,
    busy: document.querySelector(".sheet, dialog[open], input:focus, textarea:focus") !== null,
  });

/** Call once, after the store is loaded. */
export function startUpdates(): void {
  const mine = scriptOf(document.documentElement.outerHTML);
  if (!mine) return;
  const worker = "serviceWorker" in navigator ? navigator.serviceWorker : undefined;
  let checked = Date.now();
  let checking = false;
  let newer = false;
  // The service worker of the new version took over: its files are on the device.
  let installed = false;

  const reload = async () => {
    // A read waits for the writes asked before it.
    await Promise.all((["docs", "outbox", "kv"] as StoreName[]).map((s) => idb.get(s, "")));
    if (safe()) location.reload();
  };
  const check = async () => {
    if (checking || document.visibilityState !== "visible" || !safe()) return;
    if (installed) return reload();
    if (!newer && Date.now() - checked < EVERY_MS) return;
    checking = true;
    try {
      // Not among the files the service worker keeps, so the answer is always the server's.
      const response = await fetch(`${import.meta.env.BASE_URL}index.html`, { cache: "no-store" });
      const theirs = response.ok ? scriptOf(await response.text()) : null;
      checked = Date.now();
      newer = theirs !== null && theirs !== mine;
      if (!newer) return;
      // With a service worker a reload shows the files it keeps: it has to take the new ones first.
      if (worker?.controller) await (await worker.getRegistration())?.update();
      else await reload();
    } catch {
      // No network: the page stays as it is.
    } finally {
      checking = false;
    }
  };

  if (worker?.controller) {
    worker.addEventListener("controllerchange", () => {
      installed = true;
      void check();
    });
  }
  addEventListener("hashchange", () => void check());
  document.addEventListener("visibilitychange", () => void check());
  setInterval(() => void check(), EVERY_MS);
}
