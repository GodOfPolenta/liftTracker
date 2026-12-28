// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { canListen, joined, listen } from "./voice";

const g = globalThis as Record<string, unknown>;
type Fake = Record<string, any>;
let made: Fake[] = [];

class Recognition {
  start = vi.fn();
  stop = vi.fn();
  constructor() {
    made.push(this as Fake);
  }
}

beforeEach(() => {
  made = [];
  g.isSecureContext = true;
});
afterEach(() => {
  for (const name of ["isSecureContext", "LiftTrackerHost", "LiftTrackerVoice", "SpeechRecognition", "webkitSpeechRecognition"]) delete g[name];
});

test("there is a microphone only where something understands speech", () => {
  expect(canListen()).toBe(false);
  g.webkitSpeechRecognition = Recognition;
  expect(canListen()).toBe(true);
  g.isSecureContext = false;
  expect(canListen()).toBe(false);
  // Inside an app without `listen` the browser's own does not work.
  g.isSecureContext = true;
  g.LiftTrackerHost = {};
  expect(canListen()).toBe(false);
  g.LiftTrackerHost = { listen: () => undefined };
  expect(canListen()).toBe(true);
});

test("the app opens the system's page and gives the words back once", () => {
  const asked = vi.fn();
  const heard = vi.fn();
  const ended = vi.fn();
  g.LiftTrackerHost = { listen: asked };
  expect(listen("it-IT", heard, ended)).toBeNull();
  expect(asked).toHaveBeenCalledWith("it-IT");
  (g.LiftTrackerVoice as Fake).heard("heard", "tre serie di squat");
  expect(heard).toHaveBeenCalledWith("tre serie di squat");
  expect(ended.mock.calls).toEqual([[null]]);
  expect(g.LiftTrackerVoice).toBeUndefined();
  listen("it-IT", heard, ended);
  (g.LiftTrackerVoice as Fake).heard("missing", "");
  expect(heard).toHaveBeenCalledTimes(1);
  expect(ended).toHaveBeenLastCalledWith("missing");
});

test("in a browser the words grow while the person speaks, until they stop", () => {
  g.SpeechRecognition = Recognition;
  const heard = vi.fn();
  const ended = vi.fn();
  const stop = listen("en-GB", heard, ended)!;
  const r = made[0]!;
  expect([r.lang, r.continuous]).toEqual(["en-GB", true]);
  r.onresult({ results: [[{ transcript: "three sets" }]] });
  r.onresult({ results: [[{ transcript: "three sets" }], [{ transcript: " of squats" }]] });
  expect(heard).toHaveBeenLastCalledWith("three sets of squats");
  stop();
  expect(r.stop).toHaveBeenCalled();
  r.onend();
  expect(ended.mock.calls).toEqual([[null]]);
});

test("a microphone that is refused, and silence", () => {
  g.SpeechRecognition = Recognition;
  for (const [error, why] of [["not-allowed", "denied"], ["no-speech", "closed"], ["network", "missing"]] as const) {
    const ended = vi.fn();
    listen("en", vi.fn(), ended);
    made.at(-1)!.onerror({ error });
    made.at(-1)!.onend();
    expect(ended.mock.calls).toEqual([[why]]);
  }
});

test("words are added to what is written", () => {
  expect(joined("", "ciao")).toBe("ciao");
  expect(joined("Cambia la spinta ", "con meno serie")).toBe("Cambia la spinta con meno serie");
});
