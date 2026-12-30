// SPDX-License-Identifier: AGPL-3.0-or-later
// App state: documents kept in memory and in IndexedDB, an outbox of changes to send, and the
// sync engine that talks to the backend when it can (ADR 0016).

import { ApiFailure, type ApiResult, NOT_JSON, request } from "./api";
import { other, type Other, databaseOf, restartAs } from "./other";
import { type Backup, makeBackup, type Restored, toAdd, toRestore } from "./backup";
import { forgetOthers, idb, writeKv } from "./idb";
import { nowIso, uuidv7 } from "./ids";
import { host } from "./host";
import { LOCAL_BUILD, LOCAL_TOKEN } from "./local";
import { deviceLabel } from "./pairing";
import { type Change, docKey, endpoint, planPull, pushOutcome } from "./sync";
import type { DocKind, Exercise, Gym, Measurement, Profile, Proposal, Routine, Workout } from "./types";

export interface Me {
  id: string;
  name: string;
  /** As it was when this device signed in. */
  role?: string;
  token: { scope: string; actor: string };
}

export type SyncStatus = "idle" | "syncing" | "offline" | "error" | "unauthorized";

export interface State {
  ready: boolean;
  /** The storage of the device could not be read at the start: what it holds is not known. */
  unreadable: boolean;
  token: string | null;
  me: Me | null;
  profile: Profile;
  /** The finished workout being corrected, as it was before. */
  reopened: Workout | null;
  workouts: Map<string, Workout>;
  routines: Map<string, Routine>;
  gyms: Map<string, Gym>;
  exercises: Map<string, Exercise>;
  /** Those typed on this device; the server has the others. */
  measurements: Map<string, Measurement>;
  proposals: Proposal[];
  /** Keys ("kind:id") of local changes not yet stored by the server. */
  pending: Set<string>;
  /** Keys the server refused, with its message. */
  failed: Map<string, string>;
  activeWorkoutId: string | null;
  sync: { status: SyncStatus; message: string | null; at: number | null };
  /** When the last backup file was made on this device. */
  backupAt: number | null;
  /** What the phone app handed over is still on its way to the server (docs/app-host.md). */
  phoneMoving: boolean;
}

type Doc = Workout | Routine | Gym | Profile | Exercise | Measurement;

let state: State = {
  ready: false,
  unreadable: false,
  token: null,
  me: null,
  profile: {},
  reopened: null,
  workouts: new Map(),
  routines: new Map(),
  gyms: new Map(),
  exercises: new Map(),
  measurements: new Map(),
  proposals: [],
  pending: new Set(),
  failed: new Map(),
  activeWorkoutId: null,
  sync: { status: "idle", message: null, at: null },
  backupAt: null,
  phoneMoving: false,
};
const listeners = new Set<() => void>();

