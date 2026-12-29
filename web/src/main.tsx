// SPDX-License-Identifier: AGPL-3.0-or-later
import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { answerInPage } from "./lib/api";
import { other } from "./lib/other";
import { host } from "./lib/host";
import { watchKeyboard } from "./lib/keyboard";
import { LOCAL_BUILD } from "./lib/local";
import { followHost, getState, load, sync } from "./lib/store";
import { followWorkout } from "./lib/live";
import { startPhone } from "./lib/phone";
import { startTreadmill } from "./lib/treadmill";
import { startUpdates } from "./lib/update";
import { recordingChanged, startWatch } from "./lib/watch-link";
import { OpenElsewhere } from "./views/Setup";
import "./styles.css";

/** The public demo (web/demo/): the same app over invented data, with no server. */
const prepared =
  import.meta.env.MODE === "demo"
    ? import("../demo/demo").then((demo) => demo.prepare())
    : import.meta.env.MODE === "serverless"
      ? Promise.all([import("./local/server"), import("./local/media"), import("./local/copy")]).then(([local, media, copy]) => {
          answerInPage((method, path) => local.answer(getState(), method, path), media.fetchAnimation);
          media.startAhead();
          copy.startCopy();
        })
      : Promise.resolve();

const root = createRoot(document.getElementById("root")!);
const show = (page: ReactNode) => root.render(<StrictMode>{page}</StrictMode>);

const begin = prepared.then(async () => {
  if (import.meta.env.MODE === "serverless") {
    const { hold } = await import("./local/window");
    if (!(await hold())) {
      await new Promise<void>((resolve) => show(<OpenElsewhere onHere={() => void hold(true).then(() => setTimeout(resolve, 300))} />));
    }
  }
  show(<App />);
});

watchKeyboard();
/** What a server left for the page inside the phone app (docs/app-host.md). */
let arrived: (() => Promise<void>) | null = null;

void begin.then(async () => {
  startPhone();
  if (import.meta.env.MODE === "serverless") {
    const hand = await import("./local/hand");
    hand.listenLeaving();
    arrived = await hand.takeHand();
  }
  await load();
  if (import.meta.env.MODE === "serverless") {
    await (await import("./local/copy")).followPage();
    // What cannot be stored stays with the app until the next start.
    await arrived?.().catch(() => undefined);
  }
  if (!LOCAL_BUILD && import.meta.env.MODE !== "demo") followWorkout();
  if (getState().token && !other()) void followHost(host()?.token?.());
  startTreadmill(recordingChanged);
  void startWatch();
  if (!(LOCAL_BUILD && host())) startUpdates();
  await sync();
  if (import.meta.env.MODE === "serverless" && arrived) await (await import("./local/hand")).offerAnimations();
});
addEventListener("online", () => void sync());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void sync();
});
setInterval(() => {
  if (document.visibilityState === "visible") void sync();
}, 60_000);

// Inside the phone apps the files are already on the device (docs/adr/0029).
if ("serviceWorker" in navigator && !(LOCAL_BUILD && host()) && ["production", "serverless"].includes(import.meta.env.MODE)) {
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
}
