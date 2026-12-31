// SPDX-License-Identifier: AGPL-3.0-or-later
// One link or QR code that gives a profile, a gym and a group (docs/api.md, "Invitations"; ADR 0044).

import { capped } from "./flate";
import type { GymContents } from "./gyms";
import { uuidv7 } from "./ids";
import { fromBase64, line, MAX_NAME, text, toBase64 } from "./shared";
import type { Equipment } from "./types";

/** What an invitation says before anybody accepts. */
export interface Offer {
  from: string | null;
  many: boolean;
  gym: string | null;
  group: { name: string; coach: boolean } | null;
}

/** As whoever made it sees it. */
export interface Made {
  id: string;
  secret: string;
  max_people: number;
  used: number;
  created_at: string;
  expires_at: string;
  open: boolean;
  gym: { id: string; name: string } | null;
  group: { id: string; name: string } | null;
  people: { id: string; name: string; arrived_at: string }[];
}

export const isMany = (made: Pick<Made, "max_people">): boolean => made.max_people > 1;

/** The secret of an address; anything longer is what the app is given by `packJoin`. */
export const isSecret = (data: string): boolean => /^[\w-]{22}$/.test(data);

// The page of an invitation keeps who came in, so that opened again it goes on from there.

const KEPT = "lifttracker.invitation";

export interface Kept {
  secret: string;
  /** Says to the server that it is the same page. */
  key: string;
  name: string;
  /** The page of the store was opened: next comes the app. */
  installing?: boolean;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function kept(secret: string, store: Store = localStorage): Kept | null {
  try {
    const v = JSON.parse(store.getItem(KEPT) ?? "null") as Partial<Kept> | null;
    return v?.secret === secret && typeof v.key === "string" && typeof v.name === "string" ? { secret, key: v.key, name: v.name, ...(v.installing === true && { installing: true }) } : null;
  } catch {
    return null;
  }
}

/** Kept before asking: an answer that is lost on the way must not make a second profile, so a second try has the same key. */
export function keepNew(secret: string, name: string, store: Store = localStorage): Kept {
  // crypto.randomUUID is missing on an http address, which a server at home may have.
  const key = kept(secret, store)?.key ?? toBase64(crypto.getRandomValues(new Uint8Array(24)));
  return put({ secret, key, name }, store);
}

export function markInstalling(secret: string, store: Store = localStorage): void {
  const before = kept(secret, store);
  if (before) put({ ...before, installing: true }, store);
}

function put(made: Kept, store: Store): Kept {
  try {
    store.setItem(KEPT, JSON.stringify(made));
  } catch {
    // Without it the page only forgets who came in.
  }
  return made;
}

export function forget(store: Store = localStorage): void {
  try {
    store.removeItem(KEPT);
  } catch {
    // Nothing was kept.
  }
}

// What the app is given: it may be connected to another server, or to none, so the gym travels too.

export interface Join {
  secret: string;
  server: string;
  gym: GymContents;
}

const MAX_DATA = 60_000;
const MAX_UNPACKED = 200_000;
const MAX_STATIONS = 100;
const MAX_EQUIPMENT = 400;
const KINDS = ["barbell", "plate", "dumbbell_handle", "fixed_weight", "adjustable_dumbbell", "cable_stack", "machine", "bench", "rack", "band", "cardio", "other"];
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown, max: number): Record<string, unknown>[] => (Array.isArray(v) ? v.slice(0, max).filter(isObject) : []);

export async function packJoin(join: Join): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify([1, join.secret, join.server, join.gym]));
  return `z${toBase64(await capped(new CompressionStream("deflate-raw"), bytes, Infinity))}`;
}

/** Null for a link cut in half or that holds something else. */
export async function unpackJoin(data: string): Promise<Join | null> {
  try {
    if (!data.startsWith("z") || data.length > MAX_DATA) return null;
    const raw = await capped(new DecompressionStream("deflate-raw"), fromBase64(data.slice(1)), MAX_UNPACKED);
    const [version, secret, server, contents] = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)) as unknown[];
    const gym = cleanGym(contents);
    if (version !== 1 || typeof secret !== "string" || !isSecret(secret) || typeof server !== "string" || !gym) return null;
    const { protocol, origin } = new URL(server);
    return /^https?:$/.test(protocol) ? { secret, server: origin, gym } : null;
  } catch {
    return null;
  }
}

/** A gym written by somebody else, made again from what is known: anybody can write such a link. */
export function cleanGym(v: unknown): GymContents | null {
  if (!isObject(v)) return null;
  const name = line(v.name, MAX_NAME);
  if (!name) return null;
  const places = new Map<unknown, string>();
  const stations = list(v.stations, MAX_STATIONS).flatMap((s) => {
    const called = line(s.name, MAX_NAME);
    if (!called) return [];
    const id = uuidv7();
    places.set(s.id, id);
    const notes = text(s.notes, 500);
    return [{ id, name: called, ...(notes && { notes }) }];
  });
  const equipment = list(v.equipment, MAX_EQUIPMENT).flatMap((e): Equipment[] => {
    const kind = KINDS.find((k) => k === e.kind);
    const called = line(e.name, MAX_NAME);
    if (!kind || !called) return [];
    const quantity = typeof e.quantity === "number" && e.quantity >= 1 && e.quantity <= 1000 ? Math.round(e.quantity) : 1;
    return [{ id: uuidv7(), kind, name: called, quantity, station_id: places.get(e.station_id) ?? null, attributes: attributes(e.attributes) }];
  });
  const notes = text(v.notes, 2000);
  return { name, ...(notes && { notes }), stations, equipment };
}

function attributes(v: unknown): Record<string, unknown> {
  if (!isObject(v)) return {};
  const size = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 5000;
  return Object.fromEntries(
    Object.entries(v)
      .filter(([key]) => /^[a-z][a-z_]{0,39}$/.test(key))
      .slice(0, 20)
      .flatMap(([key, x]): [string, unknown][] => {
        if (typeof x === "boolean" || size(x)) return [[key, x]];
        if (Array.isArray(x)) return [[key, x.filter(size).slice(0, 20)]];
        const words = text(x, 500);
        return words ? [[key, words]] : [];
      }),
  );
}
