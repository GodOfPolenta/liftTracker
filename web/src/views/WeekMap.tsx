// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from "react";
import { dayKey } from "../lib/calendar";
import { dateRange } from "../lib/format";
import type { Period } from "../lib/period";
import { monday, sameDay, weeksAgo } from "../lib/plan";
import { Icon, useLocale, useT } from "../ui";
import { BodyMap } from "./BodyMap";

/** Sets in a week that give a muscle its full colour. */
export const FULL = 12;

export function weekTitle(start: Date, t: ReturnType<typeof useT>, locale: string): string {
  if (sameDay(start, monday(new Date()))) return t("history.thisWeek");
  if (sameDay(start, monday(new Date(), 1))) return t("history.lastWeek");
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return dateRange(start, end, locale, { day: "numeric", month: "long", year: start.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

/** The dates of a longer period, up to today. */
export function periodTitle(period: Period, t: ReturnType<typeof useT>, locale: string): string {
  const now = new Date();
  const last = monday(now, period.end);
  if (period.span === 1) return weekTitle(last, t, locale);
  const sunday = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 6);
  const start = monday(now, period.end + period.span - 1);
  const year = start.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return dateRange(start, sunday < now ? sunday : now, locale, { day: "numeric", month: "short", year });
}

/** The muscle map of a period, with arrows to the one before and after. `first` is the first week with training, counted back
 *  from this one. With `jump` a tap on the title chooses a date, for pages without the calendar. Without `sets`
 *  there is no figure: cardio works no muscle in particular. */
export function WeekMap(props: { period: Period; first: number; onEnd: (end: number) => void; note: ReactNode; sets: Record<string, number> | null; low?: boolean; jump?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const { first, onEnd } = props;
  const { span, end } = props.period;
  const now = new Date();
  return (
    <div className={props.low ? "stagewide weekmap low" : "stagewide weekmap"}>
      <div className="week-nav">
        <button className="ghost" aria-label={t(span === 1 ? "week.before" : "period.before")} disabled={end + span > first} onClick={() => onEnd(end + span)}>
          <Icon name="back" />
        </button>
        <div aria-live="polite" className={props.jump ? "jump" : undefined}>
          <b>
            {periodTitle(props.period, t, locale)}
            {props.jump && <Icon name="history" size={18} />}
          </b>
          <small className="muted">{props.note}</small>
          {props.jump && (
            <input
              type="date"
              aria-label={t("week.jump")}
              min={dayKey(monday(now, first))}
              max={dayKey(now)}
              value={dayKey(monday(now, end))}
              // The whole title opens the calendar, not only the small icon of the browser.
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker();
                } catch {
                  // The browser opens it by itself, or the date is typed.
                }
              }}
              onChange={(e) => {
                const day = new Date(`${e.target.value}T12:00:00`);
                // Typed by hand a date passes through ones that are not meant yet.
                if (!Number.isNaN(day.getTime()) && e.target.validity.valid) onEnd(weeksAgo(day, now));
              }}
            />
          )}
        </div>
        <button className="ghost" aria-label={t(span === 1 ? "week.after" : "period.after")} disabled={end <= 0} onClick={() => onEnd(Math.max(0, end - span))}>
          <Icon name="next" />
        </button>
      </div>
      {props.sets && <BodyMap sets={props.sets} full={FULL} />}
    </div>
  );
}
