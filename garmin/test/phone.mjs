// SPDX-License-Identifier: AGPL-3.0-or-later
// A pretend phone for Garmin's simulator: answers as the Android app does (docs/garmin.md), with two example routines, any key
// and no workout of its own. It prints what the watch sends. Stop it to see the watch without the phone.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const { r, g } = JSON.parse(readFileSync(new URL("../../android/core/src/test/resources/garmin/routines-watch.json", import.meta.url), "utf8"));
const date = (ahead) => {
  const d = new Date(Date.now() + ahead * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const list = { ...r, m: String(Date.now()), d: [0, 1].map((n) => [date(n), r.d[n][1]]) };
let ack = 0;
let heart = 0;
/** Of the workout started on the watch: the copy the page would make. */
let workout = null;

function apply([seq, type, id, of, at, load, reps, , ids]) {
  if (seq <= ack) return;
  ack = seq;
  if (type === "b") {
    const row = list.i.find(([from]) => from === of);
    const plan = g.find(([n]) => n === row?.[1])?.[1];
    if (plan) workout = { i: id, ...plan, r: -1, s: plan.s.map((s, n) => [ids[n], ...s.slice(1)]), b: at, e: 1 };
  } else if (type === "e") workout = null;
  else if (workout?.i === id) {
    const set = workout.s.find(([x]) => x === of);
    if (!set) return;
    if (type === "d") [set[5], set[6], set[8], workout.r] = [load, reps, 1, set[7] ? at + set[7] : -1];
    if (type === "u") [set[8], workout.r] = [0, -1];
    set[11] = type === "s" ? at : -1;
  }
}

createServer(async (request, response) => {
  let text = "";
  for await (const part of request) text += part;
  const body = JSON.parse(text);
  body.e.forEach(apply);
  if (body.h.length) heart = body.h.at(-2);
  // Always whole: the number only has to change.
  const answer = { v: (Math.floor(Date.now() / 1000) % 1_000_000) + 1, a: ack, h: heart, ...(workout ? { w: workout } : {}) };
  if (!workout && body.r !== list.m) answer.r = list;
  const one = !workout && body.g && g.find(([n]) => n === body.g);
  if (one) answer.g = one;
  console.log(new Date().toLocaleTimeString(), text, "->", JSON.stringify(answer).length, "bytes");
  const out = JSON.stringify(answer);
  response.writeHead(200, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(out) }).end(out);
}).listen(28761, "127.0.0.1", () => console.log("The pretend phone is on. Ctrl+C to stop it."));
