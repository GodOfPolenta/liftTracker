// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useRef, useState } from "react";
import { calendar, dayKey } from "../lib/calendar";
import { cardioPart, separateSessions } from "../lib/cardio";
import { capital, dates, kg, minutes } from "../lib/format";
import { activityKey, activityName } from "../lib/health";
import { muscleSets } from "../lib/muscles";
import { finished } from "../lib/plan";
import { summarize } from "../lib/workout";
import { ExerciseTile, navigate, useLocale, useStore, useT } from "../ui";
import { cardioLine, partLine, useCardio } from "./Cardio";
import { useStats } from "./Progress";
import { TREADMILL, WorkoutIcon } from "./WorkoutIcon";

interface Day {
  start: string;
  duration_s: number;
  volume_kg: number;
  cardio_duration_s: number;
}

/** What the phone knows of the training done outside the app, and the minutes of cardio per week. */
export interface Activity {
  goal_min: number;
  weeks: { start: string; minutes: number; partial: boolean }[];
  days: { date: string; type: string; duration_min: number; distance_m: number | null }[];
}

const MEASURES = ["time", "volume"] as const;
type Measure = (typeof MEASURES)[number];

export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export const activityPath = `/api/v1/stats/activity?time_zone=${encodeURIComponent(timeZone())}`;

const valueOf = (d: Day, measure: Measure) => (measure === "time" ? d.duration_s + d.cardio_duration_s : d.volume_kg);

const CELL = 18;
const SIDE = 15;
const LEFT = 26;
const TOP = 16;

/** What was chosen, kept while a workout opened from it is looked at. */
let left: { measure: Measure; day: string | null; scroll: number | null } = { measure: "time", day: null, scroll: null };

