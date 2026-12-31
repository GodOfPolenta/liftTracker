// SPDX-License-Identifier: AGPL-3.0-or-later
// Draws the screens in screens/, to look at them without Garmin's simulator. The fonts are not the watch's.
import { mkdirSync, writeFileSync } from "node:fs";
import { fromJson } from "./monkeyc.mjs";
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

const now = Date.UTC(2026, 11, 22, 17) / 1000;
const stored = (o, count = 5) => {
  const w = new Watch({ now, ...o });
  const it = o.language === "it";
  const rows = it
    ? [["Petto e tricipiti", "6 esercizi, circa 55 min", "Prevista per oggi"], ["Gambe", "5 esercizi, circa 50 min", "L'ultima volta sabato"]]
    : [["Chest and triceps", "6 exercises, about 55 min", "Planned for today"], ["Legs", "5 exercises, about 50 min", "Last time on Saturday"]];
  const i = Array.from({ length: count }, (_, n) => [`p${n}`, n + 1, ...rows[n % 2].slice(0, 2)]);
  w.app.routines.take(fromJson({ r: { m: "1", i, d: [["2026-12-22", i.map((_, n) => [n, rows[n % 2][2]])]] } }), true, 20261222);
  for (const [, n] of i) w.app.routines.take(fromJson({ g: [n, { n: rows[0][0], l: base.l, x: base.x, s: base.s.map((s) => s.with(8, 0)) }] }), true, 20261222);
  return w;
};
const begun = (o) => { const w = stored(o); w.key("start"); return w.wait(1, 118); };

const now0 = 1_797_955_000;
const cardio = (o, change, bpm = 138, seconds = 3, next = null) => {
  const it = o.language === "it";
  const row = ["c", 0, "1/1", "normal", "", -1, -1, 0, 0, 0, -1, -1, -1, -1].map((v, i) => change[i] ?? v);
  const sets = next ? [row, row.map((v, i) => (i === 0 ? "d" : i === 2 ? next : i === 11 ? -1 : v))] : [row];
  const w = new Watch({ now: now0, ...o }).wait(1).reply(200, answer({ r: -1, x: [[it ? "Camminata in pendenza" : "Incline treadmill walk", 10, "kg", "reps", -1, "", "km", 1000]], s: sets }));
  const { wait } = w;
  w.wait = (n, beats) => { for (let i = 0; i < n; i++) wait.call(w, 1, beats).reply(200, { v: 100 }); return w; };
  return w.wait(seconds, bpm);
};

const turns = (o) => {
  const it = o.language === "it";
  const reps = it ? "rip." : "reps";
  const x = [
    ["Lat machine", 1, "kg", reps, -1, ""],
    [it ? "Panca con manubri" : "Dumbbell bench press", 1, it ? "kg per mano" : "kg per hand", reps, -1, "Superset A1"],
    [it ? "Trazioni alla sbarra" : "Pull-up", 0, "kg", reps, -1, "Superset A2"],
    [it ? "Spinte sopra la testa con manubri da seduto" : "Seated dumbbell overhead press", 1, "kg", reps, -1, ""],
    ["Plank", 4, "kg", "", -1, ""],
  ];
  let id = 0;
  const s = (ex, done, load, count, target = "", goal = -1) => [`t${id++}`, ex, "2/3", "normal", target, load, count, 90, done, 0, goal, -1];
  return { r: -1, x, s: [
    s(0, 1, 45000, 12), s(0, 1, 45000, 10), s(0, 1, 50000, 8), s(1, 1, 22000, 10), s(2, 1, -1, 8), s(1, 0, 22000, 10, "8-10"), s(2, 0, -1, 8),
    s(1, 0, 22000, 10, "8-10"), s(2, 0, -1, 8), s(3, 0, 14000, 10, "8-10"), s(3, 0, 14000, 10, "8-10"), s(4, 0, -1, -1, "", 60), s(4, 0, -1, -1, "", 60),
  ] };
};
const listing = (o, by) => { const w = start(o, turns(o)); w.app.session.openList(); if (by) w.app.session.scrollList(by); return w; };

