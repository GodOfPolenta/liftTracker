// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from "react";
import { repsUnit } from "../lib/routine";
import { dates } from "../lib/format";
import { useLocale, useT, useUnits } from "../ui";
import { timeZone } from "./Calendar";
import { Chart, useStats } from "./Progress";

interface Held {
  date: string;
  load_kg: number | null;
  reps: number;
}

interface Line {
  best: Held;
  before: Held | null;
  latest: Held;
  sessions: number;
  days_since_best: number;
  unchanged: boolean;
  history: Held[];
}

interface Lift {
  exercise_id: string;
  load_mode: "total" | "per_hand" | "per_side" | null;
  lines: (Line & { reps_from: number })[];
  bodyweight: Line | null;
}

/** The load held for three sets, for each range of reps: today's best beside the one of twelve weeks ago
 *  (docs/stats.md, "Held load"). `children` stands in its place while there is no line to draw. */
export function HeldLoad(props: { id: string; children: ReactNode }) {
  const t = useT();
  const locale = useLocale();
  const u = useUnits();
  const { data } = useStats<{ sets: number; exercises: Lift[] }>(`/api/v1/stats/lifts?time_zone=${encodeURIComponent(timeZone())}`);
  const lift = data?.exercises.find((e) => e.exercise_id === props.id.toLowerCase());
  const rows = [
    ...(lift?.lines ?? []).map((line) => ({ line, reps: line.reps_from as number | null })),
    ...(lift?.bodyweight ? [{ line: lift.bodyweight, reps: null }] : []),
  ];
  // One picture only: the range trained last.
  const drawn = rows.filter((r) => r.line.history.length > 1).sort((a, b) => b.line.latest.date.localeCompare(a.line.latest.date))[0];
  if (!data || !drawn) return props.children;
  const mode = lift?.load_mode && lift.load_mode !== "total" ? `, ${t(`mode.${lift.load_mode}`)}` : "";
  const range = (reps: number | null) => (reps === null ? t("held.body") : t("held.range", { n: reps }));
  const value = (h: Held) => (h.load_kg === null ? repsUnit(h.reps, t) : u.load(h.load_kg));
  const short = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(dates(locale), { day: "numeric", month: "short", year: "2-digit" });
  return (
    <>
      <h2>{t(lift?.lines.length ? "held.title" : "held.titleBody", { sets: data.sets })}
        {mode}</h2>
      <table className="timeline held">
        <thead>
          <tr>
            <th />
            <th>{t("held.before")}</th>
            <th>{t("held.best")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ line, reps }) => (
            <tr key={reps ?? 0}>
              <td>
                {range(reps)}
                {line.unchanged && <small className="muted">{t("held.unchanged", { weeks: Math.floor(line.days_since_best / 7) })}</small>}
              </td>
              <td className="right muted">{line.before ? value(line.before) : ""}</td>
              <td className="right">
                <b>{value(line.best)}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Chart
        kind="line"
        title={range(drawn.reps)}
        span={drawn.reps === null ? 4 : undefined}
        unit={drawn.reps === null ? t("held.reps") : u.mass}
        points={drawn.line.history.map((h) => ({ label: short(h.date), value: h.load_kg === null ? h.reps : u.shownLoad(h.load_kg) }))}
      />
    </>
  );
}
