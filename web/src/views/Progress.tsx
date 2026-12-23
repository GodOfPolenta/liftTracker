// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { request } from "../lib/api";
import { artFor } from "../lib/art";
import { isCardioExercise } from "../lib/cardio";
import { scale } from "../lib/chart";
import { dates, day, kg, minutes } from "../lib/format";
import type { MessageKey } from "../lib/messages";
import { finished, monday, weeksAgo } from "../lib/plan";
import { exerciseName, loggedName } from "../lib/search";
import { timedText } from "../lib/tracking";
import { type ExerciseSession, exerciseSessions } from "../lib/workout";
import type { ExerciseRef } from "../lib/types";
import { ExerciseTile, Icon, Media, navigate, Page, useLocale, useStore, useT } from "../ui";
import { timeZone, YearCalendar } from "./Calendar";
import { Consistency, Strength } from "./Strength";
import { WeekMap, weekTitle } from "./WeekMap";

export interface RecordEvent {
  exercise_id: string;
  exercise: string | null;
  kind: "max_load" | "e1rm" | "set_volume" | "session_volume" | "reps_at_load";
  value: number;
  previous: number | null;
  workout_id: string;
  at: string;
  reps?: number;
  load_kg?: number;
}

interface RecordValue {
  value: number;
  at: string;
  reps?: number;
}

interface ExerciseStats {
  sessions: ExerciseSession[];
  records: Partial<Record<"max_load" | "e1rm" | "set_volume" | "session_volume", RecordValue>> & { reps_at_load?: Record<string, RecordValue> };
  record_history: RecordEvent[];
}

interface Period {
  start: string;
  workouts: number;
  duration_s: number;
  sets: number;
  volume_kg: number;
  sets_per_muscle: Record<string, number>;
  cardio_sessions: number;
  cardio_duration_s: number;
  cardio_distance_m: number;
}

/** The last answers, so that a page opened again shows at once what it showed before, while it asks anew. */
const answers = new Map<string, unknown>();

/** Reads one statistics document from the server; they are not kept on the device. */
export function useStats<T>(path: string | null): { data: T | null; failed: boolean } {
  const token = useStore().token;
  const [result, setResult] = useState<{ path: string; data: T | null; failed: boolean } | null>(null);
  useEffect(() => {
    if (!token || !path) return;
    let current = true;
    request<T>(token, "GET", path)
      .then((r) => {
        answers.set(`${token} ${path}`, r.body);
        if (current) setResult({ path, data: r.body, failed: false });
      })
      .catch(() => current && setResult({ path, data: null, failed: true }));
    return () => {
      current = false;
    };
  }, [token, path]);
  if (result && result.path === path) return result;
  return { data: (answers.get(`${token} ${path}`) as T | undefined) ?? null, failed: false };
}

const W = 340;
const H = 150;
const LEFT = 38;
const BOTTOM = 20;

