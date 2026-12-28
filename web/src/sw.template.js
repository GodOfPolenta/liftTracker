// SPDX-License-Identifier: AGPL-3.0-or-later
// Service worker: keeps the app's own files so it opens with no network. API calls are never
// cached here; the app keeps its data in IndexedDB. The files are named from the folder the app is in.
const CACHE = "lifttracker-__VERSION__";
const FILES = "__FILES__";

self.addEventListener("install", (event) => {
  // The names in assets/ change with their content; the others could come from the cache of the old version.
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((f) => (f.startsWith("./assets/") ? f : new Request(f, { cache: "reload" })))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("lifttracker-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  const home = new URL("./", self.registration.scope).href;
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  // Of the server, not files of the app: an assistant sends the browser to /oauth/ to sign in.
  if (/^\/(api\/|oauth\/|\.well-known\/|mcp$|healthz$)/.test(url.pathname)) return;
  const key = event.request.mode === "navigate" ? home : event.request;
  event.respondWith(caches.match(key, { cacheName: CACHE }).then((hit) => hit ?? fetch(event.request)));
});
