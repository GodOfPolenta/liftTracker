// SPDX-License-Identifier: AGPL-3.0-or-later
// Public demo without a server: answers the app's requests in the page, with the invented data of seed.py
// moved so that they end today. Started before the app; nothing leaves the page.
import { pickLocale } from "../src/lib/i18n";
import { muscleSets } from "../src/lib/muscles";
import { monday } from "../src/lib/plan";
import { getState } from "../src/lib/store";
import { exerciseSessions } from "../src/lib/stats";
import { summarize } from "../src/lib/workout";
import { kv, put } from "./idb";
import type { Exercise, Proposal, Routine } from "../src/lib/types";

type Row = { key: string; kind?: string; path?: string; value: any };
const answers = new Map<string, any>();
let slugs: Record<string, string> = {};
const real = fetch.bind(window);
const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(body instanceof Blob ? body : JSON.stringify(body), { status, headers });

export async function prepare(): Promise<void> {
  const locale = pickLocale(undefined, navigator.languages);
  slugs = await (await real("slugs.json")).json();
  const text = await (await real(`data.${locale}.json`)).text();
  const made = /"key":"day","value":"([\d-]+)"/.exec(text)![1]!;
  const shift = day(new Date()) - Date.parse(made) / 86_400_000;
  const moved = text.replace(/"(\d{4}-\d\d-\d\d)(?=["T])/g, (_, d: string) => `"${new Date(Date.parse(d) + shift * 86_400_000).toISOString().slice(0, 10)}`);
  const exercises: Exercise[] = [];
  for (const row of JSON.parse(moved) as Row[]) {
    if (row.key === "doc") put("docs", `${row.kind}:${row.value.id}`, row.value);
    else if (row.key === "answer") answers.set(row.path!, row.value);
    else if (row.key === "exercise") exercises.push(row.value);
    else if (row.key === "proposals") kv("proposals", row.value);
  }
  const { profile, ...me } = answers.get("/api/v1/me");
  put("docs", `profile:${me.id}`, profile);
  kv("me", me);
  kv("token", "demo");
  kv("catalog", exercises);
  kv("catalogEtag", "demo");
  kv("cursor", 1);
}

/** Totals per day or calendar week, counted from the workouts on the page so that new ones show up. */
function periods(group: string | null) {
  const s = getState();
  const found = new Map<string, any>();
  const period = (at: string) => {
    const d = new Date(at);
    const start = new Date(day(group === "day" ? d : monday(d)) * 86_400_000).toISOString().slice(0, 10);
    const empty = { start, workouts: 0, duration_s: 0, sets: 0, volume_kg: 0, sets_per_muscle: {}, cardio_sessions: 0, cardio_duration_s: 0, cardio_distance_m: 0, list: [] };
    if (!found.has(start)) found.set(start, empty);
    return found.get(start);
  };
  const all = [...s.workouts.values()].filter((w) => w.ended_at && !w.deleted_at).sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
  for (const w of all) {
    const p = period(w.started_at);
    const sum = summarize(w);
    p.workouts++;
    p.duration_s += sum.durationS ?? 0;
    p.volume_kg += sum.volumeKg;
    p.sets += w.exercises.reduce((n, e) => n + e.sets.filter((x) => x.completed && x.set_type !== "warmup").length, 0);
    p.list.push(w);
    p.sets_per_muscle = muscleSets(p.list, s.exercises);
  }
  for (const c of answers.get("/api/v1/cardio").sessions) {
    const p = period(c.started_at);
    p.cardio_sessions++;
    p.cardio_duration_s += c.summary.duration_s;
    p.cardio_distance_m += c.summary.distance_m;
  }
  return { periods: [...found.values()].sort((a, b) => a.start.localeCompare(b.start)).map(({ list: _, ...p }) => p) };
}

function exercise(path: string) {
  const id = path.split("/").pop()!;
  const known = answers.get(path) ?? { records: {}, record_history: [] };
  const sessions = exerciseSessions(getState().workouts.values(), id);
  const records = { ...known.records };
  for (const x of sessions) {
    for (const [kind, value] of [["max_load", x.max_load_kg], ["e1rm", x.e1rm_kg], ["session_volume", x.volume_kg]] as const) {
      if (value && value > (records[kind]?.value ?? 0)) records[kind] = { value, at: x.started_at };
    }
  }
  return { ...known, sessions, records };
}

