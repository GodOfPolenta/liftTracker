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
  assert.deepEqual(menu.items.map((i) => i.label), ["undo_last", "exercises", "close_app"]);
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

const walk = (change = {}, id = "w1") => [id, 0, "1/1", "normal", "", -1, -1, 0, 0, 0, 1800, -1, -1, -1].map((v, i) => change[i] ?? v);
const cardio = (options, ...sets) => working(options, { x: [["Incline treadmill walk", 10, "", "", -1, "", "km", 1000]], s: sets });

test("cardio: START starts it at once, the heart rate is large, the goal vibrates, stopping asks", () => {
  const watch = cardio({}, walk());
  watch.wait(1, 96);
  assert.ok(watch.texts().includes("Goal 30:00"));
  watch.key("start");
  const start = watch.now;
  assert.deepEqual(events(watch).at(-1).slice(1), ["s", "w1", "w1", start, -1, -1, -1]);
  watch.wait(760, 138);
  const texts = watch.texts();
  for (const words of ["138", "12:40", " / 30:00", "Stop"]) assert.ok(texts.includes(words), words);
  assert.equal(texts.filter((t) => t === "138").length, 1, "not at the top too");
  watch.vibrations = 0;
  watch.wait(1000, 138);
  assert.equal(watch.vibrations, 0);
  watch.wait(50, 138);
  assert.equal(watch.vibrations, 1);
  assert.ok(watch.texts().includes("Goal reached"));
  watch.wait(5);
  watch.key("start");
  assert.equal(events(watch).at(-1)[1], "s", "it asks");
  watch.wait(1);
  watch.key("up");
  assert.deepEqual(events(watch).at(-1).slice(1), ["d", "w1", "w1", watch.now, -1, -1, watch.now - start]);
});

test("cardio on a machine: distance, no time sent, and a phone that does not say since when", () => {
  const now = 1_797_955_000;
  const watch = cardio({}, walk({ 9: 2, 10: -1, 11: now - 760, 12: 3000, 13: 1999 }));
  watch.wait(1, 152);
  assert.ok(watch.texts().includes("1.9") && watch.texts().includes(" / 3 km"));
  watch.vibrations = 0;
  watch.wait(5, 152);
  watch.reply(200, answer({ v: 77, x: [["Run", 10, "", "", -1, "", "km", 1000]], s: [walk({ 9: 2, 10: -1, 11: now - 760, 12: 3000, 13: 3001 })] }));
  watch.wait(5, 152);
  assert.equal(watch.vibrations, 1);
  watch.key("start");
  watch.wait(1);
  watch.key("up");
  assert.equal(events(watch).at(-1)[1], "d");
  assert.equal(events(watch).at(-1).at(-1), -1);

  const old = cardio({}, walk({ 9: 2 }));
  old.wait(2, 130);
  assert.ok(old.texts().includes("130") && old.texts().includes("Stop"));
});

test("cardio with a distance goal keeps it on the screen also when nobody measures the distance", () => {
  const watch = cardio({}, walk({ 10: -1, 12: 3000 }));
  watch.wait(1, 130);
  assert.ok(watch.texts().includes("Goal 3 km"));
  watch.key("start");
  watch.wait(65, 130);
  const texts = watch.texts();
  assert.ok(texts.includes("1:05") && texts.includes(" · 3 km"), texts.join("|"));
});

