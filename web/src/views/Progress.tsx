// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { repsUnit } from "../lib/routine";
import { LOCAL_BUILD } from "../lib/local";
import { other } from "../lib/other";
import { request } from "../lib/api";
import { dayKey } from "../lib/calendar";
import { isCardioExercise } from "../lib/cardio";
import { scale } from "../lib/chart";
import { dates, day, kg, minutes } from "../lib/format";
import type { MessageKey } from "../lib/messages";
import { agoOf, earlier, type Period, setsPerWeek, SPANS, totals, type WeekTotals } from "../lib/period";
import { finished, monday } from "../lib/plan";
import { exerciseName, loggedName } from "../lib/search";
import { isHeld, timedText } from "../lib/tracking";
import { type ExerciseSession, exerciseSessions, type RecordEvent } from "../lib/stats";
import type { ExerciseRef, LoadMode, Workout, WorkoutSet } from "../lib/types";
import type { Units } from "../lib/units";
import { ExerciseTile, hasHowTo, HowToButton, Icon, Instructions, Media, navigate, Page, setsText, useLocale, useNameLocale, useStore, useT, useUnits, useWide } from "../ui";
import { type Activity, activityPath, timeZone, YearCalendar } from "./Calendar";
import { AssistantButton } from "./Chat";
import { HeldLoad } from "./HeldLoad";
import { Consistency, Strength } from "./Strength";
import { StrengthLevel } from "./StrengthLevel";
import { FULL, WeekMap } from "./WeekMap";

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

interface Week extends WeekTotals {
  sets: number;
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
      .catch(() => current && setResult({ path, data: (answers.get(`${token} ${path}`) as T | undefined) ?? null, failed: true }));
    return () => {
      current = false;
    };
  }, [token, path]);
  if (result && result.path === path) return result;
  return { data: (answers.get(`${token} ${path}`) as T | undefined) ?? null, failed: false };
}

const LEFT = 38;
const BOTTOM = 20;

/** One series over time, as a line or as bars. Touch or hover a point to read its value. `marks` are points to notice;
 *  `goal` is a level to compare with; `open` says that the last point is still growing, as the week in progress is.
 *  `span` is the least the axis covers. `whole` is one session from start to end: its last value is not its result,
 *  so a value is shown only for the point touched. */
