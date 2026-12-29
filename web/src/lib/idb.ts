// SPDX-License-Identifier: AGPL-3.0-or-later
// Minimal promise wrapper over IndexedDB: three key-value stores.

import { other, databaseOf, isDatabaseOfOther } from "./other";

export type StoreName = "docs" | "outbox" | "kv";
const STORES: StoreName[] = ["docs", "outbox", "kv"];

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= openNamed(databaseOf(other()));
  return opening;
}

function openNamed(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      for (const s of STORES) if (!request.result.objectStoreNames.contains(s)) request.result.createObjectStore(s);
    };
    request.onsuccess = () => {
      // A connection the browser closed is opened again at the next write.
      request.result.onclose = () => (opening = null);
      resolve(request.result);
    };
    request.onerror = () => reject(request.error ?? new Error("IndexedDB is not available"));
  });
}

/** Prepares the database of another person, before the page starts again on it. */
export async function writeKv(name: string, values: Record<string, unknown>): Promise<void> {
  const db = await openNamed(name);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("kv", "readwrite");
    for (const [key, value] of Object.entries(values)) tx.objectStore("kv").put(value, key);
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
  });
  db.close();
}

/** Deletes what is left of the people looked at. */
export async function forgetOthers(): Promise<void> {
  // Not every browser can list them; leaving a person already empties theirs.
  const all = (await indexedDB.databases?.().catch(() => [])) ?? [];
  for (const { name } of all) if (isDatabaseOfOther(name)) indexedDB.deleteDatabase(name);
}

function run<T>(store: StoreName, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const request = f(tx.objectStore(store));
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
        tx.onabort = () => reject(tx.error ?? new Error("IndexedDB write aborted"));
      }),
  );
}

function write(entries: [store: StoreName, key: string, value: unknown][], anew: boolean): Promise<void> {
  return open().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORES, "readwrite");
        if (anew) for (const s of STORES) tx.objectStore(s).clear();
        for (const [store, key, value] of entries) tx.objectStore(store).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
      }),
  );
}

export const idb = {
  get: <T>(store: StoreName, key: string) => run<T | undefined>(store, "readonly", (s) => s.get(key)),
  set: (store: StoreName, key: string, value: unknown) => run(store, "readwrite", (s) => s.put(value, key)),
  /** All of them or none, whatever store they go to. */
  setAll: (entries: [store: StoreName, key: string, value: unknown][]) => write(entries, false),
  /** The same, in place of everything there was. */
  replaceAll: (entries: [store: StoreName, key: string, value: unknown][]) => write(entries, true),
  delete: (store: StoreName, key: string) => run(store, "readwrite", (s) => s.delete(key)),
  entries: async <T>(store: StoreName): Promise<[string, T][]> => {
    const [keys, values] = await Promise.all([
      run<IDBValidKey[]>(store, "readonly", (s) => s.getAllKeys()),
      run<T[]>(store, "readonly", (s) => s.getAll()),
    ]);
    return keys.map((k, i) => [String(k), values[i] as T]);
  },
  clear: async () => {
    for (const s of STORES) await run(s, "readwrite", (st) => st.clear());
  },
};