test("the screens of cardio hold their texts", () => {
  const now = 1_797_955_000;
  const states = [{}, { 9: 2, 11: now - 760 }, { 9: 2, 11: now - 5000 }, { 9: 2, 10: -1, 11: now - 760, 12: 42195, 13: 12345 }, { 2: "12/12", 10: 3600 }, { 10: -1, 11: now - 5000, 12: 42195 }];
  for (const size of [218, 260, 416, 454]) {
    for (const language of ["en", "it"]) {
      for (const [i, state] of states.entries()) {
        for (const bpm of [null, 188]) {
          const watch = cardio({ size, language }, walk(state));
          watch.wait(bpm ? 2 : 12, bpm);
          watch.draw();
          fits(watch, `${size} ${language} ${i} ${bpm}`);
        }
      }
    }
  }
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
  for (const w of words.filter((x) => !["iPhone", "Connect", "Collega", "Try again", "Riprova"].includes(x.words))) assert.ok(w.y + w.tall * 0.4 <= button, `${name}: "${w.words}" on the button`);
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
      const android = new Watch({ size, language }).wait(1).reply(-1001, null);
      android.key("up");
      android.wait(61).reply(-1001, null);
      const screens = [closed, android, asking, later, refused, during, server(403, {}), server(-104, null), server(-1001, null), server(200, { v: 1, a: 0, h: 0 })];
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
  watch.key("up");
  watch.wait(61).reply(-1001, null);
  assert.ok(watch.texts().join(" ").includes("(error -1001)"));
  // Without any answer it is 0, and an answer after the 30 s still tells its number.
  const silent = new Watch().wait(1);
  silent.key("up");
  silent.wait(61);
  assert.ok(silent.texts().join(" ").includes("(error 0)"));
  silent.requests[0].reply(-300, null);
  assert.ok(silent.texts().join(" ").includes("(error -300)"));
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

test("without the Android app the watch asks the phone for a server, once", () => {
  const watch = new Watch().wait(1);
  // The first time from the first second, later only when nobody answers.
  assert.ok(watch.texts().includes("iPhone"));
  watch.reply(200, { v: 1, a: 0, h: 0 });
  watch.key("start");
  assert.deepEqual(watch.signIns, []);
  // The Android app has answered once: who changes phone finds the iPhone in the menu.
  watch.wait(10).reply(-300, null);
  assert.ok(watch.texts().join(" ").includes("Connect the watch"));
  watch.key("menu");
  const [menu, delegate] = watch.views.at(-1);
  delegate.onSelect(menu.items.find((i) => i.getId().description === "sign_in"));
  watch.key("start");
  assert.deepEqual(watch.signIns, [["https://polentalabs.github.io/liftTracker/garmin/", {}, "https://localhost", 0, { address: "address", key: "key" }]]);
  assert.ok(watch.texts().join(" ").includes("On the iPhone"));
  // Nobody answered: it can be asked again.
  watch.wait(181).reply(-300, null);
  assert.ok(watch.texts().join(" ").includes("Connect the watch"));
  watch.app.signIn();
  assert.equal(watch.signIns.length, 2);
  watch.signedIn(null);
  watch.signedIn({ address: "gym.example.org" });
  assert.equal(watch.app.link.server, null);
});

test("the first start asks which phone, and Android leads to its app without a button", () => {
  const watch = new Watch().wait(1);
  assert.ok(["Android", "iPhone"].every((w) => watch.texts().includes(w)));
  watch.reply(-300, null);
  watch.key("up");
  assert.ok(watch.texts().join(" ").includes("Settings, Watch"));
  assert.ok(!watch.texts().join(" ").includes("-300"));
  assert.ok(!watch.texts().includes("iPhone"));
  // START does nothing here, also after a restart.
  watch.key("start");
  assert.deepEqual(watch.signIns, []);
  const again = new Watch({ storage: watch.storage, now: watch.now }).wait(1);
  assert.ok(again.texts().join(" ").includes("Connect the watch"));
  // The wrong answer is taken back with BACK, which closes from the question.
  assert.equal(again.key("back"), true);
  assert.ok(again.texts().includes("iPhone"));
  assert.equal(again.key("back"), false);
  // By touch the upper answer is Android.
  again.tap(0.5, 0.6);
  assert.deepEqual(again.signIns, []);
  assert.ok(again.texts().join(" ").includes("Connect the watch"));
  assert.ok(!again.texts().includes("iPhone"));
  // Once the app has answered, there is no question to go back to.
  again.wait(5).reply(200, { v: 1, a: 0, h: 0 }).wait(10).reply(-300, null);
  assert.ok(again.texts().join(" ").includes("Connect the watch"));
  assert.equal(again.key("back"), false);
});

test("the code of the Android app shows also while the page for the iPhone is open", () => {
  const watch = new Watch().wait(1).reply(-300, null);
  watch.key("start");
  assert.ok(watch.texts().join(" ").includes("On the iPhone"));
  watch.wait(5).reply(403, {});
  assert.ok(watch.texts().includes(Core.code(watch.app.key)));
  watch.wait(5).reply(200, { v: 1, a: 0, h: 0 });
  assert.ok(watch.texts().includes("Phone connected"));
});

test("while the watch is being connected it asks every 5 s, later less and less", () => {
  const every = (watch, code) => {
    const times = [];
    for (let i = 0; i < 90; i++) {
      const before = watch.requests.length;
      watch.wait(1);
      if (watch.requests.length > before) {
        times.push(i);
        watch.reply(code, null);
      }
    }
    return Math.max(...times.slice(1).map((t, i) => t - times[i]));
  };
  assert.equal(every(new Watch(), -300), 5);
  assert.equal(every(working(), -300), 30);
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
  assert.ok(watch.texts().includes("iPhone"));
  assert.equal(watch.key("back"), false);
});

test("a phone that comes back without a server is told, until the next try", () => {
  const watch = new Watch().wait(1).reply(-300, null);
  watch.signedIn(null);
  assert.ok(watch.texts().includes("iPhone"));
  watch.key("start");
  watch.signedIn(null);
  assert.ok(watch.texts().includes("Not connected"));
  watch.key("start");
  assert.equal(watch.signIns.length, 2);
  assert.ok(watch.texts().join(" ").includes("On the iPhone"));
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
  assert.deepEqual(menu.items.map((i) => i.getId().description), ["undo", "exercises", "sign_in", "close"]);
  delegate.onSelect(menu.items[2]);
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

const pieces = () => JSON.parse(readFileSync(new URL("../../android/core/src/test/resources/garmin/routines-watch.json", import.meta.url), "utf8"));
const NONE = { v: 1, a: 0, h: 0 };

/** Answers like a phone without a workout, until the watch asks for nothing more. */
function hand(watch, { r, g } = pieces()) {
  for (let i = 0; i < 20; i++) {
    watch.wait(1);
    const { body } = watch.requests.at(-1);
    const more = {};
    if (body.r !== r.m) more.r = r;
    if (body.g) more.g = g.find(([n]) => n === body.g);
    watch.reply(200, { ...NONE, ...more });
    if (body.u === r.m) return watch;
    if (!body.g && !more.r) watch.wait(10);
  }
  throw new Error("never whole");
}
const evening = (options) => new Watch({ now: Date.UTC(2026, 11, 22, 17) / 1000, ...options });

test("the routines come one by one, and are shown when all are there", () => {
  const watch = evening().wait(1);
  watch.reply(200, { ...NONE, r: pieces().r });
  assert.ok(watch.texts().includes("0 / 2"));
  hand(watch);
  assert.equal(watch.texts().slice(0, -1).join(" "), "Push Planned for today 1 exercise about 10 min Start");
  const asked = watch.requests.flatMap((q) => q.body.g ?? []);
  assert.deepEqual(asked, pieces().g.map(([n]) => n));
  watch.key("down");
  assert.ok(watch.texts().includes("Core - A"));
  watch.key("down");
  assert.ok(watch.texts().includes("Core - A"), "the last one");
  assert.equal(watch.key("back"), true);
  assert.ok(watch.texts().includes("Push"));
  assert.equal(watch.key("back"), false);
  // The next list has other ids and one routine changed: only that one is asked for, and the old one goes.
  const { r, g } = pieces();
  const changed = [7, { ...g[1][1], n: "Core B" }];
  const next = { r: { ...r, m: "1797960000000", i: [["p8", ...r.i[0].slice(1)], ["p9", 7, "Core B", ""]] }, g: [g[0], changed] };
  const before = watch.requests.length;
  hand(watch, next);
  assert.deepEqual(watch.requests.slice(before).flatMap((q) => q.body.g ?? []), [7]);
  assert.deepEqual([...watch.storage.keys()].filter((k) => /^r\d/.test(k)).sort(), [`r${g[0][0]}`, "r7"].sort());
});

test("each day has its order; after the last one the lines go", () => {
  const first = (now) => hand(evening({ now: now / 1000 })).texts().slice(0, 2);
  assert.deepEqual(first(Date.UTC(2026, 11, 21)), ["Push", "Planned for today"]);
  assert.deepEqual(first(Date.UTC(2026, 11, 23)), ["Core - A", "Next"]);
  assert.deepEqual(first(Date.UTC(2027, 0, 3)), ["Core - A", "1 exercise"]);
});

test("a routine starts without the phone, survives a restart, and is finished", () => {
  let watch = hand(evening());
  watch.key("start");
  watch.key("start");
  assert.equal(events(watch).length, 1, "a second press at once confirms nothing");
  const [seq, type, id, from, at, , , , ids] = events(watch)[0];
  assert.deepEqual([seq, type, from, at], [1, "b", "p1", watch.now]);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(parseInt(id.replace("-", "").slice(0, 12), 16), watch.now * 1000);
  assert.equal(new Set([id, ...ids]).size, 3);
  assert.ok(watch.texts().includes("Hold UP: menu"));
  watch.reply(-104, null);
  watch.wait(5, 120).key("start");
  watch.stop();
  watch = new Watch({ storage: watch.storage, now: watch.now + 60 });
  assert.equal(set(watch)[0], ids[1]);
  watch.wait(60).key("start");
  watch.wait(5);
  assert.match(watch.texts().join(" "), /All sets done Time: 2 min/);
  watch.key("start");
  assert.deepEqual(events(watch).map((e) => e[1]), ["b", "d", "d", "e"]);
  assert.equal(watch.app.session.workout(), null);
  assert.match(watch.texts().join(" "), /Sending to the phone/);
  watch.wait(11);
  assert.match(watch.texts().join(" "), /Workout saved Open liftTracker/);
  // Closed and opened again it still says so, until the person goes on. The routine done is the last one now.
  watch.stop();
  watch = new Watch({ storage: watch.storage, now: watch.now + 60 });
  assert.ok(watch.texts().includes("Workout saved"));
  watch.key("start");
  assert.ok(watch.texts().includes("Core - A"));
  watch.wait(1);
  assert.equal(watch.requests.at(-1).body.e.length, 4);
  watch.reply(200, { v: 9, a: 4, h: watch.now });
  assert.equal(events(watch).length, 0);
  assert.equal(watch.storage.has("own"), false);
});

test("the saved workout can be read when the phone answers at once", () => {
  const watch = hand(evening());
  watch.key("start");
  watch.reply(-104, null);
  watch.wait(5, 120).key("start");
  watch.wait(60).key("start");
  watch.wait(5).key("start");
  watch.reply(200, { v: 9, a: events(watch).at(-1)[0], h: watch.now });
  assert.equal(events(watch).length, 0);
  assert.ok(watch.texts().includes("Workout saved"));
  watch.wait(3);
  assert.ok(watch.texts().includes("Workout saved"));
  watch.wait(2);
  assert.ok(watch.texts().includes("Core - A"));
});

test("sets of two sides keep their part under one new id", () => {
  const watch = hand(evening());
  watch.key("down");
  watch.key("start");
  const [right, left] = events(watch)[0][8];
  assert.match(right, /:right$/);
  assert.equal(left, right.replace(":right", ":left"));
  assert.equal(set(watch)[0], right);
  // One side, its rest, then the other.
  assert.ok(watch.texts().includes("1/1 right"));
  watch.wait(1).key("start");
  watch.wait(5 + 45).key("start");
  watch.wait(5);
  assert.equal(set(watch)[0], left);
  assert.match(watch.texts().join(" "), /1\/1 left +· +0:05/);
  watch.wait(6).key("start");
  watch.wait(5 + 30).key("start");
  assert.deepEqual(events(watch).filter((e) => e[1] === "d").map((e) => [e[3], e[7]]), [[right, 45], [left, 30]]);
});

test("started by mistake it is deleted, and the routine is the first again", () => {
  const watch = hand(evening());
  watch.key("start");
  watch.key("menu");
  const [menu, delegate] = watch.views.at(-1);
  assert.deepEqual(menu.items.map((i) => i.label), ["exercises", "finish_workout", "close_app"]);
  delegate.onSelect(menu.items[1]);
  assert.match(watch.texts().join(" "), /Delete the workout\?/);
  assert.equal(watch.key("back"), true);
  assert.doesNotMatch(watch.texts().join(" "), /Delete/);
  delegate.onSelect(menu.items[1]);
  watch.key("up");
  assert.equal(events(watch).length, 1, "too early");
  watch.ticks += 1000;
  watch.key("up");
  assert.equal(events(watch)[1][1], "e");
  assert.deepEqual(watch.texts().slice(0, 2), ["Push", "Planned for today"]);
  assert.equal(watch.app.session.workout(), null);
});

test("the workout of the phone is not shown before a begin has arrived, and takes its place after", () => {
  const watch = hand(evening());
  watch.key("start");
  const id = events(watch)[0][2];
  watch.reply(200, answer());
  assert.equal(watch.app.session.workout().i, undefined);
  assert.equal(watch.app.session.workout().get("i"), id);
  watch.wait(5).reply(200, answer({ i: id, e: 1 }, 1, 102));
  assert.equal(watch.app.session.workout().get("n"), "Push");
  assert.equal(watch.app.session.own, null);
  assert.equal(events(watch).length, 0);
});

test("a new list waits while a begin has not left", () => {
  const watch = hand(evening());
  watch.key("start");
  const { r } = pieces();
  watch.reply(200, { ...NONE, r: { ...r, m: "1797960000000" } });
  assert.equal(watch.app.routines.inUse(), r.m);
  watch.wait(10).reply(200, { v: 3, a: 1, h: 0 });
  assert.equal(watch.app.routines.inUse(), "1797960000000");
});

test("a workout of the phone is finished here only when the phone knows how", () => {
  const all = { s: answer().w.s.map((s) => s.with(8, 1)) };
  const old = working({}, all);
  assert.match(old.texts().join(" "), /Finish it on the phone/);
  old.key("start");
  assert.equal(events(old).length, 0);
  const watch = working({}, { ...all, e: 1, b: 1_797_954_000 });
  assert.match(watch.texts().join(" "), /Time: 17 min/);
  watch.key("start");
  assert.deepEqual(events(watch), [[1, "e", "w1", "", watch.now, -1, -1, -1]]);
  // Through a server that keeps it, the watch can be closed.
  watch.reply(200, { v: 100, q: 1, t: 0 });
  assert.match(watch.texts().join(" "), /on the phone to see it/);
});

test("a workout started here and left for 3 hours goes to the phone, but is not shown", () => {
  const watch = hand(evening());
  watch.key("start");
  const again = new Watch({ storage: watch.storage, now: watch.now + 4 * 3600 });
  assert.equal(again.app.session.workout(), null);
  assert.ok(again.texts().includes("Core - A"));
  assert.equal(events(again).length, 1);
});

test("routines the watch cannot keep are not asked for for ever", () => {
  const watch = evening().wait(1);
  watch.reply(200, { ...NONE, r: pieces().r }).wait(1);
  assert.ok(watch.requests.at(-1).body.g);
  watch.reply(-402, null).wait(6);
  assert.deepEqual([watch.requests.at(-1).body.g, watch.requests.at(-1).body.r], [undefined, pieces().r.m]);
});

test("the screens of the routines hold their texts", () => {
  const { r, g } = pieces();
  const long = { r: { ...r, i: [["p1", g[0][0], "Upper body with a very long name that goes on", "12 exercises, about 1 h 25 min"], r.i[1]], d: [["2026-12-22", [[0, "Last time on Wednesday 16 December"], [1, "x"]]]] }, g };
  for (const size of [218, 240, 260, 390, 454]) {
    for (const language of ["en", "it"]) {
      const at = (name, watch) => {
        watch.draw();
        const above = watch.words.filter((w) => !["Start", "Inizia", "Finish", "Termina", "OK", "Go on", "Continua", "Not now", "Non ora"].includes(w.words));
        fits({ ...watch, words: watch.words, view: { buttonTop: size }, size, app: watch.app }, `${name} ${size} ${language}`);
        for (const w of above) assert.ok(w.y + w.tall * 0.4 <= watch.view.buttonTop, `${name} ${size} ${language}: ${w.words}`);
      };
      const watch = hand(evening({ size, language }), long);
      at("home", watch);
      watch.key("start");
      watch.draw();
      fits(watch, `hint ${size} ${language}`);
      const finish = () => {
        watch.app.session.askToFinish(watch.ticks);
        at("question", watch);
      };
      finish();
      watch.key("back");
      watch.wait(1).key("start");
      finish();
      watch.key("back");
      watch.wait(100).key("start");
      watch.wait(5);
      at("complete", watch);
      watch.key("start");
      at("saved", watch);
      watch.wait(11);
      at("saved later", watch);
    }
  }
});

test("a watch that stopped without warning starts again, also with what 0.2 stored", () => {
  const watch = new Watch().wait(1).reply(200, NONE);
  new Watch({ storage: watch.storage }).wait(1);
  const old = new Map([["session", JSON.stringify({ answer: null, queue: [[4, "d", "w", "s", 5, 1, 2, -1]], seq: 5, used: watch.now, hw: "w", h: [5, 120], ht: 5 })]]);
  const { body } = new Watch({ storage: old }).wait(1).requests[0];
  assert.deepEqual([body.e.length, body.h], [1, [5, 120]]);
});

test("weeks without the phone are kept in pieces and leave in order, each heart rate after its workout", () => {
  let watch = hand(evening());
  for (let day = 0; day < 40; day++) {
    watch.wait(5).key("start");
    watch.wait(6, 120).key("start");
    watch.wait(130).key("start");
    watch.wait(6).key("start");
    watch.wait(1).key("start");
  }
  const { length } = events(watch);
  assert.ok(length > 120);
  watch = new Watch({ storage: watch.storage, now: watch.now + 60 });
  assert.equal(events(watch).length, length);
  const last = events(watch).findLast((e) => e[1] === "b")[2];
  let ack = 0;
  while (events(watch).length) {
    watch.wait(3);
    const { body } = watch.requests.at(-1);
    if (body.e[0][0] <= ack) continue;
    if (body.h.length) assert.ok(body.hw !== last || body.e.some((e) => e[2] === last && e[1] === "b"));
    ack = body.e.at(-1)[0];
    watch.reply(200, { v: ack, a: ack, h: 0 });
  }
  assert.equal(ack, length);
  assert.deepEqual([...watch.storage.keys()].filter((k) => k.startsWith("queue")), []);
});

test("a full storage does not stop the workout", () => {
  const watch = hand(evening());
  watch.full = true;
  watch.key("start");
  watch.wait(5).key("start");
  assert.equal(events(watch).length, 2);
});

test("another server gets everything that waits", () => {
  const watch = served();
  watch.key("start");
  watch.reply(200, { v: 100, q: 1, t: 0 });
  watch.signedIn({ address: "other.example.org", key: "k2" });
  watch.wait(1);
  assert.deepEqual(watch.requests.at(-1).body.e.map((e) => e[0]), [1]);
});

// The same cases as android/core WatchListTest.
const X = { press: ["Press", 1, "kg per hand", "reps", -1, "Superset A1"], pull: ["Pull-up", 0, "kg", "reps", -1, "Superset A2"], squat: ["Squat", 1, "kg", "reps", -1, ""], plank: ["Plank", 4, "kg", "", -1, ""], run: ["Run", 10, "kg", "", -1, "", "km", 1000] };
const row = (id, ex, done, more = {}) => ["", 0, "1/3", "normal", "", -1, -1, 60, 0, 0, -1, -1, -1, -1].map((v, i) => ({ 0: id, 1: ex, 8: done, ...more })[i] ?? v);
const listed = (x, s) => {
  const workout = fromJson({ i: "w", r: -1, l: [], x, s });
  const view = Core.view(workout, 0, []);
  return { rows: Core.rows(workout, view, "."), next: Core.next(workout, view) };
};
const get = (r, key) => r.get(Symbol.for(key));

test("the next exercise is that of the set after the one to do", () => {
  const x = [X.press, X.pull, X.squat];
  assert.deepEqual(listed(x, [row("a", 0, 0), row("b", 1, 0)]).next, ["A2", "Pull-up"]);
  assert.deepEqual(listed(x, [row("a", 0, 0), row("b", 2, 0)]).next, ["", "Squat"]);
  assert.equal(listed(x, [row("a", 0, 0), row("b", 0, 0), row("c", 1, 0)]).next, null);
  assert.equal(listed(x, [row("a", 0, 1), row("b", 1, 0)]).next, null);
  assert.equal(listed(x, [row("a", 0, 1)]).next, null);
});

test("the list has a row for each exercise, with its sets by load", () => {
  const { rows } = listed([X.press, X.pull, X.squat], [
    row("w", 0, 1, { 3: "warmup", 5: 10000, 6: 10 }),
    row("a", 0, 1, { 5: 22000, 6: 10 }), row("b", 0, 1, { 5: 22000, 6: 9 }), row("c", 0, 1, { 5: 22500, 6: 1 }),
    row("d", 1, 1, { 6: 8 }), row("e", 1, 0, { 6: 8 }),
    row("f", 2, 0, { 4: "8-10", 5: 100000, 6: 8 }), row("g", 2, 0, { 4: "8-10", 5: 100000, 6: 8 }),
  ]);
  assert.deepEqual(rows.map((r) => ["heading", "place", "name", "done", "total", "current", "runs"].map((k) => get(r, k))), [
    ["Superset A", "A1", "Press", 3, 3, false, ["22 kg × 10, 9 reps", "22.5 kg × 1 rep"]],
    ["", "A2", "Pull-up", 1, 2, true, ["8 reps"]],
    ["", "", "Squat", 0, 2, false, ["100 kg × 8-10 reps"]],
  ]);
});

test("the two sides of a set are one, and a time done is not known", () => {
  const goal = { 10: 60 };
  const side = (done) => listed([X.plank], [row("a:right", 0, 1, goal), row("a:left", 0, done, goal), row("b:right", 0, 0, goal), row("b:left", 0, 0, goal)]).rows[0];
  assert.deepEqual(["done", "total", "runs"].map((k) => get(side(0), k)), [0, 2, ["1:00"]]);
  assert.deepEqual(["done", "total", "runs"].map((k) => get(side(1), k)), [1, 2, []]);
  assert.deepEqual(get(listed([["Held", 5, "kg", "", -1, ""]], [row("a", 0, 0, { 5: 10000, 10: 60 })]).rows[0], "runs"), ["10 kg × 1:00"]);
  assert.deepEqual(get(listed([X.run], [row("a", 0, 0, { 12: 3000 })]).rows[0], "runs"), ["3 km"]);
  assert.deepEqual(get(listed([X.squat], [row("a", 0, 0, { 5: 60000 })]).rows[0], "runs"), ["60 kg"]);
  assert.deepEqual(get(listed([X.pull], [row("a", 0, 0)]).rows[0], "runs"), []);
});

test("the list scrolls, and closing it confirms nothing", () => {
  const watch = working();
  watch.select("exercises");
  assert.ok(watch.texts().includes("Close"));
  const at = watch.app.session.listAt();
  watch.key("up");
  assert.equal(watch.app.session.listAt(), Math.max(0, at - 1));
  for (let i = 0; i < 20; i++) watch.key("down");
  assert.ok(watch.texts().length > 0);
  watch.key("start");
  assert.equal(watch.app.session.listAt(), null);
  watch.key("start");
  assert.deepEqual(events(watch), []);
  watch.wait(1);
  watch.key("start");
  assert.equal(events(watch).length, 1);
  watch.select("exercises");
  watch.key("back");
  assert.equal(watch.app.session.listAt(), null);
  assert.equal(events(watch).length, 1);
});

test("the list closes by itself when the rest ends", () => {
  const watch = working();
  watch.key("start");
  watch.select("exercises");
  watch.wait(60);
  assert.notEqual(watch.app.session.listAt(), null);
  watch.wait(61);
  assert.equal(watch.app.session.listAt(), null);
});
