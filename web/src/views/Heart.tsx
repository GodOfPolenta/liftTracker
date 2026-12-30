// SPDX-License-Identifier: AGPL-3.0-or-later
import { capital, clock, dates, kg } from "../lib/format";
import { type CardioFitness, type CardioGroup, change, type HeartTrend, setMarks, type WorkoutHeart } from "../lib/heart";
import { loggedName } from "../lib/search";
import type { Workout } from "../lib/types";
import { setNumber } from "../lib/workout";
import { Lines, Page, useLocale, useNameLocale, useStore, useT, useUnits } from "../ui";
import { Chart, useStats } from "./Progress";

const bpm = (value: number | null) => (value === null ? "–" : String(Math.round(value)));

/** Heart rate of one workout: the whole curve, then exercises and sets. */
export function HeartCard(props: { heart: WorkoutHeart; workout: Workout }) {
  const t = useT();
  const { heart: h, workout: w } = props;
  const { exercises } = useStore();
  const naming = useNameLocale();
  // The server knows an exercise by the name it was logged with.
  const nameOf = (logged: string | null) => {
    const ref = w.exercises.find((e) => e.exercise.name === logged)?.exercise;
    return ref ? loggedName(ref, exercises, naming) : logged;
  };
  // The server gives the place of a set in its exercise, warm-ups included.
  const numberOf = (s: WorkoutHeart["sets"][number]) => {
    for (const e of w.exercises) {
      const set = e.exercise.name === s.exercise && e.sets.find((x) => x.position === s.set && x.ended_at === s.ended_at);
      if (set) return setNumber(e, set);
    }
    return s.set;
  };
  const points = h.series.t_s.map((s, i) => ({ label: clock(s), value: Math.round(h.series.bpm[i]!) }));
  return (
    <section className="stack">
      <h2>{t("heart.title")}</h2>
      <div className="facts">
        <div>
          <b>{bpm(h.avg_bpm)}</b>
          <span>{capital(t("heart.average"))}</span>
        </div>
        <div>
          <b>{bpm(h.max_bpm)}</b>
          <span>{capital(t("heart.max"))}</span>
        </div>
        {h.recovery_bpm !== null && (
          <div>
            <b>{bpm(h.recovery_bpm)}</b>
            <span>{capital(t("heart.recovery"))}</span>
          </div>
        )}
      </div>
      {h.enough === false && h.coverage != null && (
        <small className="muted">{t("heart.lost", { percent: Math.round(h.coverage * 100) })}</small>
      )}
      {h.source === "health" && <small className="muted">{t("heart.fromHealth")}</small>}
      <Chart whole span={10} kind="line" title={t("heart.chart")} unit="bpm" points={points} marks={setMarks(h, w.started_at)} />
      {h.sets.length > 0 && (
        <>
          <small className="muted">
            {t("heart.chartHelp")} {t("heart.recoveryHelp")}
          </small>
          <table className="timeline">
            <thead>
              <tr>
                <th>{t("heart.perExercise")}</th>
                <th>{t("heart.mean")}</th>
                <th>{t("heart.peak")}</th>
                <th>{t("heart.drop")}</th>
              </tr>
            </thead>
            <tbody>
              {h.per_exercise.map((e, i) => (
                <tr key={i}>
                  <td>{nameOf(e.exercise)}</td>
                  <td className="right">{bpm(e.avg_bpm)}</td>
                  <td className="right">{bpm(e.peak_bpm)}</td>
                  <td className="right">{bpm(e.recovery_bpm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <details>
            <summary>{t("heart.perSet")}</summary>
            <table className="timeline">
              <thead>
                <tr>
                  <th>{t("heart.set")}</th>
                  <th>{t("heart.peak")}</th>
                  <th>{t("heart.low")}</th>
                  <th>{t("heart.drop")}</th>
                </tr>
              </thead>
              <tbody>
                {h.sets.map((s, i) => (
                  <tr key={i}>
                    <td>
                      {nameOf(s.exercise)} {numberOf(s)}
                      {s.warmup && <small className="muted"> · {t("set.warmup")}</small>}
                    </td>
                    <td className="right">{bpm(s.peak_bpm)}</td>
                    <td className="right">{bpm(s.low_bpm)}</td>
                    <td className="right">{bpm(s.recovery_bpm)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}

function Trend(props: { title: string; unit: string; help?: string; /** Of sessions that cannot be compared with each other. */ mixed?: boolean; rows: { at: string; value: number | null }[] }) {
  const t = useT();
  const locale = useLocale();
  const rows = props.rows.filter((r): r is { at: string; value: number } => r.value !== null);
  if (rows.length === 0) return null;
  const label = (iso: string) =>
    new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(dates(locale), { day: "numeric", month: "short", year: "2-digit" });
  const moved = change(rows.map((r) => r.value));
  return (
    <div>
      <Chart kind="line" span={props.unit === "bpm" ? 10 : undefined} title={props.title} unit={props.unit} points={rows.map((r) => ({ label: label(r.at), value: Math.round(r.value * 10) / 10 }))} />
      {!props.mixed && moved !== null && <p>{t("heart.change", { change: `${moved > 0 ? "+" : ""}${kg(moved, locale)}` })}</p>}
      {props.help && <p className="muted">{props.help}</p>}
    </div>
  );
}

/** All the cardio in one result: how many beats the same effort costs, now and before. */
function Fitness(props: { fitness: CardioFitness }) {
  const t = useT();
  const locale = useLocale();
  const u = useUnits();
  const { fitness: f } = props;
  const day = (iso: string) => new Date(iso).toLocaleDateString(dates(locale), { day: "numeric", month: "short", year: "2-digit" });
  const effort = (g: CardioGroup) => {
    if (g.speed_mps !== null && (g.activity === "walk" || g.activity === "run")) return `${u.fast(g.speed_mps)}, ${kg(g.incline_percent ?? 0, locale)}%`;
    if (g.power_w !== null) return `${Math.round(g.power_w)} W`;
    if (g.activity === "rower" && g.speed_mps !== null) return u.fast(g.speed_mps);
    const pace = t("fitness.cadence", { n: Math.round(g.cadence_per_min ?? 0) });
    return g.resistance === null ? pace : `${pace}, ${t("fitness.level", { n: kg(g.resistance, locale) })}`;
  };
  const title = (g: CardioGroup) => `${t(`fitness.${g.activity}`)}${g.after_weights ? ` ${t("fitness.afterWeights")}` : ""}: ${effort(g)}`;
  const several = f.groups.filter((g) => g.sessions.length > 1);
  const single = f.groups.filter((g) => g.sessions.length === 1);
  const beats = f.change_bpm === null ? 0 : Math.round(f.change_bpm);
  const said = f.changed === null ? t("fitness.early", { n: f.compared, needed: f.needed }) : !f.changed ? t("fitness.same") : t(beats < 0 ? "fitness.better" : "fitness.worse");
  return (
    <div className="stack spaced">
      {f.change_bpm !== null ? (
        <>
          <div className="facts">
            <div>
              <b>{beats > 0 ? `+${beats}` : beats < 0 ? `−${-beats}` : "0"}</b>
              <span>{t("fitness.beats")}</span>
            </div>
          </div>
          <p>{said}</p>
        </>
      ) : (
        single.length === 0 && <p>{t("fitness.none")}</p>
      )}
      {several.map((g, i) => (
        <Chart key={i} kind="line" span={10} title={title(g)} unit="bpm" points={g.sessions.map((s) => ({ label: day(s.started_at), value: Math.round(s.same_effort_bpm) }))} />
      ))}
      {several.length > 0 && <p className="muted">{t("fitness.charts")}</p>}
      {single.length > 0 && (
        <div>
          <p>{t("fitness.waiting")}</p>
          <table className="timeline">
            <tbody>
              {single.map((g, i) => (
                <tr key={i}>
                  <td>{title(g)}</td>
                  <td className="right">{bpm(g.sessions[0]!.avg_bpm)} bpm</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {f.left_out.length > 0 && (
        <details>
          <summary>{t("fitness.leftOut")}</summary>
          <table className="timeline">
            <tbody>
              {f.left_out.map((s, i) => (
                <tr key={i}>
                  <td>
                    {s.name} <small className="muted">{day(s.started_at)}</small>
                    <br />
                    {t(`fitness.out.${s.reason}`)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
      <details>
        <summary>{t("fitness.how")}</summary>
        <Lines text={t("fitness.howHelp")} />
      </details>
    </div>
  );
}

/** Heart rate over time: cardio fitness first, then the weights workouts, then what the phone knows. */
export function HeartPage() {
  const t = useT();
  const { data, failed } = useStats<HeartTrend>("/api/v1/stats/heart");
  const empty = data && !data.workouts.length && !data.cardio.length && !data.resting.length && !data.vo2_max.length;
  return (
    <Page title={t("heart.title")} back="/progress">
      {failed && <p className="muted">{t("progress.offline")}</p>}
      {empty && <p className="muted">{t("heart.empty")}</p>}
      <div className="cols">
        {data && data.cardio.length > 0 && (
          <section>
            <h2>{t("heart.cardio")}</h2>
            {data.cardio_fitness && <Fitness fitness={data.cardio_fitness} />}
            <Trend mixed title={t("heart.cardioAverage")} unit="bpm" rows={data.cardio.map((s) => ({ at: s.started_at, value: s.avg_bpm }))} />
          </section>
        )}
        {data && data.workouts.length > 0 && (
          <section>
            <h2>{t("heart.workouts")}</h2>
            <Trend title={t("heart.workoutAverage")} unit="bpm" rows={data.workouts.map((w) => ({ at: w.started_at, value: w.avg_bpm }))} />
          </section>
        )}
        {data && (data.resting.length > 0 || data.vo2_max.length > 0) && (
          <section>
            <h2>{t("heart.body")}</h2>
            <Trend title={t("heart.resting")} unit="bpm" rows={data.resting.map((d) => ({ at: d.date, value: d.bpm }))} />
            <Trend title={t("heart.vo2")} unit="ml/kg/min" rows={data.vo2_max.map((d) => ({ at: d.date, value: d.ml_per_kg_min }))} />
          </section>
        )}
      </div>
    </Page>
  );
}
