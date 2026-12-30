// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fromJson } from "./monkeyc.mjs";
import { answer, strings, Watch } from "./watch.mjs";

const { Core } = new Watch().source;

function working(options, change) {
  const watch = new Watch(options).wait(1);
  return watch.reply(200, answer(change));
}

const events = (watch) => watch.app.session.queue;
const set = (watch) => watch.app.session.current();

test("loads go to the next one the gym can make", () => {
  const loads = [2000, 4000, 6000];
  assert.equal(Core.nextLoad(loads, 4000, 1), 6000);
  assert.equal(Core.nextLoad(loads, 5000, 1), 6000);
  assert.equal(Core.nextLoad(loads, 5000, -1), 4000);
  assert.equal(Core.nextLoad(loads, 6000, 1), 6000);
  assert.equal(Core.nextLoad(loads, 2000, -1), 2000);
  assert.equal(Core.nextLoad(loads, -1, 1), 2000);
});

test("without a list loads go by 2.5", () => {
  assert.equal(Core.nextLoad(null, 20000, 1), 22500);
  assert.equal(Core.nextLoad(null, 21000, 1), 22500);
  assert.equal(Core.nextLoad(null, 21000, -1), 20000);
  assert.equal(Core.nextLoad(null, 20000, -1), 17500);
  assert.equal(Core.nextLoad(null, 1000, -1), 0);
  assert.equal(Core.nextLoad(null, 0, -1), 0);
  assert.equal(Core.nextLoad(null, -1, 1), 0);
});

test("numbers are written as on the other watches", () => {
  assert.equal(Core.loadText(22500, "."), "22.5");
  assert.equal(Core.loadText(6250, ","), "6,25");
  assert.equal(Core.loadText(1005, "."), "1.005");
  assert.equal(Core.loadText(80000, "."), "80");
  assert.equal(Core.loadText(-1, "."), "-");
  assert.equal(Core.clock(150), "2:30");
  assert.equal(Core.clock(5), "0:05");
});

test("START confirms the set, stores it and sends it at once", () => {
  const watch = working();
  assert.equal(set(watch)[0], "b");
  const before = watch.requests.length;
  watch.key("up");
  watch.key("back");
  watch.key("down");
  watch.key("start");
  assert.deepEqual(events(watch), [[1, "d", "w1", "b", watch.now, 12500, 9, -1]]);
  assert.equal(set(watch)[0], "c");
  // The planned reps are a range: load and reps go down to the later sets that had the same ones.
  assert.deepEqual(set(watch).slice(5, 7), [12500, 9]);
  assert.equal(watch.requests.length, before + 1);
  assert.deepEqual(watch.requests.at(-1).body.e, events(watch));
  assert.match(watch.requests.at(-1).key, /^[0-9a-f]{32}$/);
  assert.ok(watch.texts().includes("2:00"));
});

test("an event stays until the phone acknowledges it, also over a restart", () => {
  const watch = working();
  watch.key("start");
  watch.reply(-104, null);
  watch.stop();
  const again = new Watch({ storage: watch.storage, now: watch.now + 60 });
  assert.equal(set(again)[0], "c");
  again.wait(1);
  assert.equal(again.requests.at(-1).body.e.length, 1);
  again.reply(200, answer({ s: answer().w.s.map((s) => (s[0] === "b" ? s.with(8, 1) : s)) }, 1, 101));
  assert.equal(events(again).length, 0);
  again.wait(10);
  again.key("start");
  assert.equal(events(again)[0][0], 2);
});

test("a number the page has already seen is not used again", () => {
  const watch = new Watch().wait(1).reply(200, answer({}, 41));
  watch.key("start");
  assert.equal(events(watch)[0][0], 42);
});

test("the button undoes for 4 s, but not a second press at once", () => {
  const watch = working();
  watch.key("start");
  watch.ticks += 300;
  watch.key("start");
  assert.equal(events(watch).length, 1);
  watch.ticks += 1000;
  assert.ok(watch.texts().includes("Undo"));
  watch.key("start");
  assert.equal(events(watch)[1][1], "u");
  assert.equal(set(watch)[0], "b");
  watch.wait(5);
  watch.key("start");
  assert.equal(events(watch)[2][1], "d");
});

test("the menu undoes the last set later", () => {
  const watch = working();
  watch.key("start");
  watch.wait(30);
  assert.equal(watch.key("menu"), true);
  const [menu, delegate] = watch.views[0];
  assert.deepEqual(menu.items.map((i) => i.label), ["undo_last", "close_app"]);
  delegate.onSelect(menu.items[0]);
  assert.equal(set(watch)[0], "b");
  assert.equal(watch.views.length, 0);
});

