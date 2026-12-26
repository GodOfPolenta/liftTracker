// SPDX-License-Identifier: AGPL-3.0-or-later
import { clock, day, kg, minutes, time } from "../lib/format";
import type { Units } from "../lib/units";
import { ExerciseTile, Page, useLocale, useT, useUnits } from "../ui";
import { Chart, useStats } from "./Progress";
import { machinePicture } from "./WorkoutIcon";

interface CardioSummary {
  duration_s?: number | null;
  distance_m?: number | null;
  avg_speed_mps?: number | null;
  avg_incline_percent?: number | null;
  elevation_gain_m?: number | null;
  avg_hr_bpm?: number | null;
  max_hr_bpm?: number | null;
  energy_kcal?: number | null;
  avg_cadence_per_min?: number | null;
  avg_power_w?: number | null;
  max_power_w?: number | null;
}

export interface CardioSession {
  id: string;
  /** The machine (docs/cardio-machines.md). */
  kind?: string;
  name: string;
  started_at: string;
  ended_at?: string | null;
  time_zone?: string;
  machine?: string | null;
  /** Range the treadmill kept with the incline. */
  hr_target?: { low_bpm: number; high_bpm: number; max_incline_percent?: number } | null;
  summary?: CardioSummary;
  samples?: { t_s: number[]; speed_mps?: (number | null)[]; incline_percent?: (number | null)[]; hr_bpm?: (number | null)[]; cadence_per_min?: (number | null)[]; power_w?: (number | null)[]; resistance?: (number | null)[] };
}

/** Time per 500 m, as rowers read their speed. */
const pace = (mps: number | null | undefined) => (mps ? clock(Math.round(500 / mps)) : null);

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

let known: CardioSession[] = [];

/** The recorded cardio sessions, newest first. The last list read stays on screen while a new one loads. */
export function useCardio(): { sessions: CardioSession[]; failed: boolean } {
  const { data, failed } = useStats<{ sessions: CardioSession[] }>("/api/v1/cardio");
  if (data) known = data.sessions;
  return { sessions: known, failed };
}

/** "30 min · 2,8 km" of the cardio done inside a workout. */
export function partLine(part: { durationS: number; distanceM: number }, u: Units): string {
  return [part.durationS ? minutes(part.durationS) : "", part.distanceM ? u.far(part.distanceM) : ""].filter(Boolean).join(" · ");
}

export function CardioDetail(props: { id: string }) {
  const t = useT();
  const locale = useLocale();
  const u = useUnits();
  const { data: s, failed } = useStats<CardioSession>(`/api/v1/cardio/${props.id}`);
  const sum = s?.summary ?? {};
  const times = s?.samples?.t_s ?? [];
  const rower = s?.kind === "rower";
  const cadence = t(rower ? "cardio.strokes" : s?.kind === "bike" ? "cardio.pedalling" : "cardio.steps");
  const facts: [string, string | null][] = [
    [t("history.duration"), sum.duration_s != null ? minutes(sum.duration_s) : null],
    [t("cardio.distance"), sum.distance_m != null ? u.far(sum.distance_m) : null],
    rower ? [t("cardio.pace"), pace(sum.avg_speed_mps)] : [t("cardio.speed"), sum.avg_speed_mps != null ? u.fast(sum.avg_speed_mps) : null],
    [cadence, sum.avg_cadence_per_min != null ? `${Math.round(sum.avg_cadence_per_min)} /min` : null],
    [t("cardio.power"), sum.avg_power_w != null ? `${Math.round(sum.avg_power_w)} W` : null],
    [t("cardio.maxPower"), sum.max_power_w != null ? `${Math.round(sum.max_power_w)} W` : null],
    [t("cardio.incline"), sum.avg_incline_percent != null ? `${kg(Math.round(sum.avg_incline_percent * 10) / 10, locale)} %` : null],
    [t("cardio.climb"), sum.elevation_gain_m != null ? u.high(sum.elevation_gain_m) : null],
    [t("cardio.avgHeartRate"), sum.avg_hr_bpm != null ? `${Math.round(sum.avg_hr_bpm)} bpm` : null],
    [t("cardio.maxHeartRate"), sum.max_hr_bpm != null ? `${Math.round(sum.max_hr_bpm)} bpm` : null],
    [t("cardio.target"), s?.hr_target ? `${s.hr_target.low_bpm}–${s.hr_target.high_bpm}` : null],
    [t("cardio.energy"), sum.energy_kcal != null ? `${Math.round(sum.energy_kcal)} kcal` : null],
  ];
  return (
    <Page title={s?.name ?? t("cardio.title")} back="/history">
      {failed && <p className="muted">{t("progress.offline")}</p>}
      {s && (
        <>
          <div className="set-line">
            <ExerciseTile exercise={{ name: s.name, ...machinePicture(s.kind) }} />
            <p className="muted">
            {day(s.started_at, locale, s.time_zone)} · {time(s.started_at, locale, s.time_zone)}
            {s.machine ? ` · ${s.machine}` : ""}
            </p>
          </div>
          <div className="facts line">
            {facts
              .filter(([, value]) => value !== null)
              .map(([label, value]) => (
                <div key={label}>
                  <b>{value}</b>
                  <span>{label}</span>
                </div>
              ))}
          </div>
          {times.length > 1 && (
            <section className="line charts">
              <Chart whole kind="line" title={t("cardio.speed")} unit={u.speed} points={series(times, s.samples?.speed_mps, 120, u.shownSpeed)} />
              <Chart whole span={4} kind="line" title={t("cardio.incline")} unit="%" points={series(times, s.samples?.incline_percent, 120, (v) => v)} />
              {s.samples?.cadence_per_min && <Chart whole span={10} kind="line" title={cadence} unit="/min" points={series(times, s.samples.cadence_per_min, 120, (v) => v)} />}
              {s.samples?.power_w && <Chart whole span={20} kind="line" title={t("cardio.power")} unit="W" points={series(times, s.samples.power_w, 120, (v) => v)} />}
              {s.samples?.resistance && <Chart whole span={4} kind="line" title={t("cardio.resistance")} unit="" points={series(times, s.samples.resistance, 120, (v) => v)} />}
              <Chart whole span={10} kind="line" title={t("cardio.heartRate")} unit="bpm" points={series(times, s.samples?.hr_bpm, 120, (v) => v)} />
            </section>
          )}
        </>
      )}
    </Page>
  );
}
