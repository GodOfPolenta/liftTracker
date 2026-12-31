// SPDX-License-Identifier: AGPL-3.0-or-later
// A pretend watch around the real source: clock, storage, sensor, requests and a screen that writes SVG.

import { readFileSync } from "node:fs";
import { fromJson, Lang, load, toJson } from "./monkeyc.mjs";

const K = (names, from = 1) => Object.fromEntries(names.map((n, i) => [n, from + i]));

/** Text heights as parts of the screen, close to those of the round watches. The real ones differ per model. */
const FONTS = { FONT_XTINY: 0.1, FONT_TINY: 0.115, FONT_SMALL: 0.13, FONT_MEDIUM: 0.15, FONT_NUMBER_MILD: 0.17, FONT_NUMBER_MEDIUM: 0.23, FONT_NUMBER_HOT: 0.31 };

export function strings(language) {
  const xml = readFileSync(new URL(`../resources${language === "it" ? "-ita" : ""}/strings/strings.xml`, import.meta.url), "utf8");
  return Object.fromEntries([...xml.matchAll(/<string id="(\w+)">([^<]*)<\/string>/g)].map((m) => [m[1], m[2]]));
}

export class Watch {
  constructor({ size = 260, height = size, amoled = false, buttons = true, language = "en", storage = new Map(), now = 1_797_955_000 } = {}) {
    Object.assign(this, { size, height, storage, now, ticks: 5000, vibrations: 0, randoms: 0, requests: [], signIns: [], views: [], closed: false });
    const watch = this;
    const Strings = strings(language);
    const settings = {
      screenShape: size === height ? 1 : 3,
      is24Hour: true,
      inputButtons: buttons ? 31 : 5,
      ...(amoled ? { requiresBurnInProtection: true } : {}),
    };
    class Base extends Lang.Object {}
    class Item {
      initialize(label, sub, id) {
        Object.assign(this, { label, sub, id });
      }
      getId() {
        return this.id;
      }
    }
    class Menu2 {
      initialize() {
        this.items = [];
      }
      addItem(item) {
        this.items.push(item);
      }
    }
    this.source = load({
      Rez: { Strings: Object.fromEntries(Object.keys(Strings).map((k) => [k, k])) },
      Application: {
        AppBase: Base,
        Storage: { getValue: (k) => (storage.has(k) ? fromJson(JSON.parse(storage.get(k))) : null), setValue: (k, v) => {
          const text = JSON.stringify(toJson(v));
          // Numbers take 5 bytes there, so the real limit of 32 kB comes sooner than here.
          if (this.full || text.length > 20_000) throw new Error("storage");
          storage.set(k, text);
        }, deleteValue: (k) => void storage.delete(k) },
      },
      Attention: { VibeProfile: class {}, vibrate: () => void this.vibrations++ },
      Communications: {
        ...K(["HTTP_REQUEST_METHOD_POST", "REQUEST_CONTENT_TYPE_JSON", "HTTP_RESPONSE_CONTENT_TYPE_JSON"]),
        BLE_CONNECTION_UNAVAILABLE: -104,
        NETWORK_RESPONSE_TOO_LARGE: -402,
        NETWORK_RESPONSE_OUT_OF_MEMORY: -403,
        OAUTH_RESULT_TYPE_URL: 0,
        registerForOAuthMessages: (callback) => void (this.signedIn = (data) => callback.invoke({ data: data && fromJson(data), responseCode: 200 })),
        makeOAuthRequest: (url, params, result, type, keys) => void this.signIns.push([url, toJson(params), result, type, toJson(keys)]),
        makeWebRequest: (url, body, options, callback) =>
          void this.requests.push({ url, body: toJson(body), key: options.get(Symbol.for("headers")).get("X-LiftTracker-Key"), reply: (code, data) => callback.invoke(code, data === null ? null : fromJson(data), options.get(Symbol.for("context"))) }),
      },
      Cryptography: { randomBytes: (n) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + 3 + 31 * this.randoms++) % 256) },
      Graphics: {
        ...Object.fromEntries(Object.keys(FONTS).map((f) => [f, f])),
        ...K(["TEXT_JUSTIFY_CENTER", "TEXT_JUSTIFY_LEFT", "ARC_CLOCKWISE"]),
        TEXT_JUSTIFY_VCENTER: 4,
        COLOR_TRANSPARENT: -1,
      },
      Math,
      Sensor: { SENSOR_HEARTRATE: 1, setEnabledSensors: () => {}, enableSensorEvents: (callback) => void (this.sensor = callback) },
      System: {
        SCREEN_SHAPE_ROUND: 1,
        BUTTON_INPUT_UP: 8,
        println: () => {},
        getTimer: () => this.ticks,
        getClockTime: () => ({ hour: 18, min: 5 }),
        getDeviceSettings: () => settings,
        exit: () => void (this.closed = true),
      },
      Time: { now: () => ({ value: () => this.now }), FORMAT_SHORT: 0 },
      Gregorian: {
        info: () => {
          const d = new Date(this.now * 1000);
          return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
        },
      },
      Timer: { Timer: class { start(callback) { watch.timer = callback; } stop() { watch.timer = null; } } },
      WatchUi: {
        View: Base,
        InputDelegate: Base,
        Menu2InputDelegate: Base,
        Menu2,
        MenuItem: Item,
        ...K(["KEY_ENTER", "KEY_UP", "KEY_DOWN", "KEY_MENU", "KEY_ESC"]),
        ...K(["SWIPE_UP", "SWIPE_DOWN", "SWIPE_LEFT", "SWIPE_RIGHT", "SLIDE_IMMEDIATE"]),
        requestUpdate: () => {},
        loadResource: (id) => Strings[id],
        pushView: (view, delegate) => void this.views.push([view, delegate]),
        popView: () => void this.views.pop(),
      },
    });
    this.app = this.source.make(this.source.LiftTrackerApp, []);
    this.app.onStart(null);
    [this.view, this.delegate] = this.app.getInitialView();
    this.draw();
  }

  /** Seconds go by, one tick each; `bpm` is what the sensor reads. */
  wait(seconds, bpm = null) {
    for (let i = 0; i < seconds; i++) {
      this.now += 1;
      this.ticks += 1000;
      if (bpm !== null) this.sensor?.invoke({ heartRate: bpm });
      this.timer.invoke();
    }
    return this;
  }

  /** The last request, answered. */
  reply(code, data = {}) {
    this.requests.at(-1).reply(code, data);
    return this;
  }

  /** Opens the menu and picks the item with this id. */
  select(id) {
    this.key("menu");
    const [menu, delegate] = this.views.at(-1);
    delegate.onSelect(menu.items.find((i) => i.getId().description === id));
    return this;
  }

  key(name) {
    const keys = { start: 1, up: 2, down: 3, menu: 4, back: 5 };
    return this.delegate.onKey({ getKey: () => keys[name] });
  }

  /** A tap, in parts of the screen. */
  tap(x, y) {
    this.draw();
    return this.delegate.onTap({ getCoordinates: () => [Math.round(x * this.size), Math.round(y * this.height)] });
  }

  swipe(way) {
    return this.delegate.onSwipe({ getDirection: () => ({ up: 1, down: 2, left: 3, right: 4 })[way] });
  }

  stop() {
    this.app.onStop(null);
  }

  /** The screen as SVG; `words` keeps the texts drawn, with their places. */
  draw() {
    const out = [];
    this.words = [];
    let colour = "#000";
    let pen = 1;
    let clip = "";
    const { size, height } = this;
    const hex = (c) => `#${c.toString(16).padStart(6, "0")}`;
    const tall = (font) => Math.round(FONTS[font] * height);
    // Mean width of a letter as part of the height, by kind.
    const wide = (words, font) => Math.round([...words].reduce((sum, c) => sum + ("il.,:;·' |!".includes(c) ? 0.24 : "mwMW".includes(c) ? 0.62 : 0.43), 0) * tall(font));
    const add = (shape) => void out.push(shape.replace("/>", `${clip}/>`));
    const dc = {
      getWidth: () => size,
      getHeight: () => height,
      setColor: (c) => void (colour = hex(c)),
      clear: () => {},
      setAntiAlias: () => {},
      setPenWidth: (w) => void (pen = w),
      setClip: (x, y, w, h) => {
        out.push(`<clipPath id="c${out.length}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath>`);
        clip = ` clip-path="url(#c${out.length - 1})"`;
      },
      clearClip: () => void (clip = ""),
      getFontHeight: tall,
      getTextWidthInPixels: wide,
      drawText: (x, y, font, words, justify) => {
        const w = wide(words, font);
        const left = (justify & 3) === 1 ? x - w / 2 : x;
        this.words.push({ words, left, right: left + w, y, tall: tall(font), colour });
        out.push(`<text x="${left}" y="${y + tall(font) * 0.26}" font-size="${tall(font) * 0.76}" textLength="${w}" lengthAdjust="spacingAndGlyphs" fill="${colour}" xml:space="preserve">${words}</text>`);
      },
      fillCircle: (x, y, r) => add(`<circle cx="${x}" cy="${y}" r="${r}" fill="${colour}"/>`),
      fillRectangle: (x, y, w, h) => add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${colour}"/>`),
      fillRoundedRectangle: (x, y, w, h, r) => add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${colour}"/>`),
      drawRoundedRectangle: (x, y, w, h, r) => add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="none" stroke="${colour}" stroke-width="${pen}"/>`),
      fillPolygon: (points) => add(`<polygon points="${points.join(" ")}" fill="${colour}"/>`),
      drawLine: (a, b, c, d) => add(`<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="${colour}" stroke-width="${pen}"/>`),
      drawArc: (x, y, r, way, from, to) => {
        const at = (deg) => [x + r * Math.cos((deg * Math.PI) / 180), y - r * Math.sin((deg * Math.PI) / 180)].map((v) => v.toFixed(1));
        const sweep = (from - to + 360) % 360;
        add(`<path d="M${at(from)} A${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${at(to)}" fill="none" stroke="${colour}" stroke-width="${pen}"/>`);
      },
    };
    this.view.onUpdate(dc);
    const round = size === height;
    const shape = round ? `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/>` : `<rect width="${size}" height="${height}" rx="${size / 9}"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${height}" font-family="Roboto Condensed, Arial Narrow, sans-serif" font-weight="600"><clipPath id="s">${shape}</clipPath><g clip-path="url(#s)"><rect width="${size}" height="${height}"/>${out.join("")}</g></svg>`;
  }

  /** The texts on the screen, from top to bottom as drawn. */
  texts() {
    this.draw();
    return this.words.map((w) => w.words);
  }
}

/** An answer of docs/garmin.md with a workout; `change` is merged into the workout. */
export function answer(change = {}, a = 0, v = 100) {
  return {
    v,
    a,
    h: 0,
    w: {
      i: "w1",
      n: "Push",
      r: -1,
      l: [[2000, 4000, 6000, 8000, 10000, 12500]],
      x: [
        ["Dumbbell bench press", 1, "kg per hand", "reps", 0, ""],
        ["Plank", 6, "kg", "reps", -1, ""],
        ["Pull-up", 0, "kg", "reps", -1, ""],
      ],
      s: [
        ["a", 0, "Warm-up", "warmup", "", 6000, 10, 60, 1, 0, -1, -1],
        ["b", 0, "1/3", "normal", "8-10", 10000, 10, 120, 0, 1, -1, -1],
        ["c", 0, "2/3", "normal", "8-10", 10000, 10, 120, 0, 1, -1, -1],
        ["d", 0, "3/3", "normal", "8-10", 12500, 8, 120, 0, 1, -1, -1],
        ["e", 1, "1/1", "normal", "", -1, -1, 60, 0, 0, 45, -1],
        ["f", 2, "1/1", "normal", "8", -1, 8, 0, 0, 0, -1, -1],
      ],
      ...change,
    },
  };
}
