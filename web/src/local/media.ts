// SPDX-License-Identifier: AGPL-3.0-or-later
// Animations taken one at a time and kept on the device (docs/local-mode.md, "Animations").

import { type AnimationIndex, animationFile, animationOf, filesAhead } from "../lib/animations";
import type { FetchedMedia, MediaView } from "../lib/api";
import { figureModel } from "../lib/art";
import { getState, subscribe } from "../lib/store";
import type { AnimationGear, Exercise, FigureModel } from "../lib/types";

const CACHE = "animations";
const BASE = import.meta.env.VITE_ANIMATIONS;
const AHEAD = "animations.ahead";

/** Files whose newer version has been looked for since the app was opened. */
const checked = new Set<string>();

/** Null on browsers that keep no files, as in a private window. */
const kept = (): Promise<Cache | null> => (globalThis.caches ? caches.open(CACHE).catch(() => null) : Promise.resolve(null));

async function download(file: string, cache: Cache | null): Promise<Response | null> {
  // "no-cache" asks the site whether the browser's own copy is still the current one.
  const response = await fetch(BASE + file, { cache: "no-cache" }).catch(() => null);
  if (!response?.ok) return null;
  checked.add(file);
  // With no room left it is shown all the same.
  await cache?.put(BASE + file, response.clone()).catch(() => undefined);
  return response;
}

/** An animation that was corrected is taken again, for the next time it is shown. */
async function renew(file: string, mine: Response, cache: Cache): Promise<void> {
  if (checked.has(file)) return;
  checked.add(file);
  const now = await fetch(BASE + file, { method: "HEAD", cache: "no-cache" }).catch(() => null);
  const mark = now?.ok ? now.headers.get("ETag") : null;
  if (mark && mark !== mine.headers.get("ETag")) await download(file, cache);
}

async function get(file: string): Promise<Response | null> {
  const cache = await kept();
  const mine = await cache?.match(BASE + file);
  if (!mine) return download(file, cache);
  void renew(file, mine, cache!);
  return mine;
}

let index: Promise<AnimationIndex | null> | null = null;

function readIndex(): Promise<AnimationIndex | null> {
  index ??= get("index.json").then((r) => r?.json() as Promise<AnimationIndex> | undefined ?? null);
  // Without network it is asked for again the next time.
  void index.then((found) => {
    if (!found) index = null;
  });
  return index;
}

/** An exercise of an imported workout may be in no list: its name is in the workouts. */
function exerciseOf(id: string): Exercise | null {
  const { exercises, workouts } = getState();
  const known = exercises.get(id);
  if (known) return known;
  for (const w of workouts.values()) {
    const ref = w.exercises.find((e) => e.exercise.id === id)?.exercise;
    if (ref) return { ...ref, name_en: ref.name } as unknown as Exercise;
  }
  return null;
}

export async function fetchAnimation(id: string, view?: MediaView, gear: AnimationGear = "home", model: FigureModel = "man"): Promise<FetchedMedia | null> {
  const exercise = exerciseOf(id);
  const entries = exercise && (await readIndex());
  const name = entries && animationOf(entries, exercise, gear);
  if (!name) return null;
  const shown = view ?? entries[name]!.main ?? "front";
  const file = await get(animationFile(name, shown, model));
  return file && { blob: await file.blob(), view: shown, views: ["front", "back"] };
}

/** Whether to take the animations of the routines before they are opened. Chosen on each device. */
export const aheadOn = (): boolean => localStorage.getItem(AHEAD) !== "off";

export function setAhead(on: boolean): void {
  localStorage.setItem(AHEAD, on ? "on" : "off");
  if (on) void takeAhead();
}

/** A phone that says it is on mobile data waits; an iPhone does not say. */
function spareData(): boolean {
  const connection = (navigator as { connection?: { type?: string; saveData?: boolean } }).connection;
  return connection?.type === "cellular" || connection?.saveData === true;
}

let taking = false;

async function takeAhead(): Promise<void> {
  if (taking || !aheadOn() || spareData()) return;
  taking = true;
  try {
    const cache = await kept();
    const entries = cache && (await readIndex());
    if (!entries) return;
    const { routines, exercises, profile } = getState();
    for (const file of filesAhead(entries, routines.values(), exercises, profile.animation_gear ?? "home", figureModel(profile))) {
      if (!aheadOn() || spareData()) return;
      if (!(await cache.match(BASE + file)) && !(await download(file, cache))) return;
    }
  } finally {
    taking = false;
  }
}

/** Looks at the routines a little after every change. */
export function startAhead(): void {
  let seen: unknown[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  subscribe(() => {
    const { routines, exercises, profile } = getState();
    const now = [routines, exercises, profile];
    if (routines.size === 0 || exercises.size === 0 || now.every((x, i) => x === seen[i])) return;
    seen = now;
    clearTimeout(timer);
    timer = setTimeout(() => void takeAhead(), 3000);
  });
  addEventListener("online", () => void takeAhead());
}

/** How many animations are on the device, and how large. */
export async function spaceUsed(): Promise<{ files: number; bytes: number }> {
  const cache = await kept();
  let files = 0;
  let bytes = 0;
  for (const request of (await cache?.keys()) ?? []) {
    if (!request.url.endsWith(".webp")) continue;
    const found = await cache!.match(request);
    files++;
    bytes += Number(found?.headers.get("Content-Length")) || (await found?.blob())?.size || 0;
  }
  return { files, bytes };
}

export async function freeSpace(): Promise<void> {
  index = null;
  checked.clear();
  await globalThis.caches?.delete(CACHE);
}
