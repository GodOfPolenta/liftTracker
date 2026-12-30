// SPDX-License-Identifier: AGPL-3.0-or-later
import { dates, day, kg, minutes } from "../lib/format";
import { type Activity, activityKey, activityName, type HealthSummary, type Point, points, silent, type Trend } from "../lib/health";
import type { MessageKey } from "../lib/messages";
import { Page, useLocale, useT, useUnits } from "../ui";
import { Chart, useStats } from "./Progress";

const DAYS = 28;
const ACTIVITIES = 10;

export function Health() {
  const t = useT();
  const locale = useLocale();
  const u = useUnits();
  const { data, failed } = useStats<HealthSummary>(`/api/v1/health/summary?days=${DAYS}`);
  const short = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(dates(locale), { day: "numeric", month: "short" });
  // The steps of the day in progress are not a full day: their label says so.
  const today = data?.days.find((d) => d.partial)?.date;
  const drawn = (list: Point[], growing = false) => list.map((p) => ({ label: growing && p.date === today ? t("health.today") : short(p.date), value: p.value }));
  const usual = (trend: Trend) => (trend.state === "unknown" ? null : <p className="muted">{t(`health.state.${trend.state}`)}</p>);

  const named = (a: Activity) => {
    const key = activityKey(a.type);
    return a.title?.trim() || (key ? t(key) : activityName(a.type));
  };

  const details = (a: Activity) => {
    const beats = a.heart_rate;
    return [
      a.max_speed_mps ? t("health.topSpeed", { speed: u.fast(a.max_speed_mps) }) : null,
      beats && beats.avg_bpm !== null && beats.max_bpm !== null ? t("health.beats", { avg: beats.avg_bpm, max: beats.max_bpm }) : null,
    ].filter((line) => line !== null);
  };

  const steps = points(data?.days ?? [], (d) => d.steps);
  const sleep = points(data?.days ?? [], (d) => (d.sleep ? Math.round(d.sleep.asleep_min / 6) / 10 : null));
  const mass = points(data?.days ?? [], (d) => d.body_mass_kg);
  const fat = points(data?.days ?? [], (d) => d.body_fat_percent).at(-1);
  const facts: [string, string | null][] = data
    ? [
        [t("health.stepsAverage"), data.trends.steps.last_7 !== null ? kg(Math.round(data.trends.steps.last_7), locale) : null],
        [t("health.sleepAverage"), data.trends.asleep_min.last_7 !== null ? minutes(data.trends.asleep_min.last_7 * 60) : null],
        [t("health.restingAverage"), data.trends.resting_hr_bpm.last_7 !== null ? `${Math.round(data.trends.resting_hr_bpm.last_7)}` : null],
        [t("health.hrvAverage"), data.trends.hrv_ms.last_7 !== null ? `${Math.round(data.trends.hrv_ms.last_7)} ms` : null],
        [t("health.fatOn", { date: fat ? short(fat.date) : "" }), fat ? `${kg(fat.value, locale)}%` : null],
        // With two readings or more the chart says it.
        [t("health.massOn", { date: data.body_mass ? short(data.body_mass.latest_date) : "" }), data.body_mass && mass.length < 2 ? u.weight(data.body_mass.latest_kg) : null],
      ]
    : [];
  const known = facts.filter(([, value]) => value !== null);
  const quiet = data ? silent(data) : [];
  const change = data?.body_mass?.change_kg_per_week ?? null;
  const empty = steps.length + sleep.length + mass.length + known.length + (data?.activities.length ?? 0) === 0;

  return (
    <Page title={t("health.title")} back="/progress">
      {failed && <p className="muted">{t("progress.offline")}</p>}
      {data && empty && <p className="muted">{t("health.empty")}</p>}
      {data && !empty && (
        <>
          {known.length > 0 && (
            <div className="facts">
              {known.map(([label, value]) => (
                <div key={label}>
                  <b>{value}</b>
                  <span>{label}</span>
                </div>
              ))}
            </div>
          )}
          <div className="cols">
            {steps.length > 1 && (
              <section>
                <Chart kind="bars" title={t("health.steps")} unit="" points={drawn(steps, true)} />
                {usual(data.trends.steps)}
              </section>
            )}
            {sleep.length > 1 && (
              <section>
                <Chart kind="bars" title={t("health.sleep")} unit="h" points={drawn(sleep)} />
                {usual(data.trends.asleep_min)}
              </section>
            )}
            {mass.length > 1 && (
              <section>
                <Chart kind="line" title={t("health.mass")} unit={u.mass} points={drawn(mass.map((p) => ({ ...p, value: u.shownWeight(p.value) })))} />
                {change !== null && <p className="muted">{t("health.massChange", { change: `${change > 0 ? "+" : ""}${u.weight(change)}` })}</p>}
              </section>
            )}
            {data.activities.length > 0 && (
              <section>
                <h2>{t("health.activities")}</h2>
                <table className="timeline">
                  <tbody>
                    {data.activities.slice(0, ACTIVITIES).map((a) => (
                      <tr key={a.started_at}>
                        <td>
                          {named(a)}
                          <br />
                          <small className="muted">{day(a.started_at, locale)}</small>
                        </td>
                        <td className="right">
                          {minutes(a.duration_min * 60)}
                          {a.distance_m !== null && ` · ${u.far(a.distance_m)}`}
                          {details(a).map((line) => (
                            <small className="muted" key={line}>
                              <br />
                              {line}
                            </small>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </div>
        </>
      )}
      {data && !empty && quiet.length > 0 && (
        <p className="muted">{t("health.silent", { types: quiet.map((k) => t(`health.type.${k}` as MessageKey)).join(", ") })}</p>
      )}
    </Page>
  );
}
