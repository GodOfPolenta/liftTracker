// SPDX-License-Identifier: AGPL-3.0-or-later
// Minimal promise wrapper over IndexedDB: three key-value stores.

const NAME = "lifttracker";
export type StoreName = "docs" | "outbox" | "kv";
const STORES: StoreName[] = ["docs", "outbox", "kv"];

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => {
      for (const s of STORES) if (!request.result.objectStoreNames.contains(s)) request.result.createObjectStore(s);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB is not available"));
  });
  return opening;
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

export const idb = {
  get: <T>(store: StoreName, key: string) => run<T | undefined>(store, "readonly", (s) => s.get(key)),
  set: (store: StoreName, key: string, value: unknown) => run(store, "readwrite", (s) => s.put(value, key)),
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