test("the rest vibrates once at its end", () => {
  const watch = working();
  watch.key("start");
  watch.vibrations = 0;
  watch.wait(119);
  assert.equal(watch.vibrations, 0);
  watch.wait(10);
  assert.equal(watch.vibrations, 1);
  assert.ok(watch.texts().includes("Go"));
});

test("a set held for a time: start, cancel, start, stop", () => {
  const watch = working({}, { s: [answer().w.s[4]] });
  assert.ok(watch.texts().includes("0:45"));
  watch.key("start");
  const start = watch.now + 5;
  assert.deepEqual(events(watch)[0].slice(1), ["s", "w1", "e", start, -1, -1, -1]);
  watch.key("start");
  assert.equal(events(watch).length, 1, "a second press at once");
  watch.wait(2);
  watch.key("start");
  assert.equal(events(watch)[1][1], "u");
  watch.wait(1);
  watch.key("start");
  watch.vibrations = 0;
  watch.wait(5 + 50);
  assert.equal(watch.vibrations, 2, "at the start and at the goal");
  assert.ok(watch.texts().includes("0:50"));
  watch.key("start");
  assert.deepEqual(events(watch).at(-1).slice(1), ["d", "w1", "e", watch.now, -1, -1, 50]);
});

test("a set recorded on a machine asks first", () => {
  const recorded = { s: [answer().w.s[5].with(9, 2)] };
  const watch = working({}, recorded);
  watch.key("start");
  assert.equal(events(watch).length, 0);
  assert.match(watch.texts().join(" "), /Stop the recording\?/);
  watch.key("up");
  assert.equal(events(watch).length, 0, "too early");
  watch.ticks += 1000;
  watch.key("start");
  assert.equal(events(watch).length, 0, "START goes on");
  watch.key("start");
  watch.ticks += 1000;
  watch.key("up");
  assert.equal(events(watch).length, 1);
  const late = working({}, recorded);
  late.key("start");
  late.wait(7);
  assert.doesNotMatch(late.texts().join(" "), /recording/);
});

test("without reps no set is confirmed", () => {
  const watch = working({}, { s: [answer().w.s[1].with(6, -1)] });
  watch.key("start");
  assert.equal(events(watch).length, 0);
  assert.equal(watch.app.session.repsChosen, true);
  watch.key("up");
  watch.key("start");
  assert.equal(events(watch)[0][6], 10);
});

test("touch: number, arrows, button, swipe", () => {
  const watch = working({ buttons: false });
  watch.tap(0.28, 0.45);
  assert.equal(watch.app.session.load(), 12500);
  watch.tap(0.72, 0.45);
  assert.equal(watch.app.session.reps(), 10, "the first tap only chooses");
  watch.tap(0.72, 0.7);
  assert.equal(watch.app.session.reps(), 9);
  watch.swipe("up");
  assert.equal(watch.app.session.reps(), 10);
  watch.tap(0.5, 0.2);
  assert.equal(events(watch).length, 0);
  watch.tap(0.5, 0.9);
  assert.equal(events(watch).length, 1);
  assert.equal(watch.key("back"), false, "BACK closes a watch without UP");
});

test("a chosen number survives an answer that does not change the planned one", () => {
  const watch = working();
  watch.key("up");
  watch.wait(5).reply(200, answer({}, 0, 102));
  assert.equal(watch.app.session.load(), 12500);
  watch.wait(5).reply(200, answer({ s: answer().w.s.map((s) => (s[0] === "b" ? s.with(5, 4000) : s)) }, 0, 103));
  assert.equal(watch.app.session.load(), 4000);
});

test("asks every 5 s, more rarely after failures, one request at a time", () => {
  const watch = working();
  let count = watch.requests.length;
  watch.wait(4);
  assert.equal(watch.requests.length, count);
  watch.wait(10);
  assert.equal(watch.requests.length, count + 1);
  watch.reply(200, { v: 100 });
  const times = [];
  for (let i = 0; i < 120; i++) {
    count = watch.requests.length;
    watch.wait(1);
    if (watch.requests.length > count) {
      times.push(i);
      watch.reply(-300, null);
    }
  }
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  assert.deepEqual(gaps.slice(0, 4), [5, 10, 20, 30]);
});

test("a late answer to a request given up on is ignored", () => {
  const watch = working();
  watch.wait(5);
  const old = watch.requests.at(-1);
  watch.wait(40);
  assert.notEqual(watch.requests.at(-1), old);
  old.reply(200, { v: 5, a: 0, h: 0 });
  assert.notEqual(watch.app.session.workout(), null);
});