export function Chart(props: { kind: "line" | "bars"; points: { label: string; value: number }[]; unit: string; title: string; marks?: number[]; open?: boolean; goal?: number; span?: number; whole?: boolean }) {
  const locale = useLocale();
  const figure = useRef<HTMLElement>(null);
  // Drawn at its own size, so that text and lines are the same in a narrow and in a wide column.
  const [W, setWidth] = useState(340);
  const H = Math.round(Math.min(220, Math.max(150, W * 0.4)));
  useLayoutEffect(() => {
    const element = figure.current;
    if (!element) return;
    const measure = () => element.clientWidth > 0 && setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [props.points.length === 0]);
  const [picked, setPicked] = useState<number | null>(null);
  const { points } = props;
  if (points.length === 0) return null;
  const slot = (W - LEFT) / points.length;
  // The goal takes part in the height of the chart, not in the places along it.
  const s = {
    ...scale([...points.map((p) => p.value), ...(props.goal ? [props.goal] : [])], W - LEFT, H - BOTTOM, props.kind === "bars", props.span),
    x: (index: number) => slot * (index + 0.5),
  };
  const bar = Math.min(28, Math.max(2, slot * 0.76));
  const shown = picked ?? points.length - 1;
  const chosen = points[shown]!;
  const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${LEFT + s.x(i)},${s.y(p.value)}`).join(" ");
  const pick = (event: React.PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * W - LEFT;
    setPicked(Math.max(0, Math.min(points.length - 1, Math.floor(x / slot))));
  };
  return (
    <figure className="chart" ref={figure}>
      <figcaption>
        <span>{props.title}</span>
        {props.whole && picked === null ? (
          <small className="muted">{props.unit}</small>
        ) : (
          <span>
            <b>
              {kg(chosen.value, locale)}
              {props.unit === "%" ? "%" : ` ${props.unit}`}
            </b>{" "}
            <small className="muted">{chosen.label}</small>
          </span>
        )}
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
            if (height <= 0) return null;
            const r = Math.min(4, bar / 2, height);
            const x = LEFT + s.x(i) - bar / 2;
            return (
              <path
                key={i}
                className={`mark ${i === shown ? "picked" : ""} ${props.open && i === points.length - 1 ? "open" : ""}`}
                d={`M${x},${H - BOTTOM} V${top + r} Q${x},${top} ${x + r},${top} H${x + bar - r} Q${x + bar},${top} ${x + bar},${top + r} V${H - BOTTOM} Z`}
              />
            );
          })}
        {props.goal !== undefined && <line className="goal" x1={LEFT} x2={W} y1={s.y(props.goal)} y2={s.y(props.goal)} />}
        {props.kind === "line" && (
          <>
            {props.marks?.map((i) => <line key={i} className="set-end" x1={LEFT + s.x(i)} x2={LEFT + s.x(i)} y1={0} y2={H - BOTTOM} />)}
            <path className="series" d={path} />
            {points.length <= 40 && points.map((p, i) => <circle key={i} className="dot" cx={LEFT + s.x(i)} cy={s.y(p.value)} r={i === shown ? 5 : 3} />)}
            {points.length > 40 && !(props.whole && picked === null) && <circle className="dot" cx={LEFT + s.x(shown)} cy={s.y(chosen.value)} r={5} />}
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

export function recordText(t: ReturnType<typeof useT>, u: Units, r: RecordEvent): string {
  const written = (value: number) => (r.kind === "reps_at_load" ? String(value) : r.kind.endsWith("_volume") ? u.total(value) : r.kind === "e1rm" ? u.weight(value) : u.load(value));
  return t(`record.${r.kind}` as MessageKey, { value: written(r.value), load: u.load(r.load_kg ?? 0), reps: r.reps ?? "", previous: written(r.previous ?? 0) });
}

/** How the loads of an exercise were logged, when every set says the same. */
function loadMode(workouts: Iterable<Workout>, id: string): LoadMode | null {
  const modes = new Set<LoadMode>();
  for (const w of workouts) {
    if (w.deleted_at) continue;
    for (const e of w.exercises) if (e.exercise.id === id) for (const s of e.sets) if (s.completed && s.load_kg !== null) modes.add(s.load_mode ?? "total");
  }
  return modes.size === 1 ? [...modes][0]! : null;
}

export function ExerciseProgress(props: { id: string }) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const u = useUnits();
  const naming = useNameLocale();
  const exercise = state.exercises.get(props.id);
  const answer = useStats<ExerciseStats>(`/api/v1/stats/exercises/${props.id}`);
  // Without the server the sessions still come from the workouts on the device; only the records are missing.
  const data = answer.data ?? (answer.failed ? { sessions: exerciseSessions(state.workouts.values(), props.id), records: {}, record_history: [] } : null);
  const { failed } = answer;
  const short = (iso: string) => new Date(iso).toLocaleDateString(dates(locale), { day: "numeric", month: "short", year: "2-digit" });
  const mode = loadMode(state.workouts.values(), props.id);
  const wide = useWide();
  const kinds = ["max_load", "e1rm", "set_volume", "session_volume"] as const;
  return (
    <Page title={exercise ? exerciseName(exercise, naming) : t("progress.title")} back="/progress">
      {failed && <p className="muted">{t("progress.offline")}</p>}
      <div className="cols trend-first">
        <div>
          {/* On a phone the charts come first: how it is done opens from its picture, as in the workout. */}
          {exercise && !wide && data?.sessions.length !== 0 && hasHowTo(exercise, exercise) ? (
            <HowToButton exercise={exercise} name={exerciseName(exercise, naming)} exerciseId={props.id} known={exercise} label={t("media.howTo")} />
          ) : (
            <>
              <Media exerciseId={props.id} mediaRef={exercise?.media_ref} exercise={exercise} />
              {exercise && <Instructions exercise={exercise} known={exercise} />}
            </>
          )}
          {mode && mode !== "total" && <p className="muted">{t("progress.loadsAre", { mode: t(`mode.${mode}`) })}</p>}
          {data && data.sessions.length === 0 && <p className="muted">{t("progress.none")}</p>}
          <StrengthLevel id={props.id} />
          {data && !isCardioExercise(exercise) && data.sessions.length > 0 && (kinds.some((k) => data.records[k]) || Object.keys(data.records.reps_at_load ?? {}).length > 0) && (
            <section className="records">
              <h2>{t("progress.records")}</h2>
              <table className="timeline">
                <tbody>
                  {kinds.map((k) => {
                    const r = data.records[k];
                    return r ? (
                      <tr key={k}>
                        <td>{t(`progress.${k}`)}</td>
                        <td className="right">
                          <b>{(k === "e1rm" ? u.weight : u.load)(Math.round(r.value * 10) / 10)}</b>
                          {/* An estimate or a volume was not lifted for those reps. */}
                          {k === "max_load" && r.reps ? ` × ${repsUnit(r.reps, t)}` : ""}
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
                        <td>{u.load(Number(load))}</td>
                        <td className="right">× {repsUnit(r.value, t)}</td>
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
                  <Chart kind="bars" title={t("cardio.distance")} unit={u.distance} points={data.sessions.filter((x) => x.distance_m).map((x) => ({ label: short(x.started_at), value: u.shownDistance(x.distance_m!) }))} />
                  <Chart kind="bars" title={t("history.duration")} unit="min" points={data.sessions.filter((x) => x.duration_s).map((x) => ({ label: short(x.started_at), value: Math.round(x.duration_s! / 60) }))} />
                </>
              )}
              {isHeld(exercise) && !isCardioExercise(exercise) && (
                <Chart kind="bars" title={t("history.duration")} unit="s" points={data.sessions.filter((x) => x.duration_s).map((x) => ({ label: short(x.started_at), value: Math.round(x.duration_s!) }))} />
              )}
              <HeldLoad id={props.id}>
                <>
                <Chart
                  kind="line"
                  title={t("progress.e1rm")}
                  unit={u.mass}
                  points={data.sessions.filter((x) => x.e1rm_kg !== null).map((x) => ({ label: short(x.started_at), value: u.shownWeight(x.e1rm_kg!) }))}
                />
                {data.sessions.some((x) => x.e1rm_kg !== null) && <p className="muted">{t("progress.e1rmHelp")}</p>}
                </>
              </HeldLoad>
              <Chart kind="bars" title={t("progress.volume")} unit={u.mass} points={data.sessions.filter((x, _, all) => (isCardioExercise(exercise) ? x.volume_kg > 0 : all.some((y) => y.volume_kg > 0))).map((x) => ({ label: short(x.started_at), value: u.shownTotal(x.volume_kg) }))} />
            </section>
            <section className="sessions">
              <h2>{t("progress.sessions")}</h2>
              <table className="timeline">
                {data.sessions.some((x) => x.e1rm_kg !== null) && (
                  <thead>
                    <tr>
                      <th />
                      <th />
                      <th>{t("progress.e1rm")}</th>
                    </tr>
                  </thead>
                )}
                <tbody>
                  {[...data.sessions].reverse().map((x) => (
                    <tr key={x.workout_id}>
                      <td>
                        <a className="cell" href={`#/history/${x.workout_id}`}>
                          {day(x.started_at, locale)}
                        </a>
                      </td>
                      <td className="right">
                        {isCardioExercise(exercise) ? timedText(x, u) : `${setsText(t, x.sets)}${x.max_load_kg !== null ? ` · ${u.load(x.max_load_kg)}` : x.reps ? ` · ${repsUnit(x.reps, t)}` : ""}`}
                      </td>
                      <td className="right muted">{x.e1rm_kg !== null ? u.number(u.shownWeight(x.e1rm_kg)) : ""}</td>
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

const heaviest = (sets: WorkoutSet[]): WorkoutSet | null =>
  sets.filter((s) => s.completed && s.load_kg).sort((a, b) => b.load_kg! - a.load_kg!)[0] ?? null;

/** The exercises done most in the last twelve weeks, each with the heaviest load of its last session: the weights, or cardio. */
function ExerciseList(props: { cardio?: boolean }) {
  const state = useStore();
  const t = useT();
  const u = useUnits();
  const naming = useNameLocale();
  const since = Date.now() - 84 * 86_400_000;
  const found = new Map<string, { ref: ExerciseRef; times: number; best: WorkoutSet | null }>();
  for (const w of finished(state.workouts.values())) {
    if (Date.parse(w.started_at) < since) break;
    for (const e of w.exercises) {
      const seen = found.get(e.exercise.id);
      if (seen) seen.times++;
      else found.set(e.exercise.id, { ref: e.exercise, times: 1, best: heaviest(e.sets) });
    }
  }
  const all = [...found.values()].sort((a, b) => b.times - a.times);
  const items = all.filter((x) => isCardioExercise(state.exercises.get(x.ref.id)) === Boolean(props.cardio));
  if (items.length === 0) return null;
  return (
    <>
      <h3>{t(props.cardio ? "cardio.title" : "progress.exercises")}</h3>
      <div className="rows many">
        {items
          .slice(0, 20)
          .map((x) => (
            <button key={x.ref.id} className="row" onClick={() => navigate(`/exercise/${x.ref.id}`)}>
              <ExerciseTile exercise={x.ref} />
              <span className="grow">
                <b>{loggedName(x.ref, state.exercises, naming)}</b>
                {x.best?.load_kg ? <small>{`${u.load(x.best.load_kg)}${x.best.load_mode && x.best.load_mode !== "total" ? ` ${t(`mode.${x.best.load_mode}`)}` : ""}`}</small> : null}
              </span>
              <Icon name="next" size={20} />
            </button>
          ))}
      </div>
    </>
  );
}

/** Minutes of cardio per week beside what is recommended: the app's own, and what the phone knows of the rest. */
function CardioWeeks(props: { label: (start: string, running: boolean) => string }) {
  const t = useT();
  const { data } = useStats<Activity>(activityPath);
  const weeks = data?.weeks.slice(-12) ?? [];
  if (!data || !weeks.some((w) => w.minutes > 0)) return null;
  return (
    <div>
      <Chart kind="bars" open title={t("progress.cardioPerWeek")} unit="min" goal={data.goal_min} points={weeks.map((w) => ({ label: props.label(w.start, w.partial), value: w.minutes }))} />
      <small className="muted">{t("progress.cardioGoal", { minutes: data.goal_min })}</small>
    </div>
  );
}

const PARTS = ["effort", "muscles", "strength"] as const;

/** The part shown on a phone, kept while its exercises and workouts are looked at. */
let part: (typeof PARTS)[number] = "effort";

/** The weeks whose muscles are shown, kept in the same way. Until some are chosen, the last one with training. */
let looked: Period | null = null;

export function Progress() {
  const t = useT();
  const locale = useLocale();
  const zone = encodeURIComponent(timeZone());
  const { data, failed } = useStats<{ periods: Week[] }>(`/api/v1/stats/periods?group=week&time_zone=${zone}`);
  const running = data?.periods.at(-1)?.start === dayKey(monday(new Date()));
  const [chosenPart, setPart] = useState(part);
  const [chosenPeriod, setPeriod] = useState(looked);
  const periods = data?.periods ?? [];
  const weeks = periods.slice(-12);
  const now = new Date();
  const first = periods[0] ? agoOf(periods[0], now) : 0;
  const period = chosenPeriod ?? { span: 1, end: periods.length ? agoOf(periods.at(-1)!, now) : 0 };
  const look = (next: Period) => {
    looked = next;
    setPeriod(next);
  };
  const short = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(dates(locale), { day: "numeric", month: "short" });
  const label = (w: Week, i: number) => (running && i === weeks.length - 1 ? t("progress.soFar") : short(w.start));
  // On a wide screen the three parts are one below the other, on a phone one at a time.
  const shown = (...parts: (typeof PARTS)[number][]) => (parts.includes(chosenPart) ? "part" : "part other");
  // Resting heart rate, weight and sleep are not for friends, and come from a server.
  const body = !LOCAL_BUILD && other()?.level !== "friend" && (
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
  );
  return (
    <Page title={t("nav.progress")} actions={<AssistantButton />}>
      {failed && <p className="muted">{t(data ? "progress.stale" : "progress.offline")}</p>}
      {data && weeks.length === 0 && <p className="muted">{t(other() ? "history.emptyOther" : "history.empty")}</p>}
      {weeks.length === 0 && (
        <>
          {body}
          <ExerciseList />
          <ExerciseList cardio />
        </>
      )}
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
          <section className={`${shown("effort")} joined`}>
            <h2 className="wide-only">{t("progress.effort")}</h2>
            <Consistency />
            {body}
          </section>
          {/* The calendar chooses the week of the muscles, so on a phone it stands above them as well. */}
          <section className={shown("effort", "muscles")}>
            <YearCalendar first={first} period={period} onWeek={(end) => look({ span: 1, end })} />
          </section>
          <section className={shown("muscles")}>
            <h2 className="wide-only">{t("progress.muscles")}</h2>
            <Muscles weeks={periods} period={period} first={first} onPeriod={look} />
          </section>
          <section className={shown("effort")}>
            <h2 className="wide-only">{t("progress.byWeek")}</h2>
            <div className="charts">
              <Chart kind="bars" open={running} title={t("progress.setsPerWeek")} unit={t("home.sets")} points={weeks.map((w, i) => ({ label: label(w, i), value: w.sets }))} />
              <CardioWeeks label={(start, soFar) => (soFar ? t("progress.soFar") : short(start))} />
            </div>
            <ExerciseList cardio />
          </section>
          <section className={shown("strength")}>
            <h2 className="wide-only">{t("progress.strength")}</h2>
            <Strength />
            <ExerciseList />
          </section>
        </>
      )}
    </Page>
  );
}