/** One series over time, as a line or as bars. Touch or hover a point to read its value. `marks` are points to notice. */
export function Chart(props: { kind: "line" | "bars"; points: { label: string; value: number }[]; unit: string; title: string; marks?: number[] }) {
  const locale = useLocale();
  const [picked, setPicked] = useState<number | null>(null);
  const { points } = props;
  if (points.length === 0) return null;
  const s = scale(points.map((p) => p.value), W - LEFT, H - BOTTOM, props.kind === "bars");
  const slot = (W - LEFT) / points.length;
  const bar = Math.min(24, Math.max(2, slot - 2));
  const shown = picked ?? points.length - 1;
  const chosen = points[shown]!;
  const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${LEFT + s.x(i)},${s.y(p.value)}`).join(" ");
  const pick = (event: React.PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * W - LEFT;
    setPicked(Math.max(0, Math.min(points.length - 1, Math.floor(x / slot))));
  };
  return (
    <figure className="chart">
      <figcaption>
        <span>{props.title}</span>
        <span>
          <b>
            {kg(chosen.value, locale)} {props.unit}
          </b>{" "}
          <small className="muted">{chosen.label}</small>
        </span>
      </figcaption>
      <svg viewBox={`0 -8 ${W} ${H + 8}`} role="img" aria-label={props.title} onPointerDown={pick} onPointerMove={pick} onPointerLeave={() => setPicked(null)}>
        {s.ticks.map((v) => (
          <g key={v}>
            <line className="grid" x1={LEFT} x2={W} y1={s.y(v)} y2={s.y(v)} />
            <text className="axis" x={LEFT - 6} y={s.y(v) + 4} textAnchor="end">
              {kg(v, locale)}
            </text>
          </g>
        ))}
        {props.kind === "bars" &&
          points.map((p, i) => {
            const top = s.y(p.value);
            const height = H - BOTTOM - top;
            const r = Math.min(4, bar / 2, height);
            const x = LEFT + s.x(i) - bar / 2;
            return (
              <path
                key={i}
                className={i === shown ? "mark picked" : "mark"}
                d={`M${x},${H - BOTTOM} V${top + r} Q${x},${top} ${x + r},${top} H${x + bar - r} Q${x + bar},${top} ${x + bar},${top + r} V${H - BOTTOM} Z`}
              />
            );
          })}
        {props.kind === "line" && (
          <>
            {props.marks?.map((i) => <line key={i} className="set-end" x1={LEFT + s.x(i)} x2={LEFT + s.x(i)} y1={0} y2={H - BOTTOM} />)}
            <path className="series" d={path} />
            {points.length <= 40 && points.map((p, i) => <circle key={i} className="dot" cx={LEFT + s.x(i)} cy={s.y(p.value)} r={i === shown ? 5 : 3} />)}
            {points.length > 40 && <circle className="dot" cx={LEFT + s.x(shown)} cy={s.y(chosen.value)} r={5} />}
          </>
        )}
        <text className="axis" x={LEFT} y={H - 4}>
          {points[0]!.label}
        </text>
        {points.length > 1 && (
          <text className="axis" x={W} y={H - 4} textAnchor="end">
            {points[points.length - 1]!.label}
          </text>
        )}
      </svg>
    </figure>
  );
}

export function recordText(t: ReturnType<typeof useT>, locale: string, r: RecordEvent): string {
  const value = r.kind === "reps_at_load" ? String(r.value) : kg(r.value, locale);
  return t(`record.${r.kind}` as MessageKey, { value, load: kg(r.load_kg ?? 0, locale), reps: r.reps ?? "", previous: kg(r.previous ?? 0, locale) });
}

export function ExerciseProgress(props: { id: string }) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const exercise = state.exercises.get(props.id);
  const answer = useStats<ExerciseStats>(`/api/v1/stats/exercises/${props.id}`);
  // Without the server the sessions still come from the workouts on the device; only the records are missing.
  const data = answer.data ?? (answer.failed ? { sessions: exerciseSessions(state.workouts.values(), props.id), records: {}, record_history: [] } : null);
  const { failed } = answer;
  const short = (iso: string) => new Date(iso).toLocaleDateString(dates(locale), { day: "numeric", month: "short", year: "2-digit" });
  const kinds = ["max_load", "e1rm", "set_volume", "session_volume"] as const;
  return (
    <Page title={exercise ? exerciseName(exercise, locale) : t("progress.title")} back="/progress">
      {failed && <p className="muted">{t("progress.offline")}</p>}
      <div className="cols">
        <div>
          <Media exerciseId={props.id} mediaRef={exercise?.media_ref} art={exercise ? artFor(exercise) : null} />
          {data && data.sessions.length === 0 && <p className="muted">{t("progress.none")}</p>}
          {data && !isCardioExercise(exercise) && Object.keys(data.records).length > 0 && data.sessions.length > 0 && (
            <section>
              <h2>{t("progress.records")}</h2>
              <table className="timeline">
                <tbody>
                  {kinds.map((k) => {
                    const r = data.records[k];
                    return r ? (
                      <tr key={k}>
                        <td>{t(`progress.${k}`)}</td>
                        <td className="right">
                          <b>{kg(Math.round(r.value * 10) / 10, locale)} kg</b>
                          {r.reps ? ` × ${r.reps}` : ""}
                        </td>
                        <td className="right muted">{short(r.at)}</td>
                      </tr>
                    ) : null;
                  })}
                  {Object.entries(data.records.reps_at_load ?? {})
                    .sort((a, b) => Number(b[0]) - Number(a[0]))
                    .slice(0, 8)
                    .map(([load, r]) => (
                      <tr key={load}>
                        <td>{kg(Number(load), locale)} kg</td>
                        <td className="right">× {r.value}</td>
                        <td className="right muted">{short(r.at)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </section>
          )}
        </div>
        {data && data.sessions.length > 0 && (
          <div>
            <section>
              {isCardioExercise(exercise) && (
                <>
                  <Chart kind="bars" title={t("cardio.distance")} unit="km" points={data.sessions.filter((x) => x.distance_m).map((x) => ({ label: short(x.started_at), value: Math.round(x.distance_m! / 10) / 100 }))} />
                  <Chart kind="bars" title={t("history.duration")} unit="min" points={data.sessions.filter((x) => x.duration_s).map((x) => ({ label: short(x.started_at), value: Math.round(x.duration_s! / 60) }))} />
                </>
              )}
              <Chart
                kind="line"
                title={t("progress.e1rm")}
                unit="kg"
                points={data.sessions.filter((x) => x.e1rm_kg !== null).map((x) => ({ label: short(x.started_at), value: x.e1rm_kg! }))}
              />
              <Chart kind="bars" title={t("progress.volume")} unit="kg" points={data.sessions.filter((x) => !isCardioExercise(exercise) || x.volume_kg > 0).map((x) => ({ label: short(x.started_at), value: x.volume_kg }))} />
            </section>
            <section>
              <h2>{t("progress.sessions")}</h2>
              <table className="timeline">
                <tbody>
                  {[...data.sessions].reverse().map((x) => (
                    <tr key={x.workout_id}>
                      <td>
                        <a className="cell" href={`#/history/${x.workout_id}`}>
                          {day(x.started_at, locale)}
                        </a>
                      </td>
                      <td className="right">
                        {isCardioExercise(exercise) ? timedText(x, locale) : <>{x.sets} × {x.max_load_kg !== null ? `${kg(x.max_load_kg, locale)} kg` : x.reps}</>}
                      </td>
                      <td className="right muted">{x.e1rm_kg !== null ? kg(x.e1rm_kg, locale) : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        )}
      </div>
    </Page>
  );
}

