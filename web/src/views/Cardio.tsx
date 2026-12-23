// SPDX-License-Identifier: AGPL-3.0-or-later
import { clock, day, kg, time } from "../lib/format";
import { navigate, Page, useLocale, useT } from "../ui";
import { Chart, useStats } from "./Progress";

interface CardioSummary {
  duration_s?: number | null;
  distance_m?: number | null;
  avg_speed_mps?: number | null;
  avg_incline_percent?: number | null;
  elevation_gain_m?: number | null;
  avg_hr_bpm?: number | null;
  max_hr_bpm?: number | null;
  energy_kcal?: number | null;
}

interface CardioSession {
  hr_target?: { low_bpm: number; high_bpm: number; max_incline_percent: number } | null;
  id: string;
  name: string;
  started_at: string;
  time_zone?: string;
  machine?: string | null;
  summary?: CardioSummary;
  samples?: { t_s: number[]; speed_mps?: (number | null)[]; incline_percent?: (number | null)[]; hr_bpm?: (number | null)[] };
}

const km = (m: number | null | undefined) => (m == null ? null : Math.round(m / 10) / 100);
const kmh = (mps: number | null | undefined) => (mps == null ? null : Math.round(mps * 36) / 10);

/** At most `limit` points, each the average of its neighbours, so a long session still reads as a line. */
function series(times: number[], values: (number | null)[] | undefined, limit: number, convert: (v: number) => number) {
  if (!values) return [];
  const step = Math.max(1, Math.ceil(times.length / limit));
  const points: { label: string; value: number }[] = [];
  for (let i = 0; i < times.length; i += step) {
    const window = values.slice(i, i + step).filter((v): v is number => v !== null);
    if (window.length === 0) continue;
    const mean = window.reduce((sum, v) => sum + v, 0) / window.length;
    points.push({ label: clock(Math.round(times[i]!)), value: Math.round(convert(mean) * 10) / 10 });
  }
  return points;
}

export function CardioList() {
  const t = useT();
  const locale = useLocale();
  const { data, failed } = useStats<{ sessions: CardioSession[] }>("/api/v1/cardio");
  return (
    <Page title={t("cardio.title")} back="/history">
      {failed && <p className="muted">{t("progress.offline")}</p>}
      {data && data.sessions.length === 0 && <p className="muted">{t("cardio.empty")}</p>}
      {data?.sessions.map((s) => (
        <button key={s.id} className="card row" onClick={() => navigate(`/cardio/${s.id}`)}>
          <b>{s.name}</b>
          <small className="muted">
            {day(s.started_at, locale, s.time_zone)}
            {s.summary?.duration_s != null ? ` · ${clock(s.summary.duration_s)}` : ""}
            {s.summary?.distance_m != null ? ` · ${kg(km(s.summary.distance_m)!, locale)} km` : ""}
          </small>
        </button>
      ))}
    </Page>
  );
}

export function CardioDetail(props: { id: string }) {
  const t = useT();
  const locale = useLocale();
  const { data: s, failed } = useStats<CardioSession>(`/api/v1/cardio/${props.id}`);
  const sum = s?.summary ?? {};
  const times = s?.samples?.t_s ?? [];
  const facts: [string, string | null][] = [
    [t("history.duration"), sum.duration_s != null ? clock(sum.duration_s) : null],
    [t("cardio.distance"), sum.distance_m != null ? `${kg(km(sum.distance_m)!, locale)} km` : null],
    [t("cardio.speed"), sum.avg_speed_mps != null ? `${kg(kmh(sum.avg_speed_mps)!, locale)} km/h` : null],
    [t("cardio.incline"), sum.avg_incline_percent != null ? `${kg(Math.round(sum.avg_incline_percent * 10) / 10, locale)} %` : null],
    [t("cardio.climb"), sum.elevation_gain_m != null ? `${Math.round(sum.elevation_gain_m)} m` : null],
    [t("cardio.heartRate"), sum.avg_hr_bpm != null ? `${Math.round(sum.avg_hr_bpm)} bpm${sum.max_hr_bpm != null ? ` (max ${Math.round(sum.max_hr_bpm)})` : ""}` : null],
    [t("cardio.target"), s?.hr_target ? `${s.hr_target.low_bpm}–${s.hr_target.high_bpm} bpm` : null],
    [t("cardio.energy"), sum.energy_kcal != null ? `${Math.round(sum.energy_kcal)} kcal` : null],
  ];
  return (
    <Page title={s?.name ?? t("cardio.title")} back="/history/cardio">
      {failed && <p className="muted">{t("progress.offline")}</p>}
      {s && (
        <>
          <p className="muted">
            {day(s.started_at, locale, s.time_zone)} · {time(s.started_at, locale, s.time_zone)}
            {s.machine ? ` · ${s.machine}` : ""}
          </p>
          <section className="card">
            <table className="timeline">
              <tbody>
                {facts
                  .filter(([, value]) => value !== null)
                  .map(([label, value]) => (
                    <tr key={label}>
                      <td>{label}</td>
                      <td className="right">
                        <b>{value}</b>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </section>
          {times.length > 1 && (
            <section className="card">
              <Chart kind="line" title={t("cardio.speed")} unit="km/h" points={series(times, s.samples?.speed_mps, 120, (v) => v * 3.6)} />
              <Chart kind="line" title={t("cardio.incline")} unit="%" points={series(times, s.samples?.incline_percent, 120, (v) => v)} />
              <Chart kind="line" title={t("cardio.heartRate")} unit="bpm" points={series(times, s.samples?.hr_bpm, 120, (v) => v)} />
            </section>
          )}
        </>
      )}
    </Page>
  );
}