async function media(id: string, query: URLSearchParams): Promise<Response> {
  const slug = slugs[id];
  if (!slug) return reply({ error: "not_found" }, 404);
  const view = query.get("view") ?? "front";
  const file = await real(`animations/${query.get("style") === "drawn" ? "" : query.get("model") === "woman" ? "3d-woman/" : "3d/"}${slug}-${view}.webp`);
  if (!file.ok) return reply({ error: "not_found" }, 404);
  return reply(new Blob([await file.arrayBuffer()], { type: "image/webp" }), 200, { "X-Media-View": view, "X-Media-Views": "front,back" });
}

function invitation() {
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
  return {
    id: "demo", secret: "demodemodemodemodemo01", max_people: 100, used: 1, created_at: day(-1), expires_at: day(89), open: true,
    gym: { id: "g", name: "City Gym" }, group: null, people: [{ id: "p1", name: "Sara", arrived_at: day(-1) }],
  };
}

async function answer(method: string, url: URL, body: any): Promise<Response> {
  const path = url.pathname;
  if (path === "/api/v1/me/copy") return reply({ server: null, connected: null });
  if (path === "/api/v1/people") return reply({ people: [{ id: "p1", name: "Sara", devices: 1, group_ids: ["g1"], assistant: null }] });
  if (path === "/api/v1/groups") return reply({ groups: [{ id: "g1", name: "", coach_id: null }] });
  if (path === "/api/v1/invitations") return reply({ invitations: [invitation()] });
  if (path.startsWith("/api/v1/invitations/")) return reply(invitation());
  if (path === "/api/v1/me/invitations") return reply({ from: "City Gym", many: true, gym: "City Gym", group: null, has_gym: false, has_group: false });
  if (path === "/api/v1/me/received") return reply({ routines: [] });
  if (path === "/api/v1/me/groups") return reply({ groups: [], friends: [], coaches: [], athletes: [] });
  if (path.startsWith("/api/v1/media/")) return media(path.split("/").pop()!, url.searchParams);
  if (path.startsWith("/api/v1/import/")) return reply({ error: "demo", message: "not in the demo" }, 400);
  if (method === "PUT" && path.startsWith("/api/v1/coach/notes/")) {
    const all = answers.get("/api/v1/coach/notes");
    all.notes = all.notes.filter((n: any) => n.id !== body.id);
    if (!body.deleted_at) all.notes.unshift({ ...body, updated_by: "user" });
    return reply(body);
  }
  if (path.endsWith("/decision")) {
    const p = getState().proposals.find((x) => path.includes(x.id)) as Proposal;
    if (body.decision === "approve") {
      const old = getState().routines.get(p.routine_id!) as Routine;
      changed = { ...old, content: p.content, revision: 2, updated_at: new Date().toISOString() };
    }
    return reply({ id: p.routine_id });
  }
  if (method === "PUT") return reply(body);
  if (path === "/api/v1/changes") {
    const changes = changed ? [{ seq: 2, kind: "routine", id: changed.id, updated_at: changed.updated_at, deleted: false }] : [];
    return reply({ changes, next: 2, more: false });
  }
  if (changed && path === `/api/v1/routines/${changed.id}`) {
    const doc = changed;
    changed = null;
    return reply(doc);
  }
  if (path === "/api/v1/exercises") return new Response(null, { status: 304 });
  if (path === "/api/v1/proposals") return reply({ proposals: getState().proposals });
  if (path === "/api/v1/stats/periods") return reply(periods(url.searchParams.get("group")));
  if (path.startsWith("/api/v1/stats/exercises/")) return reply(exercise(path));
  if (path === "/api/v1/coach/comments") {
    const id = url.searchParams.get("target_id");
    const { comments } = answers.get(path);
    return reply({ comments: id ? comments.filter((c: any) => c.target_id === id) : comments });
  }
  const found = answers.get(path + url.search) ?? answers.get(path);
  return found ? reply(found) : reply({ error: "not_found" }, 404);
}
let changed: Routine | null = null;

window.fetch = (input, init) => {
  const url = new URL(String(input), "https://demo.invalid");
  if (!url.pathname.startsWith("/api/")) return real(input, init);
  return answer(init?.method ?? "GET", url, typeof init?.body === "string" ? JSON.parse(init.body) : null);
};
