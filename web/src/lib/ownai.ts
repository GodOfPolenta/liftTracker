// SPDX-License-Identifier: AGPL-3.0-or-later
// Routines written by the person's own AI, by copy and paste (docs/shared-routine.md, "With one's own AI"): the text to take there, and
// what comes back. The answer is read by `cleanShared`, like any routine written by someone else.

import rules from "../assets/own-ai.md?raw";
import { gymInUse, itemText } from "./gyms";
import type { Locale } from "./i18n";
import { keep, settleRests } from "./groups";
import { finished } from "./plan";
import { fold } from "./search";
import { cleanShared, line, MAX_EXERCISES, MAX_NAME, type Shared } from "./shared";
import { counted, dayOf, isoDay, mondayOf, ordered, repsOf } from "./stats";
import type { State } from "./store";
import type { Exercise, Gym, LoadMode, Routine, Workout, WorkoutSet } from "./types";
import { type Units, unitsOf } from "./units";
import { sidedTime } from "./workout";

export const MAX_REQUEST = 2000;
const MAX_ROUTINES = 14;
const MOST_DONE = 60;
const LAST_WORKOUTS = 10;
const LAST_ROUTINES = 8;
/** An answer is a few thousand characters; a whole conversation pasted by mistake must not stop the page. */
const MAX_ANSWER = 300_000;

type Known = Pick<State, "profile" | "gyms" | "exercises" | "workouts" | "routines" | "measurements">;

const usable = (e: Exercise) => !e.archived && !e.deleted_at;
const oneLine = (text: string | null | undefined, max = 300) => line(text ?? "", max);

/** The names the AI may use: the common exercises that the gym allows, those of the person and all they have done. */
export function offered({ exercises, workouts, routines }: Pick<Known, "exercises" | "workouts" | "routines">, gym: Gym | undefined): Exercise[] {
  const theirs = new Set([
    ...finished(workouts.values()).flatMap((w) => w.exercises.map((e) => e.exercise.id)),
    ...[...routines.values()].filter((r) => !r.deleted_at).flatMap((r) => r.content.exercises.map((e) => e.exercise_id)),
  ]);
  const kinds = gym?.equipment.length ? new Set(gym.equipment.map((e) => e.kind)) : null;
  const possible = (e: Exercise) => !kinds || e.equipment_kinds.length === 0 || e.equipment_kinds.some((k) => kinds.has(k));
  // The catalog has a translated name for the exercises people really do.
  return [...exercises.values()].filter((e) => usable(e) && (e.source === "custom" || theirs.has(e.id) || (e.name_it && possible(e))));
}

const timed = (e: Exercise) => e.tracking_type === "duration" || e.tracking_type === "weight_duration";
const marks = (e: Exercise) => `${timed(e) ? (e.unilateral ? " [timed, each side]" : " [timed]") : ""}${e.default_load_mode === "per_side" ? " [per side]" : ""}`;

function names(list: Exercise[]): string {
  const byMuscle = new Map<string, string[]>();
  for (const e of list) {
    const muscle = e.primary_muscles[0] ?? "other";
    byMuscle.set(muscle, [...(byMuscle.get(muscle) ?? []), `${oneLine(e.name_en, MAX_NAME)}${marks(e)}`]);
  }
  return [...byMuscle].sort(([a], [b]) => a.localeCompare(b)).map(([muscle, all]) => `${muscle}:\n${all.sort().map((n) => `- ${n}`).join("\n")}`).join("\n");
}

const HOW: Record<LoadMode, string> = { total: "in all", per_hand: "per hand", per_side: "per side" };

function setText(s: WorkoutSet, e: Exercise, u: Units): string {
  const reps = repsOf(s);
  const what = s.duration_s && !reps ? `${s.duration_s} s${sidedTime(s) ? " each side" : ""}` : `${reps ?? "?"} reps`;
  // Written otherwise than usual: read as usual it would be twice the load, or half.
  const how = s.load_mode && s.load_mode !== e.default_load_mode ? ` ${HOW[s.load_mode]}` : "";
  return `${what}${s.load_kg ? ` x ${u.shownLoad(s.load_kg)} ${u.mass}${how}` : ""}${s.rir != null ? ` (RIR ${s.rir})` : ""}`;
}

const together = (all: string[]): string => {
  const out: [string, number][] = [];
  for (const text of all) if (out.at(-1)?.[0] === text) out.at(-1)![1]++;
  else out.push([text, 1]);
  return out.map(([text, n]) => (n > 1 ? `${n} x (${text})` : text)).join(", ");
};

