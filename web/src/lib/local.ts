// SPDX-License-Identifier: AGPL-3.0-or-later
// The app without a server (docs/local-mode.md): `npm run build:local`.

/** This build keeps everything on the device, and its requests are answered in the page (src/local/server.ts). */
export const LOCAL_BUILD = import.meta.env.MODE === "serverless";

/** In place of a token on a device that has started without a server. It never leaves the page. */
export const LOCAL_TOKEN = "local";

/** There is a real server, with other people on it: not the app alone, not the public demo. */
export const SERVER = !LOCAL_BUILD && import.meta.env.MODE !== "demo";