/** The exercises done most in the last twelve weeks, each with the heaviest load of its last session; cardio after the weights. */
function ExerciseList() {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const since = Date.now() - 84 * 86_400_000;
  const found = new Map<string, { ref: ExerciseRef; times: number; load: number | null }>();
  for (const w of finished(state.workouts.values())) {
    if (Date.parse(w.started_at) < since) break;
    for (const e of w.exercises) {
      const seen = found.get(e.exercise.id);
      if (seen) seen.times++;
      else found.set(e.exercise.id, { ref: e.exercise, times: 1, load: Math.max(0, ...e.sets.filter((s) => s.completed).map((s) => s.load_kg ?? 0)) || null });
    }
  }
  if (found.size === 0) return null;
  const all = [...found.values()].sort((a, b) => b.times - a.times);
  const cardio = all.filter((x) => isCardioExercise(state.exercises.get(x.ref.id)));
  const groups = [
    { title: t("progress.exercises"), items: all.filter((x) => !cardio.includes(x)) },
    { title: t("cardio.title"), items: cardio },
  ];
  return groups.filter((g) => g.items.length > 0).map((g) => (
    <section key={g.title}>
      <h2>{g.title}</h2>
      <div className="rows many">
        {g.items
          .slice(0, 20)
          .map((x) => (
            <button key={x.ref.id} className="row" onClick={() => navigate(`/exercise/${x.ref.id}`)}>
              <ExerciseTile exercise={x.ref} />
              <span className="grow">
                <b>{loggedName(x.ref, state.exercises, locale)}</b>
                {x.load !== null && <small>{kg(x.load, locale)} kg</small>}
              </span>
              <Icon name="next" size={20} />
            </button>
          ))}
      </div>
    </section>
  ));
}

const PARTS = ["effort", "strength", "muscles"] as const;

/** The part shown on a phone, kept while its exercises and workouts are looked at. */
let part: (typeof PARTS)[number] = "effort";