/** The last year, one square a day, darker the more was done. Pointing at a day reads it, choosing it lists its workouts. */
export function YearCalendar(props: { title?: string }) {
  const t = useT();
  const locale = useLocale();
  const { data } = useStats<{ periods: Day[] }>(`/api/v1/stats/periods?group=day&time_zone=${encodeURIComponent(timeZone())}`);
  const activity = useStats<Activity>(activityPath).data;
  const others = useMemo(() => new Set(activity?.days.map((d) => d.date)), [activity]);
  const othersOn = (day: string) =>
    (activity?.days ?? [])
      .filter((a) => a.date === day)
      .map((a) => {
        const key = activityKey(a.type);
        return `${key ? t(key) : activityName(a.type)} ${minutes(a.duration_min * 60)}`;
      });
  const [measure, setMeasure] = useState(left.measure);
  const [chosen, setChosen] = useState(left.day);
  const [pointed, setPointed] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const today = dayKey(new Date());
  const grid = useMemo(
    () => calendar(new Map((data?.periods ?? []).map((d) => [d.start, valueOf(d, measure)])), new Date(`${today}T12:00:00`)),
    [data, measure, today],
  );
  const ready = data !== null;
  // On a phone the year is wider than the page: it starts from today, or from where it was left.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = left.scroll ?? scroller.current.scrollWidth;
  }, [ready]);
  if (!data) return null;

  const choose = (day: string | null) => {
    left = { ...left, day };
    setChosen(day);
  };
  const written = (value: number) => (measure === "time" ? minutes(value) : `${kg(Math.round(value), locale)} kg`);
  const cells = grid.weeks.flat();
  const at = (event: React.PointerEvent | React.MouseEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    const unit = (LEFT + grid.weeks.length * CELL) / box.width;
    const week = Math.floor(((event.clientX - box.left) * unit - LEFT) / CELL);
    const day = Math.floor(((event.clientY - box.top) * unit - TOP) / CELL);
    return grid.weeks[week]?.[day]?.key ?? null;
  };
  const read = pointed ?? chosen;
  const reading = read ? cells.find((c) => c.key === read) : undefined;
  const active = cells.filter((c) => c.value > 0);
  const onKey = (event: React.KeyboardEvent) => {
    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const from = chosen ? cells.findIndex((c) => c.key === chosen) : cells.length - 1;
    choose(cells[Math.max(0, Math.min(cells.length - 1, chosen ? from + step : from))]!.key);
  };
  const long = (date: Date) => capital(date.toLocaleDateString(dates(locale), { weekday: "long", day: "numeric", month: "long" }));
  const summary = `${active.length === 1 ? t("calendar.totalOne") : t("calendar.total", { days: active.length })} · ${written(active.reduce((sum, c) => sum + c.value, 0))}`;
  return (
    <section className="year">
      <div className="head">
        <h3>{props.title ?? t("calendar.title")}</h3>
        <div className="chips">
          {MEASURES.map((m) => (
            <button
              key={m}
              aria-pressed={m === measure}
              onClick={() => {
                left = { ...left, measure: m };
                setMeasure(m);
              }}
            >
              {t(`calendar.${m}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="scroll" ref={scroller} onScroll={(e) => (left.scroll = e.currentTarget.scrollLeft)}>
        <svg
          viewBox={`0 0 ${LEFT + grid.weeks.length * CELL} ${TOP + 7 * CELL}`}
          tabIndex={0}
          role="img"
          aria-label={`${t("calendar.title")}: ${summary}. ${t("calendar.help")}`}
          onPointerMove={(e) => e.pointerType === "mouse" && setPointed(at(e))}
          onPointerLeave={() => setPointed(null)}
          onClick={(e) => {
            const day = at(e);
            choose(day === chosen ? null : day);
          }}
          onKeyDown={onKey}
        >
          {grid.months.map((m) => (
            <text key={m.week} x={LEFT + m.week * CELL} y={10}>
              {capital(m.date.toLocaleDateString(dates(locale), { month: "short" }))}
            </text>
          ))}
          {[0, 2, 4].map((d) => (
            <text key={d} x={0} y={TOP + d * CELL + 11}>
              {capital(grid.weeks[0]![d]!.date.toLocaleDateString(dates(locale), { weekday: "short" }))}
            </text>
          ))}
          {grid.weeks.map((week, x) =>
            week.map((d, y) => <rect key={d.key} className={`heat-${d.level}`} x={LEFT + x * CELL} y={TOP + y * CELL} width={SIDE} height={SIDE} rx={3} />),
          )}
          {grid.weeks.map((week, x) =>
            week.map((d, y) => others.has(d.key) && <circle key={d.key} className="other-day" cx={LEFT + x * CELL + SIDE / 2} cy={TOP + y * CELL + SIDE / 2} r={3} />),
          )}
          {grid.weeks.map((week, x) =>
            week.map((d, y) => d.key === read && <rect key={d.key} className="chosen" x={LEFT + x * CELL} y={TOP + y * CELL} width={SIDE} height={SIDE} rx={3} />),
          )}
        </svg>
      </div>
      <div className="foot">
        <span aria-live="polite">
          {reading ? (
            <>
              <b>{long(reading.date)}</b> · {[...(reading.value > 0 ? [written(reading.value)] : []), ...othersOn(reading.key)].join(" · ") || t("calendar.rest")}
            </>
          ) : (
            summary
          )}
        </span>
        <span className="legend" aria-hidden="true">
          {cells.some((c) => others.has(c.key)) && (
            <>
              <i className="other-day" />
              <span>{t("calendar.others")}</span>
            </>
          )}
          {t("calendar.less")}
          {[0, 1, 2, 3, 4].map((level) => (
            <i key={level} className={`heat-${level}`} />
          ))}
          {t("calendar.more")}
        </span>
      </div>
      {chosen && <DayList day={chosen} />}
    </section>
  );
}

/** What was done on a day, each row opening its page. */
function DayList(props: { day: string }) {
  const state = useStore();
  const locale = useLocale();
  const cardio = useCardio();
  const all = finished(state.workouts.values());
  const on = (iso: string) => dayKey(new Date(iso)) === props.day;
  const workouts = all.filter((w) => on(w.started_at)).reverse();
  const sessions = separateSessions(cardio.sessions, all, state.exercises).filter((c) => on(c.started_at));
  if (workouts.length + sessions.length === 0) return null;
  return (
    <div className="rows many">
      {workouts.map((w) => {
        const part = cardioPart(w, state.exercises);
        const s = summarize(w);
        const line = part?.only
          ? partLine(part, locale)
          : [s.durationS !== null ? minutes(s.durationS) : "", s.volumeKg > 0 ? `${kg(s.volumeKg, locale)} kg` : ""].filter(Boolean).join(" · ");
        return (
          <button key={w.id} className="row" onClick={() => navigate(`/history/${w.id}`)}>
            {part?.only ? (
              <ExerciseTile exercise={part.exercises[0]!.exercise} tall />
            ) : (
              <WorkoutIcon sets={muscleSets([w], state.exercises)} exercises={w.exercises.map((e) => e.exercise)} />
            )}
            <span className="grow">
              <b>{w.name}</b>
              <small>{line}</small>
            </span>
          </button>
        );
      })}
      {sessions.map((c) => (
        <button key={c.id} className="row" onClick={() => navigate(`/cardio/${c.id}`)}>
          <WorkoutIcon sets={{}} exercises={[{ name: c.name, ...TREADMILL }]} />
          <span className="grow">
            <b>{c.name}</b>
            <small>{cardioLine(c, locale)}</small>
          </span>
        </button>
      ))}
    </div>
  );
}