/** Every exercise done, the last ones first: how often, when and what the last time. */
function done(past: Workout[], exercises: Map<string, Exercise>, u: Units): string[] {
  const seen = new Map<string, { times: number; day: string; sets: string }>();
  for (const w of [...ordered(past)].reverse()) {
    for (const id of new Set(w.exercises.map((e) => e.exercise.id))) {
      const sets = w.exercises.filter((e) => e.exercise.id === id).flatMap((e) => e.sets.filter(counted));
      if (!exercises.has(id) || sets.length === 0) continue;
      const before = seen.get(id);
      if (before) before.times++;
      else seen.set(id, { times: 1, day: w.started_at.slice(0, 10), sets: together(sets.map((s) => setText(s, exercises.get(id)!, u))) });
    }
  }
  return [...seen].slice(0, MOST_DONE).map(([id, d]) => `- ${oneLine(exercises.get(id)!.name_en, MAX_NAME)}: ${d.times} times, last ${d.day}: ${d.sets}`);
}

/** A routine in the form the answer has. The loads stay out: the app works them out again. */
function written(r: Routine, exercises: Map<string, Exercise>, notes: boolean): string {
  const items = r.content.exercises.filter((e) => exercises.has(e.exercise_id)).map((e) => {
    const sets: Record<string, unknown>[] = [];
    for (const { load_kg: _, load_mode: __, ...s } of e.sets) {
      // The rest of the exercise, and that of the warm-ups, need no saying: the answer has none on a set.
      const next = Object.fromEntries(Object.entries(s).filter(([k, v]) => v != null && !(k === "rest_s" && (v === e.rest_s || s.set_type === "warmup"))));
      const { times, ...last } = sets.at(-1) ?? {};
      if (JSON.stringify(last) === JSON.stringify(next)) sets.at(-1)!.times = (times as number) + 1;
      else sets.push({ times: 1, ...next });
    }
    return { exercise: exercises.get(e.exercise_id)!.name_en, ...(e.superset_group != null && { superset_group: e.superset_group }), ...(e.rest_s != null && { rest_s: e.rest_s }), ...(notes && e.notes?.trim() && { notes: e.notes }), sets };
  });
  return JSON.stringify({ name: r.name, ...(notes && r.content.notes?.trim() && { notes: r.content.notes }), exercises: items });
}

function howItWent(w: Workout): string {
  const f = w.feedback;
  return [
    f?.energy != null && `energy ${f.energy} of 5`,
    f?.pain ? `pain ${f.pain} of 10${f.pain_where ? ` (${oneLine(f.pain_where)})` : ""}` : "",
    w.notes?.trim() && `note: ${oneLine(w.notes)}`,
    ...w.exercises.flatMap((e) => (e.session_notes?.trim() ? `${oneLine(e.exercise.name, MAX_NAME)}: ${oneLine(e.session_notes)}` : [])),
  ].filter(Boolean).join("; ");
}

export interface Asked {
  request: string;
  /** Body weight, pain, energy and notes: only when the person says so. */
  personal: boolean;
  locale: Locale;
  now?: number;
}

/** All that the AI needs, in one text: it is not assumed to open links or to know the app. */
export function textFor(state: Known, o: Asked): string {
  const { exercises } = state;
  const u = unitsOf(state.profile, "en");
  const gym = gymInUse(state);
  const past = finished(state.workouts.values());
  const today = dayOf(new Date(o.now ?? Date.now()).toISOString());
  const weekly = [0, 1, 2, 3].map((n) => past.filter((w) => mondayOf(dayOf(w.started_at)) === mondayOf(today) - 7 * (n + 1)).length);
  const recent = [...ordered(past)].reverse().slice(0, LAST_WORKOUTS);
  const routines = [...state.routines.values()].filter((r) => !r.deleted_at && r.content.exercises.length > 0).slice(0, LAST_ROUTINES);
  const weight = o.personal ? [...state.measurements.values()].filter((m) => !m.deleted_at && m.kind === "body_mass").sort((a, b) => a.measured_at.localeCompare(b.measured_at)).at(-1) : undefined;
  const lifted = done(past, exercises, u);
  const part = (title: string, lines: string[]) => (lines.length > 0 ? `### ${title}\n\n${lines.join("\n")}` : "");
  return [
    rules.trim(),
    "# What the person asks",
    `Answer in ${o.locale === "it" ? "Italian" : "English"}.`,
    o.request.trim() || "They have not written a request: ask what they want.",
    "# Data",
    `Today is ${isoDay(today)}. Weights are in ${u.mass}.`,
    part("Equipment", gym?.equipment.length ? gym.equipment.map((e) => `- ${oneLine(itemText(e, u.load, "as many as needed"))}`) : ["Not written in the app. Ask where they train and what is there, unless they have said it."]),
    part("Exercises they have done", past.length === 0 ? ["No workouts in the app. Ask how long they have trained and what they lift, unless they have said it."] : [`Workouts in the last four full weeks, the latest first: ${weekly.join(", ")}.`, ...lifted]),
    part("Last workouts", recent.map((w) => `- ${w.started_at.slice(0, 10)}: ${oneLine(w.name, MAX_NAME)}, ${Math.round((Date.parse(w.ended_at!) - Date.parse(w.started_at)) / 60_000)} minutes${o.personal && howItWent(w) ? `; ${howItWent(w)}` : ""}`)),
    part("Routines they have now", routines.map((r) => written(r, exercises, o.personal))),
    weight ? `### Body weight\n\n${u.weight(weight.value)}, on ${weight.measured_at.slice(0, 10)}` : "",
    `### Exercises you may use\n\nBy main muscle.\n\n${names(offered(state, gym))}`,
  ].filter(Boolean).join("\n\n");
}