function set(patch: Partial<State>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export function getState(): State {
  return state;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function persistError(e: unknown): void {
  set({ sync: { status: "error", message: `storage: ${e instanceof Error ? e.message : String(e)}`, at: Date.now() } });
}

function placeDoc(kind: DocKind, doc: Doc): Partial<State> {
  const id = (doc as { id: string }).id;
  if (kind === "workout") return { workouts: new Map(state.workouts).set(id, doc as Workout) };
  if (kind === "routine") return { routines: new Map(state.routines).set(id, doc as Routine) };
  if (kind === "gym") return { gyms: new Map(state.gyms).set(id, doc as Gym) };
  if (kind === "exercise") return { exercises: new Map(state.exercises).set(id, { ...(doc as Exercise), source: "custom" }) };
  if (kind === "measurement") return { measurements: new Map(state.measurements).set(id, doc as Measurement) };
  return { profile: doc as Profile };
}

// The demo may be on the same site as the app without a server, and its data are invented.
const LEFT = `${databaseOf(other())}${import.meta.env.MODE === "demo" ? ".demo" : ""}.left`;

/** For a page being closed or reloaded, where the database may not finish: kept aside until the next start. */
export function saveLeaving(kind: "routine" | "gym", doc: Routine | Gym): void {
  try {
    localStorage.setItem(LEFT, JSON.stringify({ kind, doc }));
  } catch {
    // No room or no permission: save() below is still tried.
  }
  save(kind, doc);
}

function restoreLeft(): void {
  const text = localStorage.getItem(LEFT);
  if (text === null) return;
  localStorage.removeItem(LEFT);
  const { kind, doc } = JSON.parse(text) as { kind: "routine" | "gym"; doc: Routine | Gym };
  const kept = (kind === "routine" ? state.routines : state.gyms).get(doc.id);
  if (state.token && (!kept || Date.parse(kept.updated_at) < Date.parse(doc.updated_at))) save(kind, doc);
}

/** Loads everything kept on the device. Call once at start. */
export async function load(): Promise<void> {
  try {
    const [docs, outbox, kv] = await Promise.all([
      idb.entries<Doc>("docs"),
      idb.entries<{ error?: string }>("outbox"),
      idb.entries<unknown>("kv"),
    ]);
    const values = new Map(kv);
    const next: Partial<State> = {
      workouts: new Map(),
      routines: new Map(),
      gyms: new Map(),
      measurements: new Map(),
      exercises: new Map(((values.get("catalog") as Exercise[] | undefined) ?? []).map((e) => [e.id, e])),
    };
    for (const [key, doc] of docs) {
      const kind = key.slice(0, key.indexOf(":")) as DocKind;
      const id = key.slice(key.indexOf(":") + 1);
      if (kind === "workout") next.workouts!.set(id, doc as Workout);
      else if (kind === "routine") next.routines!.set(id, doc as Routine);
      else if (kind === "gym") next.gyms!.set(id, doc as Gym);
      else if (kind === "exercise") next.exercises!.set(id, { ...(doc as Exercise), source: "custom" });
      else if (kind === "measurement") next.measurements!.set(id, doc as Measurement);
      else if (kind === "profile") next.profile = doc as Profile;
    }
    set({
      ...next,
      ready: true,
      token: (values.get("token") as string | undefined) ?? null,
      me: (values.get("me") as Me | undefined) ?? null,
      proposals: (values.get("proposals") as Proposal[] | undefined) ?? [],
      activeWorkoutId: (values.get("activeWorkoutId") as string | undefined) ?? null,
      reopened: (values.get("reopened") as Workout | undefined) ?? null,
      backupAt: (values.get("backupAt") as number | undefined) ?? null,
      phoneMoving: values.get("phoneMoving") === true,
      pending: new Set(outbox.filter(([, v]) => !v.error).map(([k]) => k)),
      failed: new Map(outbox.filter(([, v]) => v.error).map(([k, v]) => [k, v.error!])),
    });
    restoreLeft();
  } catch (e) {
    set({ ready: true, unreadable: true });
    persistError(e);
  }
}

/** Checks a token against the server and keeps it on this device. */
export async function signIn(token: string): Promise<void> {
  const result = await request<Me & { profile: Profile }>(token, "GET", "/api/v1/me");
  const { profile, ...me } = result.body;
  await idb.set("kv", "token", token);
  await idb.set("kv", "me", me);
  // Workouts recorded away from home wait here for the server: the browser should not empty the storage meanwhile.
  void navigator.storage?.persist?.().catch(() => false);
  set({ token, me, profile: state.pending.has(docKey("profile", me.id)) ? state.profile : profile });
  void sync();
}

export interface SetupState {
  /** The server has no user yet. */
  needed: boolean;
  code_required: boolean;
}

export async function setupState(): Promise<SetupState> {
  return (await request<SetupState>(null, "GET", "/api/v1/setup")).body;
}

/** Keeps the token this device was given. What it holds of another person goes away first: it is not theirs. */
async function connected(given: { token: string; user: { id: string } }): Promise<void> {
  if (state.me && state.me.id !== given.user.id) await signOut();
  await signIn(given.token);
}

const label = () => deviceLabel(navigator.userAgent, navigator.maxTouchPoints);

/** Creates the first person of a new server and connects this device. */
export async function createFirst(name: string, setupCode?: string): Promise<void> {
  const body = { name, label: label(), ...(setupCode === undefined ? {} : { setup_code: setupCode }) };
  await connected((await request<{ token: string; user: { id: string } }>(null, "POST", "/api/v1/setup", body)).body);
}

/** Connects this device with a code shown by another one. */
export async function claimCode(code: string): Promise<void> {
  await connected((await request<{ token: string; user: { id: string } }>(null, "POST", "/api/v1/pairings/claim", { code, label: label() })).body);
}

/**
 * Inside the Android app the page is the same person as the app, which may have been connected again since.
 * Changing person waits until everything of the one before is on the server.
 */
export async function followHost(known: string | undefined): Promise<void> {
  if (!known || (known === state.token && state.sync.status !== "unauthorized")) return;
  try {
    const { id } = (await request<Me>(known, "GET", "/api/v1/me")).body;
    if (state.me && state.me.id !== id) {
      await sync();
      if (state.pending.size > 0 || state.failed.size > 0 || state.activeWorkoutId) return;
      await signOut();
    }
    await signIn(known);
  } catch {
    // No network, or the app's token is not valid either: the page stays as it is.
  }
}

/** Forgets the token and everything stored on this device. Data already on the server stays there. */
export async function signOut(): Promise<void> {
  await idb.clear();
  await forgetOthers();
  localStorage.removeItem(LEFT);
  // The copy of the phone app goes before the first page looks for it.
  if (LOCAL_BUILD) host()?.copyKeep?.("");
  set({
    token: null,
    me: null,
    profile: {},
    workouts: new Map(),
    routines: new Map(),
    gyms: new Map(),
    exercises: new Map(),
    measurements: new Map(),
    proposals: [],
    pending: new Set(),
    failed: new Map(),
    activeWorkoutId: null,
    reopened: null,
    sync: { status: "idle", message: null, at: null },
    backupAt: null,
    phoneMoving: false,
  });
}

/** What someone new starts with, as `_first_profile` of the backend (docs/data-model.md, `user`). */
const NEW_PROFILE: Profile = { animation_gear: "gym", push_speed: false };

/** Begins without a server: this device becomes the only place of the data (docs/local-mode.md).
 *  `kept`: the backup is the copy of the phone app, which is not a file somewhere else. */
export async function startLocal(name: string, backup?: Backup, kept = false): Promise<void> {
  // What is there but could not be read would be taken for missing.
  if (state.unreadable || state.token) throw new Error("already begun");
  const me: Me = { id: uuidv7(), name: name || backup?.name || "", token: { scope: "read_write", actor: "user" } };
  // The browser may still say no; then it can empty the storage when the disk is full.
  void navigator.storage?.persist?.().catch(() => false);
  const profile: Profile = backup ? backup.profile : { ...NEW_PROFILE, id: me.id, updated_at: nowIso() };
  const kv = { me, token: LOCAL_TOKEN, ...(backup && !kept && { backupAt: Date.parse(backup.created_at) || Date.now() }) };
  await take(backup ? toRestore(backup, state, nowIso()) : [], false, [
    ...Object.entries(kv).map(([key, value]): Write => ["kv", key, value]),
    ["docs", docKey("profile", me.id), profile],
  ]);
  set({ ...kv, profile });
  await sync();
}

type Write = Parameters<typeof idb.setAll>[0][number];

/** Stores documents in one go, so that a full disk leaves everything as it was, and only then shows them. */
async function take(docs: Restored[], send: boolean, more: Write[] = []): Promise<void> {
  const queued = send ? docs.map(([kind, doc]): Write => ["outbox", docKey(kind, doc.id), { queued_at: nowIso() }]) : [];
  await idb.setAll([...docs.map(([kind, doc]): Write => ["docs", docKey(kind, doc.id), doc]), ...queued, ...more]);
  const next = { workouts: new Map(state.workouts), routines: new Map(state.routines), gyms: new Map(state.gyms), exercises: new Map(state.exercises), measurements: new Map(state.measurements) };
  const pending = new Set(state.pending);
  const failed = new Map(state.failed);
  for (const [kind, doc] of docs) {
    if (kind === "workout") next.workouts.set(doc.id, doc as Workout);
    else if (kind === "routine") next.routines.set(doc.id, doc as Routine);
    else if (kind === "gym") next.gyms.set(doc.id, doc as Gym);
    else if (kind === "measurement") next.measurements.set(doc.id, doc as Measurement);
    else next.exercises.set(doc.id, { ...(doc as Exercise), source: "custom" });
    if (send) pending.add(docKey(kind, doc.id));
    if (send) failed.delete(docKey(kind, doc.id));
  }
  set({ ...next, pending, failed });
}

/** Adds the documents of a backup to those here, and to the server if there is one. Says how many were taken. */
export async function restoreBackup(backup: Backup): Promise<number> {
  const docs = toRestore(backup, state, nowIso(), state.activeWorkoutId);
  const send = state.token !== LOCAL_TOKEN;
  await take(docs, send);
  if (send) scheduleSync(0);
  return docs.length;
}

/** Adds what is on the phone to this server's data, and remembers that it is on its way. */
export async function takePhone(copy: Backup): Promise<void> {
  await take(toAdd(copy, state, nowIso(), state.activeWorkoutId, state.me?.id), true, [["kv", "phoneMoving", true]]);
  set({ phoneMoving: true });
  scheduleSync(0);
}

/** Everything went: the phone's data count as moved. */
async function phoneMoved(): Promise<void> {
  if (!state.phoneMoving || state.pending.size > 0 || state.failed.size > 0) return;
  host()?.copyTaken?.();
  set({ phoneMoving: false });
  await idb.delete("kv", "phoneMoving");
}

/** Everything of this person for a phone without a server, after a sync. `complete`: the server gave all it has. */
export async function takeAway(): Promise<{ backup: Backup; complete: boolean }> {
  await sync();
  // The one that was running may have begun before the last change.
  if (state.pending.size > 0) await sync();
  const measurements = new Map(state.measurements);
  let complete = state.sync.status === "idle";
  try {
    // Only those typed on this device are here.
    const list = (await ask<{ measurements: Measurement[] }>(state.token!, "GET", "/api/v1/measurements")).body.measurements;
    for (const m of list) if (!measurements.has(m.id) || !state.pending.has(docKey("measurement", m.id))) measurements.set(m.id, m);
  } catch {
    complete = false;
  }
  return { backup: makeBackup({ ...state, measurements }, state.me?.name ?? "", nowIso()), complete };
}

/** Stores what a server left for this phone, before anything is read or shown. False when it must be added after `load`. */
export async function beginWith(backup: Backup, replace: boolean): Promise<boolean> {
  const [begun, busy, known] = await Promise.all([idb.get<string>("kv", "token"), idb.get<string>("kv", "activeWorkoutId"), idb.get<Me>("kv", "me")]);
  if (begun && (busy || !replace)) return false;
  const me: Me = { id: known?.id ?? uuidv7(), name: backup.name || known?.name || "", token: { scope: "read_write", actor: "user" } };
  const none = { workouts: new Map(), routines: new Map(), gyms: new Map(), exercises: new Map(), measurements: new Map() };
  void navigator.storage?.persist?.().catch(() => false);
  await idb.replaceAll([
    ...toRestore(backup, none, nowIso()).map(([kind, doc]): Write => ["docs", docKey(kind, doc.id), doc]),
    ["docs", docKey("profile", me.id), backup.profile],
    ["kv", "me", me],
    ["kv", "token", LOCAL_TOKEN],
    // The server has them too.
    ["kv", "backupAt", Date.parse(backup.created_at) || Date.now()],
  ]);
  return true;
}

/** Adds what the copy of the phone app has and this page lost: a save that failed left the page behind it. */
export async function addKept(copy: Backup): Promise<void> {
  const here = { workout: state.workouts, routine: state.routines, gym: state.gyms, exercise: state.exercises, measurement: state.measurements };
  const docs = toRestore(copy, state, nowIso(), state.reopened?.id).filter(([kind, doc]) => !here[kind as keyof typeof here].get(doc.id)?.deleted_at);
  if (docs.length === 0) return;
  // It was finished: only here it still looks in progress.
  const finished = docs.some(([kind, doc]) => kind === "workout" && doc.id === state.activeWorkoutId);
  await take(docs, false, finished ? [["kv", "activeWorkoutId", null]] : []);
  if (finished) set({ activeWorkoutId: null });
}

/** `at`: when the file was put together; what was finished later is not in it. */
export function backupMade(at: number): void {
  set({ backupAt: at });
  idb.set("kv", "backupAt", at).catch(persistError);
}

/** Opens someone who shares with this person: the page starts again with that person's data. */
export async function openOther(person: Other): Promise<void> {
  if (!state.token) return;
  const token = { scope: "read_write", actor: person.level };
  await writeKv(databaseOf(person), { token: state.token, me: { id: person.id, name: person.name, token } });
  // A coach comes to write the routines, a friend to see what was done.
  restartAs(person, person.level === "coach" ? "/routines" : "/history");
}

/** Back to oneself. What was read of the person is deleted from this device. */
export async function leaveOther(path = "/people"): Promise<void> {
  await idb.clear();
  localStorage.removeItem(LEFT);
  restartAs(null, path);
}

/** What a coach may write for someone else (docs/api.md, "Seeing someone else"); a friend nothing. */
const COACH_WRITES: readonly DocKind[] = ["routine", "exercise"];

/**
 * Stores a document on the device and, unless `local` is set, queues it for the server.
 * The workout in progress is kept local until it is finished.
 */
export function save(kind: DocKind, doc: Doc, options: { local?: boolean } = {}): void {
  // Without a server there is nobody to send it to.
  if (state.token === LOCAL_TOKEN) options = { local: true };
  if (other() && !(other()!.level === "coach" && COACH_WRITES.includes(kind))) return;
  const id = kind === "profile" ? (state.me?.id ?? "me") : (doc as { id: string }).id;
  const key = docKey(kind, id);
  const patch = placeDoc(kind, doc);
  if (!options.local) {
    const failed = new Map(state.failed);
    failed.delete(key);
    patch.pending = new Set(state.pending).add(key);
    patch.failed = failed;
  }
  set(patch);
  const writes: Promise<unknown>[] = [idb.set("docs", key, doc)];
  if (!options.local) writes.push(idb.set("outbox", key, { queued_at: nowIso() }));
  Promise.all(writes).then(() => {
    if (!options.local) scheduleSync();
  }, persistError);
}

export function setActiveWorkout(id: string | null): void {
  set({ activeWorkoutId: id });
  (id === null ? idb.delete("kv", "activeWorkoutId") : idb.set("kv", "activeWorkoutId", id)).catch(persistError);
}

/** The workout in progress, if this device really has it. */
export function activeWorkout(s: State = state): Workout | undefined {
  const w = s.activeWorkoutId ? s.workouts.get(s.activeWorkoutId) : undefined;
  return w?.deleted_at ? undefined : w;
}

/** What only this device has: changes not stored by the server and the workout in progress. */
export function unsent(s: State = state): number {
  const only = new Set([...s.pending, ...s.failed.keys()]);
  if (activeWorkout(s)) only.add(docKey("workout", s.activeWorkoutId!));
  return only.size;
}

/** Opens a finished workout again to correct it. It stays as it was on the server until it is finished again. */
export function reopenWorkout(w: Workout): void {
  set({ reopened: w });
  idb.set("kv", "reopened", w).catch(persistError);
  save("workout", { ...w, ended_at: null }, { local: true });
  setActiveWorkout(w.id);
}

/** Forgets the copy kept while a finished workout is being corrected. */
export function closeReopened(): void {
  set({ reopened: null });
  idb.delete("kv", "reopened").catch(persistError);
}

/** Removes a workout that was never sent (the one in progress, when the user discards it); one reopened goes back to how it was. */
export function discardLocalWorkout(id: string): void {
  if (state.reopened?.id === id) {
    save("workout", state.reopened, { local: true });
    setActiveWorkout(null);
    closeReopened();
    return;
  }
  const workouts = new Map(state.workouts);
  workouts.delete(id);
  const wasActive = state.activeWorkoutId === id;
  set({ workouts, activeWorkoutId: wasActive ? null : state.activeWorkoutId });
  Promise.all([idb.delete("docs", docKey("workout", id)), ...(wasActive ? [idb.delete("kv", "activeWorkoutId")] : [])]).catch(persistError);
}

let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let again = false;
/** The built-in catalog comes with the server and is not in the changes feed: asked for once after each start. */
let catalogChecked = false;

export function scheduleSync(delayMs = 800): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void sync(), delayMs);
}