export function Progress() {
  const t = useT();
  const locale = useLocale();
  const zone = encodeURIComponent(timeZone());
  const { data, failed } = useStats<{ periods: Period[] }>(`/api/v1/stats/periods?group=week&time_zone=${zone}`);
  const [chosenPart, setPart] = useState(part);
  const periods = data?.periods ?? [];
  const weeks = periods.slice(-12);
  const short = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(dates(locale), { day: "numeric", month: "short" });
  // On a wide screen the three parts are one below the other, on a phone one at a time.
  const shown = (p: (typeof PARTS)[number]) => (p === chosenPart ? "part" : "part other");
  return (
    <Page title={t("nav.progress")}>
      {failed && <p className="muted">{t("progress.offline")}</p>}
      {data && weeks.length === 0 && <p className="muted">{t("history.empty")}</p>}
      {weeks.length > 0 && (
        <>
          <div className="chips narrow-only">
            {PARTS.map((p) => (
              <button
                key={p}
                aria-pressed={p === chosenPart}
                onClick={() => {
                  part = p;
                  setPart(p);
                }}
              >
                {t(`progress.${p}`)}
              </button>
            ))}
          </div>
          <section className={shown("effort")}>
            <h2 className="wide-only">{t("progress.effort")}</h2>
            <Consistency />
            <YearCalendar />
            <div className="charts three">
              <Chart kind="bars" title={t("progress.setsPerWeek")} unit={t("home.sets")} points={weeks.map((w) => ({ label: short(w.start), value: w.sets }))} />
              <Chart kind="bars" title={t("progress.hoursPerWeek")} unit="h" points={weeks.map((w) => ({ label: short(w.start), value: Math.round(w.duration_s / 360) / 10 }))} />
              {weeks.some((w) => w.cardio_sessions > 0) && (
                <Chart kind="bars" title={t("progress.cardioPerWeek")} unit="min" points={weeks.map((w) => ({ label: short(w.start), value: Math.round(w.cardio_duration_s / 60) }))} />
              )}
            </div>
          </section>
          <section className={shown("strength")}>
            <h2 className="wide-only">{t("progress.strength")}</h2>
            <Strength />
          </section>
          <section className={shown("muscles")}>
            <h2 className="wide-only">{t("progress.muscles")}</h2>
            <MusclesOfWeek periods={periods} />
          </section>
        </>
      )}
      <div className="banners">
        <button className="banner" onClick={() => navigate("/progress/heart")}>
          {t("heart.title")}
          <Icon name="next" size={20} />
        </button>
        <button className="banner" onClick={() => navigate("/progress/health")}>
          {t("health.title")}
          <Icon name="next" size={20} />
        </button>
      </div>
      <ExerciseList />
    </Page>
  );
}

/** Sets per muscle of one week, on the figure and in a table. */
function MusclesOfWeek(props: { periods: Period[] }) {
  const t = useT();
  const locale = useLocale();
  const { periods } = props;
  const [chosen, setChosen] = useState<number | null>(null);
  const now = new Date();
  const ago = (p: Period) => weeksAgo(new Date(`${p.start}T12:00:00`), now);
  const week = chosen ?? ago(periods.at(-1)!);
  const shown = periods.find((p) => ago(p) === week);
  return (
    <div className="cols">
      <WeekMap
        week={week}
        first={ago(periods[0]!)}
        onWeek={setChosen}
        title={weekTitle(monday(now, week), t, locale)}
        note={
          <>
            {t("history.weights")}: {shown?.workouts === 1 ? t("history.countOne") : t("history.count", { n: shown?.workouts ?? 0 })}
            {shown && shown.workouts > 0 && ` · ${minutes(shown.duration_s)} · ${kg(shown.volume_kg, locale)} kg`}
            <br />
            {t("cardio.title")}: {shown?.cardio_sessions === 1 ? t("progress.cardioOne") : t("progress.cardioCount", { n: shown?.cardio_sessions ?? 0 })}
            {shown && shown.cardio_sessions > 0 && ` · ${minutes(shown.cardio_duration_s)}`}
            {shown && shown.cardio_distance_m > 0 && ` · ${kg(Math.round(shown.cardio_distance_m / 100) / 10, locale)} km`}
          </>
        }
        sets={shown?.sets_per_muscle ?? {}}
      />
      <div>
      <table className="timeline">
        <tbody>
          {Object.entries(shown?.sets_per_muscle ?? {})
            .sort((a, b) => b[1] - a[1])
            .map(([muscle, sets]) => (
              <tr key={muscle}>
                <td>{t(`muscle.${muscle}` as MessageKey)}</td>
                <td className="right">{kg(sets, locale)}</td>
              </tr>
            ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
