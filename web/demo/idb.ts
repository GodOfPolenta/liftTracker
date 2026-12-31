// SPDX-License-Identifier: AGPL-3.0-or-later
// Demo: the device's storage kept in memory, so every visit starts from the same data.
export type StoreName = "docs" | "outbox" | "kv";
const stores: Record<StoreName, Map<string, unknown>> = { docs: new Map(), outbox: new Map(), kv: new Map() };
export const put = (store: StoreName, key: string, value: unknown) => void stores[store].set(key, value);
export const kv = (key: string, value: unknown) => put("kv", key, value);
export const idb = {
  get: async <T>(store: StoreName, key: string) => stores[store].get(key) as T | undefined,
  set: async (store: StoreName, key: string, value: unknown) => put(store, key, value),
  setAll: async (entries: [store: StoreName, key: string, value: unknown][]) => entries.forEach((e) => put(...e)),
  replaceAll: async (entries: [store: StoreName, key: string, value: unknown][]) => entries.forEach((e) => put(...e)),
  delete: async (store: StoreName, key: string) => void stores[store].delete(key),
  entries: async <T>(store: StoreName) => [...stores[store]] as [string, T][],
  // Signing out of the demo starts it again.
  clear: async () => location.reload(),
};
// Nobody else can be looked at in the demo.
export const writeKv = async (_name: string, _values: Record<string, unknown>): Promise<void> => {};
export const forgetOthers = async (): Promise<void> => {};