/** Sets per muscle of a week, or per week of a longer period, on the figure and in a table beside what came before. */
function Muscles(props: { weeks: Week[]; period: Period; first: number; onPeriod: (period: Period) => void }) {
  const t = useT();
  const locale = useLocale();
  const u = useUnits();
  const { weeks, period, first, onPeriod } = props;
  const now = new Date();
  const one = period.span === 1;
  const done = totals(weeks, period, now);
  const sets = setsPerWeek(weeks, period, first, now);
  const compared = earlier(period, first);
  const past = weeks.filter((w) => compared && agoOf(w, now) >= compared.end && agoOf(w, now) < compared.end + compared.weeks);
  const before = (muscle: string) => past.reduce((sum, w) => sum + (w.sets_per_muscle[muscle] ?? 0), 0) / (compared?.weeks ?? 1);
  // Every muscle of the last months, so that one left out is seen as well.
  const muscles = [...new Set([...weeks.slice(-12), ...past].flatMap((w) => Object.keys(w.sets_per_muscle)).concat(Object.keys(sets)))].sort((a, b) => (sets[b] ?? 0) - (sets[a] ?? 0) || before(b) - before(a));
  const half = (value: number) => kg(Math.round(value * 2) / 2, locale);
  // A period longer than the whole history would show the same as the one before it.
  const spans = SPANS.filter((_, i) => i === 0 || first >= SPANS[i - 1]!);
  return (
    <>
      <div className="chips even">
        {spans.map((span) => (
          <button key={span} aria-pressed={span === period.span} onClick={() => onPeriod({ span, end: period.end })}>
            {t(`period.${span}`)}
          </button>
        ))}
      </div>
      <div className="cols">
        <WeekMap
          period={period}
          first={first}
          onEnd={(end) => onPeriod({ span: period.span, end })}
          note={
            <>
              {t("history.weights")}: {done.workouts === 1 ? t("history.countOne") : t("history.count", { n: done.workouts })}
              {done.workouts > 0 && ` · ${minutes(done.duration_s)} · ${u.total(done.volume_kg)}`}
              <br />
              {t("cardio.title")}: {done.cardio_sessions === 1 ? t("progress.cardioOne") : t("progress.cardioCount", { n: done.cardio_sessions })}
              {done.cardio_sessions > 0 && ` · ${minutes(done.cardio_duration_s)}`}
              {done.cardio_distance_m > 0 && ` · ${u.far(done.cardio_distance_m)}`}
            </>
          }
          sets={sets}
        />
        <div>
          <table className="timeline muscles">
            <thead>
              <tr>
                <th>{t("progress.muscle")}</th>
                <th />
                <th>{t(one ? "progress.sets" : "progress.setsPerWeek")}</th>
                {compared && <th>{!one ? t("period.before") : compared.weeks === 1 ? t("progress.weekBefore") : t("progress.usual", { n: compared.weeks })}</th>}
              </tr>
            </thead>
            <tbody>
              {muscles.map((muscle) => (
                <tr key={muscle}>
                  <td>{t(`muscle.${muscle}` as MessageKey)}</td>
                  <td className="share">{sets[muscle] ? <i style={{ width: `${Math.min(100, (100 * sets[muscle]) / FULL)}%` }} /> : null}</td>
                  <td className="right">
                    <b>{half(sets[muscle] ?? 0)}</b>
                  </td>
                  {compared && <td className="right muted">{half(before(muscle))}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