const scenes = {
  cardio: (o) => cardio(o, { 9: 2, 10: 1800, 11: now0 - 760 }),
  cardioreached: (o) => cardio(o, { 9: 2, 10: 1800, 11: now0 - 1820 }),
  cardiodistance: (o) => cardio(o, { 9: 2, 11: now0 - 760, 12: 3000, 13: 1950 }),
  cardionogoal: (o) => cardio(o, { 9: 2, 11: now0 - 760 }),
  cardionoheart: (o) => cardio(o, { 9: 2, 10: 1800, 11: now0 - 760 }, null, 12),
  cardiofar: (o) => cardio(o, { 11: now0 - 760, 12: 3000 }),
  cardioidle: (o) => cardio(o, { 10: 1800 }),
  cardiorest: (o) => { const w = cardio(o, { 10: 60, 11: now0 - 60, 2: "2/6", 7: 90 }, 149, 3, "3/6"); w.key("start"); w.wait(1, 149); w.key("up"); return w.wait(40, 149); },
  cardioquestion: (o) => { const w = cardio(o, { 9: 2, 10: 1800, 11: now0 - 760 }); w.key("start"); return w; },
  side: (o) => start(o, { x: [["Side plank", 4, "kg", "reps", -1, ""]], s: ["right", "left"].map((side, n) => [`a:${side}`, 0, o.language === "it" ? `1/3 ${["destro", "sinistro"][n]}` : `1/3 ${side}`, "normal", "", -1, -1, 30, 0, 0, 45, -1]) }),
  otherside: (o) => { const w = scenes.side(o); w.key("start"); w.wait(50, 118).key("start"); return w.wait(6, 118); },
  routine: (o) => stored(o),
  routine2: (o) => { const w = stored(o); w.key("down"); return w; },
  begun: (o) => begun(o),
  delete: (o) => { const w = begun(o); w.app.session.askToFinish(w.ticks); return w; },
  finish: (o) => { const w = begun(o); w.key("start"); w.app.session.askToFinish(w.ticks); return w; },
  alldone: (o) => start(o, { s: base.s.map((s) => s.with(8, 1)), e: 1, b: 1_797_952_000 }),
  sending: (o) => { const w = scenes.alldone(o); w.key("start"); return w; },
  saved: (o) => scenes.sending(o).wait(11),
  savedserver: (o) => { const w = scenes.sending(o); w.app.session.take(fromJson({ v: 100, q: 9, t: 0 }), w.now); return w; },
  coming: (o) => { const w = new Watch({ now, ...o }).wait(1); return w.reply(200, { v: 1, a: 0, h: 0, r: { m: "1", i: [["p", 1, "A", ""], ["q", 2, "B", ""]], d: [] } }); },
  set: (o) => start(o),
  reps: (o) => { const w = start(o); w.key("back"); return w; },
  rest: (o) => { const w = start(o); w.key("start"); return w.wait(40, 124); },
  undo: (o) => { const w = start(o); w.key("start"); return w.wait(2, 124); },
  over: (o) => { const w = start(o); w.key("start"); return w.wait(121, 104); },
  superset: (o) => start(o, { x: [["Chest supported row", 1, "kg per side of the bar", "reps each side", 0, "Superset A1"]], s: base.s.slice(0, 4) }),
  then: (o) => start(o, turns(o)),
  thenrest: (o) => { const w = start(o, turns(o)); w.key("start"); return w.wait(20, 124); },
  list: (o) => listing(o, 0),
  listtop: (o) => listing(o, -1),
  listdown: (o) => listing(o, 1),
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
  android: (o) => { const w = new Watch(o).wait(1).reply(-300, null); w.app.chooseAndroid(); return w; },
  androiderror: (o) => { const w = new Watch(o).wait(1).reply(-1001, null); w.app.chooseAndroid(); return w.wait(61).reply(-1001, null); },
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
