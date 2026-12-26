// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRef, useState } from "react";
import { dates, kg, minutes } from "../lib/format";
import type { MessageKey } from "../lib/messages";
import { loggedName } from "../lib/search";
import { ExerciseTile, navigate, useLocale, useNameLocale, useStore, useT, useUnits } from "../ui";
import { BodyMap } from "./BodyMap";
import { timeZone } from "./Calendar";
import { Chart, useStats } from "./Progress";

interface Totals {
  training_days: number;
  duration_s: number;
  volume_kg: number;
  records: number;
}

interface Best {
  value: number;
  load_kg: number | null;
  reps: number;
}

interface ProgressStats {
  today: string;
  consistency: {
    first_day: string | null;
    recent: Totals;
    previous: Totals | null;
    streak_weeks: number;
    longest_streak_weeks: number;
    streak_min_days: number;
  };
  strength: {
    break_days: number | null;
    change_percent: number | null;
    exercises: { exercise_id: string; exercise: string | null; measure: "e1rm" | "max_load" | "reps"; before: Best; now: Best; change_percent: number | null }[];
    muscles: Record<string, number>;
    trend: { date: string; change_percent: number }[];
  };
}

/** Weeks back to compare with, 0 for the start; and the change that gives a muscle its full colour. */
const SPANS = { 4: 10, 12: 20, 26: 30, 52: 40, 0: 40 } as const;
type Span = keyof typeof SPANS;
const ORDER: Span[] = [4, 12, 26, 52, 0];

const path = (weeks: Span) => `/api/v1/stats/progress?weeks=${weeks}&time_zone=${encodeURIComponent(timeZone())}`;

/** The last four weeks next to the four before them. */
export function Consistency() {
  const t = useT();
  const locale = useLocale();
  const u = useUnits();
  const { data } = useStats<ProgressStats>(path(12));
  if (!data) return null;
  const { recent, previous, ...c } = data.consistency;
  const facts: { label: MessageKey; value: (x: Totals) => string }[] = [
    { label: "effort.days", value: (x) => String(x.training_days) },
    { label: "effort.time", value: (x) => minutes(x.duration_s) },
    { label: "effort.volume", value: (x) => (u.system === "metric" && x.volume_kg >= 10_000 ? `${kg(Math.round(x.volume_kg / 100) / 10, locale)} t` : u.total(x.volume_kg)) },
    { label: "effort.records", value: (x) => String(x.records) },
  ];
  return (
    <>
      <h3>{t("effort.recent")}</h3>
      <div className="facts">
        {facts.map((f) => (
          <div key={f.label}>
            <b>{f.value(recent)}</b>
            <span>{t(f.label)}</span>
            {previous && <small>{t("effort.before", { value: f.value(previous) })}</small>}
          </div>
        ))}
        <div>
          <b>{c.streak_weeks}</b>
          <span>{t("effort.streak")}</span>
          <small>{t("effort.longest", { value: c.longest_streak_weeks })}</small>
        </div>
      </div>
      <small className="muted">{previous && `${t("effort.beforeHelp")} `}
        {t("effort.help", { days: c.streak_min_days })}</small>
    </>
  );
}

let left: Span | null = null;