test("heart rate: the mean of every 5 s, until acknowledged", () => {
  const watch = working({ now: 1_797_955_003 });
  watch.wait(5, 120);
  watch.wait(5, 131);
  watch.wait(1, 131);
  const { heart } = watch.app.session;
  assert.deepEqual(heart.samples.slice(0, 4), [1_797_955_005, 120, 1_797_955_010, 131]);
  watch.reply(200, { v: 100 });
  watch.wait(10, 131);
  assert.equal(watch.requests.at(-1).body.b, 131);
  assert.equal(watch.requests.at(-1).body.hw, "w1");
  watch.reply(200, { ...answer({}, 0, 104), h: 1_797_955_010 });
  assert.equal(heart.samples[0], 1_797_955_015);
  assert.ok(watch.texts().includes("131"));
  watch.wait(11);
  assert.ok(watch.texts().includes("--"));
});

test("the last heart rate window is sent when the workout ends", () => {
  const watch = working();
  watch.wait(7, 120);
  watch.reply(200, { v: 105, a: 0, h: 0 });
  watch.wait(1);
  assert.equal(watch.sensor, null);
  assert.ok(watch.requests.at(-1).body.h.length >= 2);
  assert.ok(!("b" in watch.requests.at(-1).body));
});

test("a watch not allowed shows its code", () => {
  const watch = new Watch().wait(1).reply(403, {});
  const code = Core.code(watch.app.key);
  assert.match(code, /^\d{4}$/);
  assert.ok(watch.texts().includes(code));
  watch.wait(5);
  watch.reply(200, answer());
  assert.equal(set(watch)[0], "b");
});

test("a workout left for 3 hours is not shown until the phone answers, and its queue stays", () => {
  const watch = working();
  watch.key("start");
  const again = new Watch({ storage: watch.storage, now: watch.now + 4 * 3600 });
  assert.equal(again.app.session.workout(), null);
  assert.equal(events(again).length, 1);
});

test("BACK chooses the other number, does nothing with one, or closes without a workout", () => {
  const watch = working();
  assert.equal(watch.key("back"), true);
  assert.equal(watch.app.session.repsChosen, true);
  const pullUp = working({}, { s: [answer().w.s[5]] });
  assert.equal(pullUp.key("back"), true);
  assert.equal(pullUp.views.length, 0);
  assert.equal(new Watch().key("back"), false);
});

/** No text leaves the screen or covers another one. */
function fits({ words, size, view, app }, name) {
  // Above the button, except its own word.
  const button = app.offersSignIn() ? view.buttonTop : size;
  for (const w of words.filter((x) => !["Use an iPhone", "Ho un iPhone", "Connect", "Collega", "Try again", "Riprova"].includes(x.words))) assert.ok(w.y + w.tall * 0.4 <= button, `${name}: "${w.words}" on the button`);
  for (const w of words) {
    const half = Math.min(...[-0.3, 0.3].map((d) => Math.sqrt(Math.max(0, (size / 2) ** 2 - (w.y + d * w.tall - size / 2) ** 2))));
    assert.ok(w.left >= size / 2 - half - 1 && w.right <= size / 2 + half + 1, `${name} ${w.words}`);
  }
  const lines = words.filter((w) => w.words !== "");
  for (const a of lines) {
    for (const b of lines) {
      const apart = a === b || a.right <= b.left + 1 || b.right <= a.left + 1 || Math.abs(a.y - b.y) >= (a.tall + b.tall) * 0.3;
      assert.ok(apart, `${name}: "${a.words}" on "${b.words}"`);
    }
  }
}

test("every text stays on the screen and off the others", () => {
  const long = [["Chest supported dumbbell row with a very long name", 1, "kg per hand", "reps each side", 0, "Superset A1"]];
  for (const size of [218, 260, 416, 454]) {
    for (const language of ["en", "it"]) {
      const watch = working({ size, language }, { x: long, s: answer().w.s.slice(0, 4).map((s) => s.with(5, 12500)) });
      watch.wait(3, 131);
      watch.app.link.state = 3;
      for (const step of ["", "start"]) {
        if (step) watch.key(step);
        watch.draw();
        fits(watch, `${size} ${language}`);
      }
      const server = (code, data) => {
        const w = new Watch({ size, language }).wait(1);
        w.signedIn({ address: "gym.example.org", key: "k" });
        return w.wait(1).reply(code, data);
      };
      const closed = new Watch({ size, language }).wait(1).reply(-300, null);
      const asking = new Watch({ size, language }).wait(1).reply(-300, null);
      asking.key("start");
      const during = served({ size, language }).wait(5, 120).reply(403, {});
      const later = new Watch({ size, language }).wait(1).reply(-300, null);
      later.key("start");
      later.wait(16);
      const refused = new Watch({ size, language }).wait(1).reply(-300, null);
      refused.key("start");
      refused.signedIn(null);
      const screens = [closed, asking, later, refused, during, server(403, {}), server(-104, null), server(-1001, null), server(200, { v: 1, a: 0, h: 0 })];
      for (const [i, w] of screens.entries()) {
        w.draw();
        fits(w, `${size} ${language} ${i}`);
      }
    }
  }
});

