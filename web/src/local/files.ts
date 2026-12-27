// SPDX-License-Identifier: AGPL-3.0-or-later
// Where the animations are kept: Cache Storage, or a database where a web view has none (docs/local-mode.md).

export interface Files {
  match: (url: string) => Promise<Response | undefined>;
  put: (url: string, response: Response) => Promise<void>;
  urls: () => Promise<string[]>;
}

const NAME = "animations";
const STORE = "files";

interface Row {
  body: ArrayBuffer;
  headers: [string, string][];
}

const inCache = (cache: Cache): Files => ({
  match: (url) => cache.match(url),
  put: (url, response) => cache.put(url, response),
  urls: async () => (await cache.keys()).map((r) => r.url),
});

function inDatabase(db: IDBDatabase): Files {
  const run = <T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
    new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = ask(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  return {
    match: async (url) => {
      const row = await run<Row | undefined>("readonly", (s) => s.get(url));
      return row && new Response(row.body, { headers: row.headers });
    },
    put: async (url, response) => {
      const row: Row = { body: await response.arrayBuffer(), headers: [...response.headers] };
      await run("readwrite", (s) => s.put(row, url));
    },
    urls: async () => (await run("readonly", (s) => s.getAllKeys())).map(String),
  };
}

let opening: Promise<IDBDatabase> | null = null;

function database(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

/** Null on browsers that keep no files, as in a private window. */
export async function openFiles(): Promise<Files | null> {
  // A web view may have Cache Storage and refuse it to the address of an app.
  const cache = await globalThis.caches?.open(NAME).catch(() => null);
  if (cache) return inCache(cache);
  try {
    return inDatabase(await database());
  } catch {
    opening = null;
    return null;
  }
}

export async function deleteFiles(): Promise<void> {
  await globalThis.caches?.delete(NAME).catch(() => false);
  const db = await opening?.catch(() => null);
  db?.close();
  opening = null;
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(NAME);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}