/** How much stronger than some time ago: on the whole, muscle by muscle, exercise by exercise. */
export function Strength() {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const u = useUnits();
  const naming = useNameLocale();
  const [chosen, setChosen] = useState(left);
  const base = useStats<ProgressStats>(path(12)).data;
  const first = base?.consistency.first_day;
  const age = base && first ? Math.round((Date.parse(base.today) - Date.parse(first)) / 86_400_000) : 0;
  // Only the times whose four weeks are all in the history; three months ago unless the history is shorter.
  const spans = ORDER.filter((s) => (s === 0 ? age >= 55 : age >= 7 * s + 27));
  const span: Span = chosen !== null && spans.includes(chosen) ? chosen : spans.includes(12) ? 12 : 0;
  const other = useStats<ProgressStats>(base && span !== 12 ? path(span) : null);
  const answer = (span === 12 ? base : other.data)?.strength;
  // While another time is being read the numbers before stay, dimmed.
  const last = useRef(answer);
  if (answer) last.current = answer;
  if (!base) return null;
  const missing = span !== 12 && other.failed && !answer;
  const data = missing ? undefined : last.current;
  const start = first ? new Date(`${first}T12:00:00`) : new Date();
  start.setDate(start.getDate() + 55);

  const percent = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${kg(Math.abs(Math.round(value)), locale)}%`;
  const moreReps = (n: number) => t("strength.reps", { n: `${n > 0 ? "+" : "−"}${Math.abs(n)}` });
  const set = (b: Best) => (b.load_kg ? `${u.load(b.load_kg)} × ${b.reps}` : t("strength.reps", { n: b.reps }));
  const short = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(dates(locale), { day: "numeric", month: "short", year: "2-digit" });
  const loaded = data?.exercises.filter((e) => e.measure !== "reps" && e.change_percent !== null).length ?? 0;
  // One exercise that tripled its load must not flatten the bars of the others.
  const most = Math.min(50, Math.max(10, ...(data?.exercises.map((e) => Math.abs(e.change_percent ?? 0)) ?? [])));
  // One decimal while the number is small.
  const change = data?.change_percent ?? 0;
  const whole = Math.abs(change) < 10 ? change : Math.round(change);
  return (
    <>
      {spans.length > 0 && (
        <div className="set-line">
          <span className="muted">{t("strength.than")}</span>
          <div className="chips">
            {spans.map((s) => (
              <button
                key={s}
                aria-pressed={s === span}
                onClick={() => {
                  left = s;
                  setChosen(s);
                }}
              >
                {t(`strength.weeks${s}`)}
              </button>
            ))}
          </div>
        </div>
      )}
      {spans.length === 0 && <p className="muted">{t("strength.wait", { day: start.toLocaleDateString(dates(locale), { day: "numeric", month: "long" }) })}</p>}
      {spans.length > 0 && data?.exercises.length === 0 && <p className="muted">{t("strength.none")}</p>}
      {missing && <p className="muted">{t("strength.offline")}</p>}
      {spans.length > 0 && data && data.exercises.length > 0 && data.break_days !== null && <p>{t("strength.break", { days: data.break_days })}</p>}
      {spans.length > 0 && data && data.exercises.length > 0 && (
        <div className={answer ? "stack" : "stack waiting"}>
            {data.change_percent !== null && (
              <div className="cols">
                <div>
                <div>
                  <div className="result">
                    <b>{whole === 0 ? "0%" : `${kg(Math.abs(whole), locale)}%`}</b>
                    <span>{t(whole > 0 ? "strength.stronger" : whole < 0 ? "strength.weaker" : "strength.same")}</span>
                  </div>
                  <small className="muted">{loaded === 1 ? t("strength.averageOne") : t("strength.average", { n: loaded })}</small>
                </div>
                <Chart kind="line" title={t("strength.trend")} unit="%" points={data.trend.map((p) => ({ label: short(p.date), value: p.change_percent }))} />
                </div>
                <div>
                <h3>{t("strength.figure")}</h3>
                <div className="stagewide strength">
                  <BodyMap sets={data.muscles} full={SPANS[span]} unit="%" />
                </div>
                </div>
              </div>
            )}
            <h3>{t("strength.exercises")}</h3>
            <div className="rows pairs">
              {data.exercises.map((e) => {
                const ref = { id: e.exercise_id, name: e.exercise ?? "", source: "builtin" as const };
                const known = state.exercises.get(e.exercise_id);
                return (
                  <button key={e.exercise_id} className="row" onClick={() => navigate(`/exercise/${e.exercise_id}`)}>
                    <ExerciseTile exercise={known ?? ref} />
                    <span className="grow">
                      <b>{loggedName(ref, state.exercises, naming)}</b>
                      <small>
                        {set(e.before)} → {set(e.now)}
                      </small>
                    </span>
                    <span className={`gain ${(e.change_percent ?? 0) < 0 ? "down" : ""} ${e.measure === "reps" ? "reps" : ""}`}>
                      <b>{e.change_percent === null ? moreReps(e.now.reps - e.before.reps) : percent(e.change_percent)}</b>
                      {e.change_percent !== null && Math.round(e.change_percent) !== 0 && <i style={{ width: `${Math.min(100, (100 * Math.abs(e.change_percent)) / most)}%` }} />}
                    </span>
                  </button>
                );
              })}
            </div>
            <small className="muted">{t("strength.help")}</small>
        </div>
      )}
    </>
  );
}
