// SPDX-License-Identifier: AGPL-3.0-or-later
// Animations taken one at a time and kept on the device (docs/local-mode.md, "Animations").

import { gearOf } from "../lib/versions";
import { type AnimationIndex, animationFile, animationOf, filesAhead } from "../lib/animations";
import type { FetchedMedia, MediaView } from "../lib/api";
import { figureModel } from "../lib/art";
import { getState, subscribe } from "../lib/store";
import type { AnimationGear, Exercise, FigureModel } from "../lib/types";
import { deleteFiles, type Files, openFiles } from "./files";

const BASE = import.meta.env.VITE_ANIMATIONS;
const AHEAD = "animations.ahead";

const MARK = "X-Version";

let versions: Promise<Record<string, string> | null> | null = null;

/** The current mark of every file, read once for each start; null without network. */
function currentVersions(): Promise<Record<string, string> | null> {
  versions ??= fetch(`${BASE}versions.json`, { cache: "no-cache" })
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : null))
    .catch(() => null);
  void versions.then((found) => {
    if (!found) versions = null;
  });
  return versions;
}

const kept = openFiles;

async function download(file: string, cache: Files | null): Promise<Response | null> {
  // "no-cache" asks the site whether the browser's own copy is still the current one.
  const response = await fetch(BASE + file, { cache: "no-cache" }).catch(() => null);
  // The page of a public Wi-Fi may answer for the site.
  if (!response?.ok || response.headers.get("Content-Type")?.includes("text/html")) return null;
  const mark = (await currentVersions())?.[file];
  const headers = new Headers(response.headers);
  if (mark) headers.set(MARK, mark);
  const mine = new Response(await response.blob(), { headers });
  // With no room left it is shown all the same.
  await cache?.put(BASE + file, mine.clone()).catch(() => undefined);
  return mine;
}

/** An animation that was corrected is taken again, for the next time it is shown. */
async function renew(file: string, mine: Response, cache: Files): Promise<void> {
  const mark = (await currentVersions())?.[file];
  if (mark && mark !== mine.headers.get(MARK)) await download(file, cache);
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
  index ??= get("index.json").then((r) => (r ? (r.json() as Promise<AnimationIndex>) : null)).catch(() => null);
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
/** Nothing is taken in advance while a question about it is open, or while the page is being left. */
let held = false;

export function holdAhead(on: boolean): void {
  held = on;
  if (!on) void takeAhead();
}

/** Asks before the first download of many. Without an answer nothing is taken until the next start. */
export async function askAhead(asks: (files: number) => Promise<boolean>): Promise<void> {
  held = true;
  try {
    if (!aheadOn()) return;
    const missing = (await missingAhead()).length;
    if (missing > 0) setAhead(await asks(missing));
  } finally {
    holdAhead(false);
  }
}

async function missingAhead(): Promise<string[]> {
  const cache = await kept();
  const entries = cache && (await readIndex());
  if (!entries) return [];
  const { routines, exercises, profile } = getState();
  const files = filesAhead(entries, routines.values(), exercises, (e) => gearOf(profile, e), figureModel(profile));
  const have = new Set(await cache.urls());
  return files.filter((file) => !have.has(new URL(BASE + file, location.href).href) && !have.has(BASE + file));
}

async function takeAhead(): Promise<void> {
  if (taking || held || !aheadOn() || spareData()) return;
  taking = true;
  try {
    const cache = await kept();
    const entries = cache && (await readIndex());
    if (!entries) return;
    const { routines, exercises, profile } = getState();
    for (const file of filesAhead(entries, routines.values(), exercises, (e) => gearOf(profile, e), figureModel(profile))) {
      if (held || !aheadOn() || spareData()) return;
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
  for (const url of (await cache?.urls()) ?? []) {
    if (!url.endsWith(".webp")) continue;
    const found = await cache!.match(url);
    files++;
    bytes += Number(found?.headers.get("Content-Length")) || (await found?.blob())?.size || 0;
  }
  return { files, bytes };
}

export async function freeSpace(): Promise<void> {
  index = null;
  await deleteFiles();
}
