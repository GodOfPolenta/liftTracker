// SPDX-License-Identifier: AGPL-3.0-or-later
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { load, sync } from "./lib/store";
import { startTreadmill } from "./lib/treadmill";
import { startUpdates } from "./lib/update";
import { startWatch } from "./lib/watch-link";
import "./styles.css";

void load().then(() => {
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

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  void navigator.serviceWorker.register("/sw.js");
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