test("both languages have the same strings, and the source uses no other", () => {
  assert.deepEqual(Object.keys(strings("it")), Object.keys(strings("en")));
  const source = ["App", "WorkoutView", "WorkoutDelegate"].map((f) => readFileSync(new URL(`../source/${f}.mc`, import.meta.url), "utf8")).join();
  const used = new Set([...source.matchAll(/Rez\.Strings\.(\w+)/g)].map((m) => m[1]));
  assert.deepEqual([...used].sort(), Object.keys(strings("en")).sort());
});

test("data that is no answer is a failure, not a crash", () => {
  const watch = new Watch().wait(1);
  watch.requests.at(-1).reply(200, null);
  assert.equal(watch.app.session.workout(), null);
  assert.equal(watch.app.session.take(fromJson([1]), 1), false);
});

test("the phone's side of the same exchange is tested on the same files", () => {
  const file = (name) => JSON.parse(readFileSync(new URL(`../../android/core/src/test/resources/garmin/${name}.json`, import.meta.url), "utf8"));
  const watch = new Watch({ now: 1_797_954_999 }).wait(1).reply(200, file("answer"));
  watch.key("up");
  watch.key("start");
  assert.deepEqual(watch.requests.at(-1).body, file("request"));
});

test("the screen that says to open the app tells the error too", () => {
  const watch = new Watch().wait(1).reply(-1001, null);
  assert.ok(watch.texts().join(" ").includes("(-1001)"));
});

test("a watch forgotten during a workout shows its code and still confirms", () => {
  const watch = working();
  const code = Core.code(watch.app.key);
  watch.wait(6).reply(403, {});
  assert.ok(watch.texts().includes(`Code ${code}`));
  watch.key("start");
  assert.equal(events(watch).length, 1);
});

test("a comma is never drawn with a font of numbers", () => {
  const change = { s: [["a", 0, "1/1", "normal", "8", 7500, 8, 60, 0, 0, -1, -1]] };
  const drawn = (language) => working({ language }, change).draw();
  assert.match(drawn("en"), />7\.5</);
  const height = (svg, words) => Number(svg.match(new RegExp(`font-size="([\\d.]+)"[^>]*>${words}<`))[1]);
  assert.ok(height(drawn("it"), "7,5") < height(drawn("en"), "7\\.5"));
});

/** A watch connected to a server, with a workout. */
function served(options, more = {}) {
  const watch = new Watch(options).wait(1);
  watch.signedIn({ address: "gym.example.org:8001", key: "k" });
  return watch.wait(1).reply(200, { ...answer(), q: 0, t: 0, ...more });
}

test("without the Android app START asks the phone for a server, once", () => {
  const watch = new Watch().wait(1);
  // The first time from the first second, later only when nobody answers.
  assert.ok(watch.texts().includes("Use an iPhone"));
  watch.reply(200, { v: 1, a: 0, h: 0 });
  watch.key("start");
  assert.deepEqual(watch.signIns, []);
  watch.wait(10).reply(-300, null);
  assert.ok(watch.texts().includes("Use an iPhone"));
  watch.key("start");
  watch.key("start");
  assert.deepEqual(watch.signIns, [["https://polentalabs.github.io/liftTracker/garmin/", {}, "https://localhost", 0, { address: "address", key: "key" }]]);
  assert.ok(watch.texts().join(" ").includes("Continue on the phone"));
  // Nobody answered: it can be asked again.
  watch.wait(181).reply(-300, null).key("start");
  assert.equal(watch.signIns.length, 2);
  watch.signedIn(null);
  watch.signedIn({ address: "gym.example.org" });
  assert.equal(watch.app.link.server, null);
});