/** Pushes the outbox, then pulls what changed on the server. Safe to call at any time. */
export function sync(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = runSync().finally(() => {
    running = null;
    if (again) {
      again = false;
      scheduleSync(200);
    }
  });
  return running;
}

function localDoc(kind: DocKind, id: string): Doc | undefined {
  if (kind === "workout") return state.workouts.get(id);
  if (kind === "routine") return state.routines.get(id);
  if (kind === "gym") return state.gyms.get(id);
  if (kind === "exercise") return state.exercises.get(id);
  if (kind === "measurement") return state.measurements.get(id);
  return state.profile;
}

async function settle(key: string, error?: string): Promise<void> {
  const pending = new Set(state.pending);
  const failed = new Map(state.failed);
  pending.delete(key);
  if (error === undefined) {
    failed.delete(key);
    await idb.delete("outbox", key);
  } else {
    failed.set(key, error);
    await idb.set("outbox", key, { error });
  }
  set({ pending, failed });
}

const SYNC_TIMEOUT_MS = 30_000;

/**
 * A request of the sync. On another network the server's address may be some other device, whose answer must not
 * be taken for "stored" or "refused": the server always answers with JSON.
 */
async function ask<T>(token: string, method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<ApiResult<T>> {
  let result: ApiResult<T>;
  try {
    result = await request<T>(token, method, path, body, headers, SYNC_TIMEOUT_MS);
  } catch (e) {
    if (e instanceof ApiFailure && e.code === NOT_JSON) throw new ApiFailure(null, "offline", "something else answered");
    throw e;
  }
  if (result.status !== 304 && (result.body === null || typeof result.body !== "object")) throw new ApiFailure(null, "offline", "something else answered");
  return result;
}

async function download(token: string, kind: DocKind, id: string): Promise<void> {
  const path = kind === "profile" ? "/api/v1/me" : endpoint(kind, id);
  const result = await ask<Record<string, unknown>>(token, "GET", path);
  const doc = (kind === "profile" ? result.body.profile : result.body) as Doc;
  set(placeDoc(kind, doc));
  await idb.set("docs", docKey(kind, id), doc);
}

async function push(token: string): Promise<void> {
  for (const key of [...state.pending]) {
    const kind = key.slice(0, key.indexOf(":")) as DocKind;
    const id = key.slice(key.indexOf(":") + 1);
    const doc = localDoc(kind, id);
    if (!doc) {
      await settle(key);
      continue;
    }
    let status: number | null;
    let message = "";
    try {
      status = (await ask(token, "PUT", endpoint(kind, id), doc)).status;
    } catch (e) {
      if (!(e instanceof ApiFailure)) throw e;
      status = e.status;
      message = e.message;
    }
    const outcome = pushOutcome(status);
    if (outcome === "done") {
      // A change made while the request was in flight stays queued: its updated_at is newer.
      if (localDoc(kind, id) === doc) await settle(key);
    } else if (outcome === "replace" && kind === "measurement") {
      // The server's own is read from its list, never downloaded.
      const measurements = new Map(state.measurements);
      measurements.delete(id);
      set({ measurements });
      await idb.delete("docs", key);
      await settle(key);
    } else if (outcome === "replace" && kind === "exercise") {
      // The server's own comes with the catalog, read whole again.
      await idb.delete("docs", key);
      await idb.delete("kv", "catalogEtag");
      catalogChecked = false;
      await settle(key);
    } else if (outcome === "replace") {
      await download(token, kind, id);
      await settle(key);
    } else if (outcome === "failed") {
      await settle(key, message);
    } else {
      throw new ApiFailure(status, outcome === "unauthorized" ? "unauthorized" : "offline", message);
    }
  }
}

async function refreshCatalog(token: string): Promise<void> {
  const etag = await idb.get<string>("kv", "catalogEtag");
  const headers: Record<string, string> = etag && state.exercises.size > 0 ? { "If-None-Match": etag } : {};
  const result = await ask<{ exercises: Exercise[] }>(token, "GET", "/api/v1/exercises", undefined, headers);
  if (result.status === 304) return;
  const list = result.body.exercises.filter((e) => !e.deleted_at);
  // One made here that the server does not have yet stays.
  const waiting = [...state.exercises.values()].filter((e) => state.pending.has(docKey("exercise", e.id)));
  set({ exercises: new Map([...list, ...waiting].map((e) => [e.id, e])) });
  await idb.set("kv", "catalog", list);
  if (result.etag) await idb.set("kv", "catalogEtag", result.etag);
}

async function refreshProposals(token: string): Promise<void> {
  if (other()?.level === "friend") return;
  const result = await ask<{ proposals: Proposal[] }>(token, "GET", "/api/v1/proposals?status=pending");
  set({ proposals: result.body.proposals });
  await idb.set("kv", "proposals", result.body.proposals);
}

async function pull(token: string): Promise<void> {
  let cursor = (await idb.get<number>("kv", "cursor")) ?? 0;
  const first = cursor === 0;
  let catalog = first || !catalogChecked || state.exercises.size === 0;
  let proposals = first;
  for (;;) {
    const page = await ask<{ changes: Change[]; next: number; more: boolean }>(
      token,
      "GET",
      `/api/v1/changes?since=${cursor}&limit=500`,
    );
    const plan = planPull(page.body.changes, state.pending);
    // A few at a time: a long history from far away would take minutes one by one.
    for (let i = 0; i < plan.fetch.length; i += 6) await Promise.all(plan.fetch.slice(i, i + 6).map((item) => download(token, item.kind, item.id)));
    if (plan.profile && state.me) await download(token, "profile", state.me.id);
    catalog ||= plan.catalog;
    proposals ||= plan.proposals;
    cursor = page.body.next;
    await idb.set("kv", "cursor", cursor);
    if (!page.body.more) break;
  }
  if (catalog) await refreshCatalog(token);
  catalogChecked = true;
  if (proposals) await refreshProposals(token);
}

/** Without a server the catalog is a file of the app, read again when an update brings another one. */
export async function readCatalog(): Promise<void> {
  if (state.exercises.size > 0 && (await idb.get("kv", "catalogEtag")) === import.meta.env.VITE_CATALOG) return;
  const response = await fetch(`${import.meta.env.BASE_URL}catalog.json`);
  if (!response.ok) throw new ApiFailure(null, "offline", "the catalog cannot be read");
  const { exercises } = (await response.json()) as { exercises: Exercise[] };
  const own = [...state.exercises.values()].filter((e) => e.source === "custom");
  set({ exercises: new Map([...exercises, ...own].map((e) => [e.id, e])) });
  await idb.set("kv", "catalog", exercises);
  await idb.set("kv", "catalogEtag", import.meta.env.VITE_CATALOG);
}

async function runSync(): Promise<void> {
  const token = state.token;
  if (!token) return;
  if (LOCAL_BUILD && token === LOCAL_TOKEN) {
    await readCatalog().catch((e: unknown) => set({ sync: { status: "offline", message: String(e), at: null } }));
    return;
  }
  set({ sync: { ...state.sync, status: "syncing" } });
  try {
    await push(token);
    await pull(token);
    set({ sync: { status: "idle", message: null, at: Date.now() } });
    await phoneMoved();
  } catch (e) {
    if (other() && e instanceof ApiFailure && (e.status === 401 || e.code === "not_shared")) {
      // The person has taken the consent back, or this device has been disconnected.
      await leaveOther();
    } else if (e instanceof ApiFailure && e.status === 401) {
      set({ sync: { status: "unauthorized", message: e.message, at: Date.now() } });
    } else if (e instanceof ApiFailure && (e.status === null || e.status >= 500)) {
      set({ sync: { status: "offline", message: e.message, at: state.sync.at } });
    } else {
      set({ sync: { status: "error", message: e instanceof Error ? e.message : String(e), at: Date.now() } });
    }
  }
}

/** Approves or rejects a routine proposal. Needs the server. */
export async function decideProposal(id: string, decision: "approve" | "reject"): Promise<void> {
  if (!state.token) return;
  await request(state.token, "POST", `/api/v1/proposals/${id}/decision`, { decision });
  set({ proposals: state.proposals.filter((p) => p.id !== id) });
  await sync();
}
