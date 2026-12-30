// SPDX-License-Identifier: AGPL-3.0-or-later
// Draws the screens in screens/, to look at them without Garmin's simulator. The fonts are not the watch's.
import { mkdirSync, writeFileSync } from "node:fs";
import { answer, Watch } from "./watch.mjs";

const base = answer().w;
const only = (i, change = {}) => ({ s: [base.s[i].map((v, c) => change[c] ?? v)] });
const start = (options, change) => {
  const w = new Watch(options).wait(1).reply(200, answer(change)).wait(3, 118);
  const { wait } = w;
  // From here the phone answers every request.
  w.wait = (seconds, bpm) => {
    for (let i = 0; i < seconds; i++) wait.call(w, 1, bpm).reply(200, { v: 100 });
    return w;
  };
  return w;
};

const served = (options, code, data) => {
  const w = new Watch(options).wait(1);
  w.signedIn({ address: "gym.example.org", key: "k" });
  return w.wait(1).reply(code, data);
};

const scenes = {
  set: (o) => start(o),
  reps: (o) => { const w = start(o); w.key("back"); return w; },
  rest: (o) => { const w = start(o); w.key("start"); return w.wait(40, 124); },
  undo: (o) => { const w = start(o); w.key("start"); return w.wait(2, 124); },
  over: (o) => { const w = start(o); w.key("start"); return w.wait(121, 104); },
  superset: (o) => start(o, { x: [["Chest supported row", 1, "kg per side of the bar", "reps each side", 0, "Superset A1"]], s: base.s.slice(0, 4) }),
  bodyweight: (o) => start(o, only(5)),
  timed: (o) => start(o, only(4)),
  lead: (o) => { const w = start(o, only(4)); w.key("start"); return w.wait(2, 110); },
  holding: (o) => { const w = start(o, only(4)); w.key("start"); return w.wait(37, 110); },
  recording: (o) => { const w = start(o, only(5, { 9: 2 })); w.key("start"); return w; },
  complete: (o) => { const w = start(o, only(5)); w.key("start"); return w.wait(6, 120); },
  offline: (o) => { const w = start(o); w.app.link.state = 2; return w; },
  allow: (o) => new Watch(o).wait(1).reply(403, {}),
  none: (o) => new Watch(o).wait(1).reply(200, { v: 1, a: 0, h: 0 }),
  iphone: (o) => { const w = new Watch(o).wait(1).reply(-300, null); w.key("start"); return w; },
  iphoneagain: (o) => { const w = new Watch(o).wait(1).reply(-300, null); w.key("start"); return w.wait(16); },
  notconnected: (o) => { const w = new Watch(o).wait(1).reply(-300, null); w.key("start"); w.signedIn(null); return w; },
  server: (o) => served(o, 200, { v: 1, a: 0, h: 0, q: 0, t: 0 }),
  ended: (o) => served(o, 403, {}),
  endedworkout: (o) => { const w = served(o, 200, { ...answer(), q: 0, t: 0 }).wait(5, 118).reply(403, {}); return w; },
  nogarmin: (o) => served(o, -104, null),
  noserver: (o) => served(o, -300, null),
  closed: (o) => new Watch(o).wait(1).reply(-300, null),
};
const watches = { round: {}, italian: { language: "it" }, amoled: { size: 416, amoled: true }, square: { size: 320, height: 360, amoled: true, buttons: false } };

mkdirSync(new URL("screens/", import.meta.url), { recursive: true });
let page = '<body style="background:#777;font:14px sans-serif">';
for (const [name, options] of Object.entries(watches)) {
  page += `<h2>${name}</h2>`;
  for (const [scene, make] of Object.entries(scenes)) {
    // Clip paths are named per picture.
    const svg = make(options).draw().replace(/(id="|url\(#)(\w+)/g, `$1${name}${scene}$2`);
    writeFileSync(new URL(`screens/${name}-${scene}.svg`, import.meta.url), svg);
    page += `<figure style="display:inline-block;margin:8px;width:230px">${svg}<figcaption>${scene}</figcaption></figure>`;
  }
}
writeFileSync(new URL("screens/index.html", import.meta.url), page);
