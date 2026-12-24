// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from "react";
import { dates } from "../lib/format";
import { monday, sameDay } from "../lib/plan";
import { Icon, useT } from "../ui";
import { BodyMap } from "./BodyMap";

/** Sets in a week that give a muscle its full colour. */
export const FULL = 12;

export function weekTitle(start: Date, t: ReturnType<typeof useT>, locale: string): string {
  if (sameDay(start, monday(new Date()))) return t("history.thisWeek");
  if (sameDay(start, monday(new Date(), 1))) return t("history.lastWeek");
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return new Intl.DateTimeFormat(dates(locale), { day: "numeric", month: "long", year: start.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }).formatRange(start, end);
}

/** The muscle map of one week, with the controls to go back in time. `week` counts the weeks before this one. */
export function WeekMap(props: { week: number; first: number; onWeek: (week: number) => void; title: string; note: ReactNode; sets: Record<string, number>; low?: boolean }) {
  const t = useT();
  const { week, first, onWeek } = props;
  return (
    <div className={props.low ? "stagewide weekmap low" : "stagewide weekmap"}>
      <div className="week-nav">
        <button className="ghost" aria-label={t("week.before")} disabled={week >= first} onClick={() => onWeek(week + 1)}>
          <Icon name="back" />
        </button>
        <div aria-live="polite">
          <b>{props.title}</b>
          <small className="muted">{props.note}</small>
        </div>
        <button className="ghost" aria-label={t("week.after")} disabled={week <= 0} onClick={() => onWeek(week - 1)}>
          <Icon name="next" />
        </button>
      </div>
      <BodyMap sets={props.sets} full={FULL} />
      {first > 1 && (
        <input type="range" aria-label={t("week.choose")} aria-valuetext={props.title} min={0} max={first} value={first - week} onChange={(e) => onWeek(first - Number(e.target.value))} />
      )}
    </div>
  );
}
