// SPDX-License-Identifier: AGPL-3.0-or-later
import { day, kg } from "../lib/format";
import { type Activity, activityKey, activityName, type HealthSummary, hours, type Point, points, silent, type Trend } from "../lib/health";
import type { MessageKey } from "../lib/messages";
import { Page, useLocale, useT } from "../ui";
import { Chart, useStats } from "./Progress";

const DAYS = 28;
const ACTIVITIES = 10;

export function Health() {
  const t = useT();
  const locale = useLocale();
  const { data, failed } = useStats<HealthSummary>(`/api/v1/health/summary?days=${DAYS}`);
  const short = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(locale, { day: "numeric", month: "short" });
  // The day in progress is not a full day: its label says so.
  const today = data?.days.find((d) => d.partial)?.date;
  const drawn = (list: Point[]) => list.map((p) => ({ label: p.date === today ? t("health.today") : short(p.date), value: p.value }));
  const usual = (trend: Trend) => (trend.state === "unknown" ? null : <p className="muted">{t(`health.state.${trend.state}`)}</p>);

  const named = (a: Activity) => {
    const key = activityKey(a.type);
    return a.title?.trim() || (key ? t(key) : activityName(a.type));
  };

  const steps = points(data?.days ?? [], (d) => d.steps);
  const sleep = points(data?.days ?? [], (d) => (d.sleep ? Math.round(d.sleep.asleep_min / 6) / 10 : null));
  const resting = points(data?.days ?? [], (d) => d.resting_hr_bpm);
  const mass = points(data?.days ?? [], (d) => d.body_mass_kg);
  const facts: [string, string | null][] = data
    ? [
        [t("health.stepsAverage"), data.trends.steps.last_7 !== null ? kg(Math.round(data.trends.steps.last_7), locale) : null],
        [t("health.sleepAverage"), data.trends.asleep_min.last_7 !== null ? hours(data.trends.asleep_min.last_7) : null],
        [t("health.restingAverage"), data.trends.resting_hr_bpm.last_7 !== null ? `${Math.round(data.trends.resting_hr_bpm.last_7)}` : null],
// With two readings or more the chart says it.
        [t("health.massOn", { date: data.body_mass ? short(data.body_mass.latest_date) : "" }), data.body_mass && mass.length < 2 ? `${kg(data.body_mass.latest_kg, locale)} kg` : null],
      ]
    : [];
  const known = facts.filter(([, value]) => value !== null);
  const quiet = data ? silent(data) : [];
  const change = data?.body_mass?.change_kg_per_week ?? null;
  const empty = steps.length + sleep.length + resting.length + mass.length + known.length + (data?.activities.length ?? 0) === 0;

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
          {steps.length > 1 && (
            <section>
              <Chart kind="bars" title={t("health.steps")} unit="" points={drawn(steps)} />
              {usual(data.trends.steps)}
            </section>
          )}
          {sleep.length > 1 && (
            <section>
              <Chart kind="bars" title={t("health.sleep")} unit="h" points={drawn(sleep)} />
              {usual(data.trends.asleep_min)}
            </section>
          )}
          {resting.length > 1 && (
            <section className="plain">
              <Chart kind="line" title={t("health.resting")} unit="bpm" points={drawn(resting)} />
              {usual(data.trends.resting_hr_bpm)}
            </section>
          )}
          {mass.length > 1 && (
            <section className="plain">
              <Chart kind="line" title={t("health.mass")} unit="kg" points={drawn(mass)} />
              {change !== null && <p className="muted">{t("health.massChange", { kg: `${change > 0 ? "+" : ""}${kg(change, locale)}` })}</p>}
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
                        {a.duration_min} min
                        {a.distance_m !== null && ` · ${kg(Math.round(a.distance_m / 10) / 100, locale)} km`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
      {data && !empty && quiet.length > 0 && (
        <p className="muted">{t("health.silent", { types: quiet.map((k) => t(`health.type.${k}` as MessageKey)).join(", ") })}</p>
      )}
    </Page>
  );
}