test("a page that was closed can be opened again after 15 s, and BACK leaves", () => {
  const watch = new Watch().wait(1).reply(-300, null);
  watch.key("start");
  watch.wait(10);
  assert.ok(!watch.texts().includes("Try again"));
  watch.wait(6);
  assert.ok(watch.texts().includes("Try again"));
  watch.key("start");
  assert.equal(watch.signIns.length, 2);
  assert.ok(!watch.texts().includes("Try again"));
  assert.equal(watch.key("back"), true);
  assert.ok(watch.texts().includes("Use an iPhone"));
  assert.equal(watch.key("back"), false);
});

test("a phone that comes back without a server is told, until the next try", () => {
  const watch = new Watch().wait(1).reply(-300, null);
  watch.signedIn(null);
  assert.ok(watch.texts().includes("Use an iPhone"));
  watch.key("start");
  watch.signedIn(null);
  assert.ok(watch.texts().includes("Not connected"));
  watch.key("start");
  assert.equal(watch.signIns.length, 2);
  assert.ok(watch.texts().join(" ").includes("Continue on the phone"));
  watch.signedIn(null);
  watch.signedIn({ address: "gym.example.org", key: "k" });
  watch.wait(1).reply(200, { v: 1, a: 0, h: 0, q: 0, t: 0 });
  assert.ok(watch.texts().includes("Watch connected"));
  // From the menu, with a server that still works: that one stays.
  watch.app.signIn();
  watch.signedIn(null);
  watch.wait(10).reply(200, { v: 1, q: 0, t: 0 });
  assert.ok(watch.texts().includes("Watch connected"));
});

test("connected to a server it asks there, also after a restart, until it goes back to the phone", () => {
  const watch = served();
  assert.deepEqual([watch.requests.at(-1).url, watch.requests.at(-1).key], ["https://gym.example.org:8001/garmin/1", "k"]);
  watch.stop();
  const again = new Watch({ storage: watch.storage }).wait(1);
  assert.equal(again.requests[0].url, "https://gym.example.org:8001/garmin/1");
  again.reply(200, { v: 5, a: 0, h: 0, q: 0, t: 0 });
  again.key("menu");
  const [menu, delegate] = again.views.at(-1);
  assert.deepEqual(menu.items.map((i) => i.getId().description), ["sign_in", "leave", "close"]);
  delegate.onSelect(menu.items[1]);
  again.wait(1);
  assert.equal(again.requests.at(-1).url, "http://127.0.0.1:28761/garmin/1");
  assert.notEqual(again.requests.at(-1).key, "k");
  assert.equal(new Watch({ storage: again.storage }).app.link.server, null);
});

test("what the server keeps is not sent again, but stays on the screen until the page has it", () => {
  const watch = served();
  watch.wait(12, 120).key("start");
  watch.reply(200, { v: 100, q: 1, t: watch.now });
  assert.equal(events(watch).length, 1);
  assert.equal(set(watch)[0], "c");
  const asked = watch.requests.length;
  // Nothing left to send: no hurry either.
  watch.wait(4);
  assert.equal(watch.requests.length, asked);
  watch.wait(1);
  assert.deepEqual([watch.requests.at(-1).body.e, watch.requests.at(-1).body.h], [[], []]);
  watch.reply(200, { ...answer({}, 1, 101), q: 1, t: watch.now });
  assert.equal(events(watch).length, 0);
  // Back on the phone, which keeps nothing, what waits is sent again.
  watch.wait(5).key("start");
  watch.reply(200, { v: 101, q: 2, t: 0 });
  watch.app.leaveServer();
  watch.wait(1).reply(200, { v: 101 }).wait(5);
  assert.deepEqual(watch.requests.at(-1).body.e.map((e) => e[0]), [2]);
});

test("a number the server has already seen is not used again", () => {
  assert.equal(served({}, { q: 7 }).app.session.seq, 8);
});

test("ended from the devices, the watch says what to do and connects again", () => {
  const watch = served().wait(5).reply(403, {});
  assert.ok(watch.texts().some((t) => t.includes("Reconnect")));
  watch.key("menu");
  const [menu, delegate] = watch.views.at(-1);
  assert.deepEqual(menu.items.map((i) => i.getId().description), ["undo", "sign_in", "close"]);
  delegate.onSelect(menu.items[1]);
  assert.equal(watch.signIns.length, 1);
  const idle = new Watch().wait(1);
  idle.signedIn({ address: "gym.example.org", key: "k" });
  idle.wait(1).reply(403, {});
  assert.ok(idle.texts().includes("Connect"));
  idle.key("start");
  assert.equal(idle.signIns.length, 1);
  idle.signedIn({ address: "gym.example.org", key: "new" });
  idle.wait(1);
  assert.equal(idle.requests.at(-1).key, "new");
});