/** Where a routine, or the list of them, may begin: braces in the words around it do not count. */
const BEGINS = /\{\s*"(?:routines|name|notes|exercises)"\s*:/g;

/** The {...} that begins at `from`, or null when it does not end. */
function whole(text: string, from: number): string | null {
  let [depth, quoted] = [0, false];
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return text.slice(from, i + 1);
  }
  return null;
}

/** Without what JSON does not allow and an AI may write: comments, commas too many, new lines inside a text. */
const tidied = (json: string) =>
  json
    .replace(/"(?:[^"\\]|\\[^])*"|\/\/[^\n]*|\/\*[^]*?\*\//g, (part) => (part.startsWith('"') ? part.replace(/\n/g, "\\n").replace(/[\r\t]/g, " ") : ""))
    .replace(/("(?:[^"\\]|\\[^])*")|,(?=\s*[}\]])/g, (_, text?: string) => text ?? "");

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function parsed(json: string): unknown {
  for (const text of [json, tidied(json)]) {
    try {
      return JSON.parse(text);
    } catch {
      // The next way to read it, if there is one.
    }
  }
  return null;
}

interface Block {
  routines: Record<string, unknown>[];
}

/** The blocks with routines, and whether some could not be read: what is whole inside a broken one is kept. */
function blocksIn(text: string): { blocks: Block[]; faulty: boolean } {
  const blocks: Block[] = [];
  let [end, faulty] = [0, false];
  for (const { index } of text.matchAll(BEGINS)) {
    if (index < end) continue;
    const part = whole(text, index);
    const v = part === null ? null : parsed(part);
    if (!isObject(v)) {
      faulty = true;
      continue;
    }
    end = index + part!.length;
    const all = Array.isArray(v.routines) ? v.routines : [v];
    const routines = all.filter((r): r is Record<string, unknown> => isObject(r) && Array.isArray(r.exercises));
    if (routines.length < all.length) faulty = true;
    if (routines.length > 0) blocks.push({ routines });
  }
  return { blocks, faulty };
}

const plain = (name: string) => fold(name).replace(/[^a-z0-9]+/g, "");
const unmarked = (name: string) => name.replace(/\s*\[(timed|timed, each side|per side)\]/gi, "");
const count = (v: unknown): unknown => (typeof v === "string" && /^\d+([.,]\d+)?$/.test(v.trim()) ? Number(v.replace(",", ".")) : v);

/** The sets of an exercise, also in the shorter ways an AI may write them: "sets": 3 beside the reps, "reps": "6-8". */
function setsOf(item: Record<string, unknown>, u: Pick<Units, "storedLoad">): unknown[] {
  const { sets, ...rest } = item;
  const all = Array.isArray(sets) ? sets.filter(isObject) : typeof count(sets) === "number" ? [{ ...rest, rest_s: null, times: sets }] : [];
  return all.flatMap((s) => {
    const v = Object.fromEntries(Object.entries(s).map(([k, x]) => [k, count(x)]));
    const range = /^\s*(\d+)\s*[-–—]\s*(\d+)\s*$/.exec(String(v.reps ?? v.reps_min ?? ""));
    const [low, high] = range ? [Number(range[1]), Number(range[2])] : [v.reps_min ?? v.reps, v.reps_max ?? v.reps];
    const type = typeof v.set_type === "string" ? v.set_type.toLowerCase() : "";
    const set_type = /warm/.test(type) ? "warmup" : type === "drop" || type === "failure" ? type : "normal";
    const load = typeof v.load === "number" && v.load > 0 ? u.storedLoad(v.load) : null;
    const goal = [low, high, v.duration_s, v.distance_m].some((x) => typeof x === "number") || set_type === "failure";
    const times = typeof v.times === "number" ? Math.min(30, Math.max(0, Math.round(v.times))) : 1;
    return goal ? Array<unknown>(times).fill({ ...v, reps_min: low, reps_max: high, set_type, load_kg: load, load_mode: null }) : [];
  });
}

