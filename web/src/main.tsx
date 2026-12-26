// SPDX-License-Identifier: AGPL-3.0-or-later
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { answerInPage } from "./lib/api";
import { other } from "./lib/other";
import { host } from "./lib/host";
import { followHost, getState, load, sync } from "./lib/store";
import { startTreadmill } from "./lib/treadmill";
import { startUpdates } from "./lib/update";
import { startWatch } from "./lib/watch-link";
import "./styles.css";

/** The public demo (web/demo/): the same app over invented data, with no server. */
const prepared =
  import.meta.env.MODE === "demo"
    ? import("../demo/demo").then((demo) => demo.prepare())
    : import.meta.env.MODE === "serverless"
      ? import("./local/server").then((local) => answerInPage((method, path) => local.answer(getState(), method, path)))
      : Promise.resolve();

void prepared.then(load).then(() => {
  if (getState().token && !other()) void followHost(host()?.token?.());
  startTreadmill();
  void startWatch();
  startUpdates();
  return sync();
});
addEventListener("online", () => void sync());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void sync();
});
setInterval(() => {
  if (document.visibilityState === "visible") void sync();
}, 60_000);

if ("serviceWorker" in navigator && ["production", "serverless"].includes(import.meta.env.MODE)) {
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