export interface Answer {
  routines: Shared[];
  /** Names that are no exercise of the app, as the AI wrote them. */
  unknown: string[];
  /** Something was cut or could not be read, and is not in `routines`. */
  faulty: boolean;
}

/** The routines in what was pasted: the block alone or the whole message; null when it holds none. */
export function readAnswer(pasted: string, exercises: Map<string, Exercise>, u: Pick<Units, "storedLoad">): Answer | null {
  // Special spaces, as some chats put in code.
  const text = pasted.slice(0, MAX_ANSWER).replace(/[\u00a0\u2007\u202f]/g, " ");
  let { blocks, faulty } = blocksIn(text);
  // A phone may have turned the quotes into curly ones.
  if (blocks.length === 0 && !faulty) ({ blocks, faulty } = blocksIn(text.replace(/[“”„‟«»]/g, '"')));
  if (blocks.length === 0) return faulty ? { routines: [], unknown: [], faulty } : null;

  const byName = new Map<string, Exercise>();
  // The last ones win: the English name, which is the one in the list, and the person's own.
  const all = [...exercises.values()].filter(usable);
  for (const source of ["builtin", "custom"])
    for (const name of ["name_it", "name_en"] as const) for (const e of all) if (e.source === source && e[name]) byName.set(plain(e[name]), e);

  const unknown = new Set<string>();
  const routines = new Map<string, Shared>();
  for (const block of blocks) {
    const names = new Map<string, number>();
    for (const r of block.routines) {
      const own = new Map<string, Exercise>();
      const items = (r.exercises as unknown[]).slice(0, MAX_EXERCISES).filter(isObject).map((item, key) => {
        const name = oneLine(typeof item.exercise === "string" ? item.exercise : typeof item.name === "string" ? item.name : "", MAX_NAME);
        const known = byName.get(plain(unmarked(name)));
        if (!known && name) unknown.add(name);
        if (known?.source === "custom") own.set(known.id, known);
        const sets = setsOf(item, u);
        if (!name || sets.length === 0) faulty = true;
        const [group, rest] = [count(item.superset_group), count(item.rest_s)];
        return { key, exercise_id: known?.id, superset_group: typeof group === "number" ? group : null, rest_s: typeof rest === "number" ? rest : null, notes: item.notes, estimated: true, sets };
      });
      // An exercise left out of a superset takes its rest along: the one after the round must stay.
      const kept = settleRests(items, keep(items, (e) => e.exercise_id !== undefined && e.sets.length > 0), { id: (e) => e.key, rest: (e) => e.rest_s, none: 0, set: (e, rest_s) => ({ ...e, rest_s }) });
      const title = oneLine(typeof r.name === "string" ? r.name : "", MAX_NAME) || "AI";
      const shared = cleanShared({ name: title, content: { notes: r.notes, exercises: kept }, exercises: [...own.values()] }, exercises);
      const nth = (names.get(title) ?? 0) + 1;
      names.set(title, nth);
      // The AI may have written a routine again further down: the last one counts.
      if (shared) routines.set(`${title}#${nth}`, shared);
    }
  }
  return { routines: [...routines.values()].slice(0, MAX_ROUTINES), unknown: [...unknown], faulty };
}

/** What to tell the AI when its answer cannot be used as it is. In its words, for the person to paste. */
export function askAgain(problem: "cut" | "none" | { unknown: string[] }): string {
  if (problem === "cut") return "A part of the JSON block is missing or is not valid JSON. Write the whole block again, complete, in one block of code. If it is too long, write one routine for each message. It must follow the form described under \"The answer\".";
  if (problem === "none") return "liftTracker found no routine in your answer. Write the whole JSON block again, exactly in the form described under \"The answer\".";
  return `These names are not in "Exercises you may use": ${problem.unknown.join("; ")}. Replace each with a name from that list, letter by letter, and write the whole JSON block again.`;
}
