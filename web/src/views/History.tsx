// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { capital, clock, dates, day, kg, minutes, time } from "../lib/format";
import { type CardioPart, cardioPart, separateSessions, weightsOf } from "../lib/cardio";
import { muscleSets } from "../lib/muscles";
import { byWeek, weeksAgo } from "../lib/plan";
import { pushSummary } from "../lib/push";
import { mainRecords } from "../lib/records";
import { loggedName } from "../lib/search";
import { nowIso } from "../lib/ids";
import { ask } from "../lib/question";
import { activeWorkout, getState, reopenWorkout, save } from "../lib/store";
import { timedText } from "../lib/tracking";
import type { WorkoutHeart } from "../lib/heart";
import type { Workout, WorkoutSet } from "../lib/types";
import { e1rm, summarize, timeline } from "../lib/workout";
import { BodyMap } from "./BodyMap";
import { cardioLine, type CardioSession, partLine, useCardio } from "./Cardio";
import { HeartCard } from "./Heart";
import { WorkoutComments, WorkoutFeedbackCard } from "./Coach";
import { type RecordEvent, recordText, useStats } from "./Progress";
import { WeekMap, weekTitle } from "./WeekMap";
import { TREADMILL, WorkoutIcon } from "./WorkoutIcon";
import { ExerciseTile, Icon, navigate, Page, useLocale, useStore, useT } from "../ui";

interface WorkoutStats {
  records: RecordEvent[];
  previous_same_routine: { duration_s: number | null; sets: number; volume_kg: number } | null;
  heart?: WorkoutHeart | null;
}

const FILTERS = ["all", "weights", "cardio"] as const;

type Entry = { started_at: string } & ({ workout: Workout; part: CardioPart | null } | { cardio: CardioSession });

/** Where the list was when a workout was opened from it, to come back to the same place. */
let left: { filter: (typeof FILTERS)[number]; week: number | null } | null = null;

/**
 * Weights and cardio in one list, week by week. A workout with both is under both filters. The muscle
 * map above shows one week; going back in time moves the list too, which starts from that week.
 */
export function History() {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const cardio = useCardio();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>(left?.filter ?? "all");
  const [chosen, setChosen] = useState<number | null>(left?.week ?? null);
  useEffect(() => {
    left = null;
  }, []);
  const open = (path: string) => {
    left = { filter, week: chosen };
    navigate(path);
  };
  const workouts = [...state.workouts.values()].filter((w) => !w.deleted_at && w.id !== state.activeWorkoutId);
  const entries: Entry[] = [
    ...workouts
      .map((workout) => ({ started_at: workout.started_at, workout, part: cardioPart(workout, state.exercises) }))
      .filter(({ part }) => (filter === "cardio" ? part : filter === "weights" ? !part?.only : true)),
    ...(filter === "weights" ? [] : separateSessions(cardio.sessions, workouts, state.exercises).map((c) => ({ started_at: c.started_at, cardio: c }))),
  ];
  const now = new Date();
  const lifted = workouts.filter((w) => !cardioPart(w, state.exercises)?.only);
  const ago = lifted.map((w) => weeksAgo(new Date(w.started_at), now));
  const withMap = filter !== "cardio" && ago.length > 0;
  // The last week with a workout, until another one is chosen: on a Monday the map is not empty.
  const week = chosen ?? (ago.length ? Math.min(...ago) : 0);
  const ofWeek = lifted.filter((_, i) => ago[i] === week);
  const listed = withMap && chosen !== null ? entries.filter((e) => weeksAgo(new Date(e.started_at), now) >= week) : entries;
  const weekday = (iso: string) => capital(new Date(iso).toLocaleDateString(dates(locale), { weekday: "short", day: "numeric" }));
  return (
    <Page title={t("nav.history")}>
      <div className="chips">
        {FILTERS.map((f) => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {t(f === "cardio" ? "cardio.title" : `history.${f}`)}
          </button>
        ))}
      </div>
      {entries.length === 0 && <p className="muted">{filter === "cardio" ? t("cardio.empty") : t("history.empty")}</p>}
      {cardio.failed && filter !== "weights" && <p className="muted">{t("history.cardioOffline")}</p>}
      <div className={withMap ? "with-map" : undefined}>
      {withMap && (
        <WeekMap
          low
          jump
          period={{ span: 1, end: week }}
          first={Math.max(...ago)}
          onEnd={setChosen}
          note={`${t("history.weights")}: ${ofWeek.length === 1 ? t("history.countOne") : t("history.count", { n: ofWeek.length })}`}
          sets={muscleSets(ofWeek, state.exercises)}
        />
      )}
      <div className="stack">
      {byWeek(listed).map((week) => (
        <section key={week.monday.getTime()}>
          <h2>
            {weekTitle(week.monday, t, locale)}
            <small>{week.items.length === 1
              ? t(filter === "cardio" ? "progress.cardioOne" : "history.countOne")
              : t(filter === "cardio" ? "progress.cardioCount" : "history.count", { n: week.items.length })}</small>
          </h2>
          <div className="rows many">
            {week.items.map((entry) => {
              if ("cardio" in entry) {
                const c = entry.cardio;
                return (
                  <button key={c.id} className="row" onClick={() => open(`/cardio/${c.id}`)}>
                    <WorkoutIcon sets={{}} exercises={[{ name: c.name, ...TREADMILL }]} />
                    <span className="grow">
                      <b>{c.name}</b>
                      <small>
                        {weekday(c.started_at)} · {cardioLine(c, locale)}
                      </small>
                    </span>
                  </button>
                );
              }
              const { workout: w, part } = entry;
              if (part && (part.only || filter === "cardio")) {
                const first = part.exercises[0]!.exercise;
                return (
                  <button key={w.id} className="row" onClick={() => open(`/history/${w.id}`)}>
                    <ExerciseTile exercise={first} tall />
                    <span className="grow">
                      <b>{part.only ? w.name : loggedName(first, state.exercises, locale)}</b>
                      <small>
                        {[weekday(w.started_at), partLine(part, locale), part.only ? "" : w.name].filter(Boolean).join(" · ")}
                        {state.pending.has(`workout:${w.id}`) ? " · ↑" : ""}
                      </small>
                    </span>
                  </button>
                );
              }
              const s = summarize(w);
              return (
                <button key={w.id} className="row" onClick={() => open(`/history/${w.id}`)}>
                  <WorkoutIcon sets={muscleSets([w], state.exercises)} exercises={w.exercises.map((e) => e.exercise)} />
                  <span className="grow">
                    <b>{w.name}</b>
                    <small>
                      {weekday(w.started_at)} · {s.durationS !== null ? minutes(s.durationS) : t("history.inProgress")}
                      {s.volumeKg > 0 ? ` · ${kg(s.volumeKg, locale)} kg` : ` · ${summarize(weightsOf(w, state.exercises)).sets} ${t("home.sets")}`}
                      {state.pending.has(`workout:${w.id}`) ? " · ↑" : ""}
                    </small>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      </div>
      </div>
    </Page>
  );
}

/** Fastest push of the set and slowdown of the last one, when the watch measured them. */
function PushSpeed(props: { set: WorkoutSet }) {
  const locale = useLocale();
  const speed = pushSummary(props.set.pushes);
  if (!speed) return null;
  const fastest = speed.fastest.toLocaleString(dates(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return <span className="muted">{` · ${fastest} m/s, −${Math.round(speed.slowdown * 100)}%`}</span>;
}

export function WorkoutDetail(props: { id: string }) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const w = state.workouts.get(props.id);
  const synced = w !== undefined && !state.pending.has(`workout:${w.id}`);
  const { data: stats } = useStats<WorkoutStats>(synced ? `/api/v1/stats/workouts/${w.id}?v=${encodeURIComponent(w.updated_at)}` : null);
  if (!w || w.deleted_at) return <Page title={t("nav.history")} back="/history">{null}</Page>;
  const s = summarize(w);
  const part = cardioPart(w, state.exercises);
  const rows = timeline(w);
  const recordings = w.exercises.flatMap((e) => e.sets.filter((x) => x.cardio_session_id));
  const worked = muscleSets([w], state.exercises);
  const refs = new Map(w.exercises.map((e) => [e.exercise.id, e.exercise]));
  const recordName = (r: RecordEvent) => {
    const ref = refs.get(r.exercise_id);
    return ref ? loggedName(ref, state.exercises, locale) : r.exercise;
  };
  return (
    <Page title={w.name} back="/history">
      <p className="muted">
        {capital(day(w.started_at, locale, w.time_zone))} · {time(w.started_at, locale, w.time_zone)}
      </p>
      <div className="cols">
      <div>
      {Object.keys(worked).length > 0 && (
        <section className="stagewide">
          <BodyMap sets={worked} full={6} />
        </section>
      )}
      <div className="facts">
        <div>
          <b>{s.durationS !== null ? minutes(s.durationS) : "–"}</b>
          <span>{t("history.duration")}</span>
        </div>
        {!part?.only && (
          <>
            <div>
              <b>{summarize(weightsOf(w, state.exercises)).sets}</b>
              <span>{capital(t("home.sets"))}</span>
            </div>
            <div>
              <b>{kg(s.volumeKg, locale)} kg</b>
              <span>{t("history.volume")}</span>
              {s.warmupKg > 0 && <small>{t("history.warmup", { volume: kg(s.warmupKg, locale) })}</small>}
            </div>
          </>
        )}
        {part && partLine(part, locale) && (
          <div>
            <b>{part.only && part.distanceM ? partLine({ durationS: 0, distanceM: part.distanceM }, locale) : partLine(part, locale)}</b>
            <span>{t(part.only && part.distanceM ? "cardio.distance" : "cardio.title")}</span>
          </div>
        )}
      </div>
      {stats?.previous_same_routine && !part?.only && (
        <p className="muted">
          {t("history.previous", {
            duration: stats.previous_same_routine.duration_s !== null ? minutes(stats.previous_same_routine.duration_s) : "–",
            sets: stats.previous_same_routine.sets,
            volume: kg(stats.previous_same_routine.volume_kg, locale),
          })}
        </p>
      )}
      {w.notes && <p>{w.notes}</p>}
      {stats && stats.records.length > 0 && (
        <section className="panel">
          <b className="tag">{t("record.title")}</b>
          <ul>
            {mainRecords(stats.records).map((r, i) => (
              <li key={i}>
                {recordName(r)}: {recordText(t, locale, r)}
              </li>
            ))}
          </ul>
        </section>
      )}
      <WorkoutFeedbackCard key={w.id} workout={w} />
      {synced && <WorkoutComments id={w.id} />}
      </div>
      <div>
      <h2>{t("history.sets")}</h2>
      <div className="rows">
        {w.exercises.map((e) => {
          const best = e1rm(e.sets);
          return (
            <button key={e.id} className="row" onClick={() => navigate(`/exercise/${e.exercise.id}`)}>
              <ExerciseTile exercise={e.exercise} />
              <span className="grow">
                <b>{loggedName(e.exercise, state.exercises, locale)}</b>
                <small className="setlist">
                  {e.sets
                    .filter((x) => x.completed)
                    .map((x) => (
                      <span key={x.id} className={x.set_type}>
                        {x.set_type !== "normal" && `${t(`set.${x.set_type}`)} `}
                        {x.load_kg !== null && `${kg(x.load_kg, locale)} kg ${x.load_mode && x.load_mode !== "total" ? `${t(`mode.${x.load_mode}`)} ` : ""}× `}
                        {x.reps ?? ""}
                        {x.reps_left != null || x.reps_right != null ? ` ${t("set.eachSide")}` : ""}
                        {` ${timedText(x, locale)}`}
                        <PushSpeed set={x} />
                      </span>
                    ))}
                </small>
                {best !== null && <small>{t("history.e1rm", { kg: kg(best, locale) })}</small>}
              </span>
              <Icon name="next" size={20} />
            </button>
          );
        })}
      </div>
      {w.exercises.some((e) => e.sets.some((x) => x.completed && x.pushes)) && <p className="muted">{t("history.pushHelp")}</p>}
      {recordings.map((x) => (
        <button key={x.id} className="banner" onClick={() => navigate(`/cardio/${x.cardio_session_id}`)}>
          {t("history.recording")} · {timedText(x, locale)}
          <Icon name="next" size={20} />
        </button>
      ))}
      </div>
      </div>
      <div className="cols">
      {stats?.heart && <HeartCard heart={stats.heart} workout={w} />}
      {rows.length > 1 && (
        <section>
          <h2>{t("history.timeline")}</h2>
          <p className="muted">{t("history.timelineHelp")}</p>
          <table className="timeline">
            <tbody>
              {rows.map((r) => {
                const over = r.plannedRestS !== null && !r.changeover ? r.sincePreviousS - r.plannedRestS : 0;
                return (
                  <tr key={r.setId} className={over > 60 ? "slow" : ""}>
                    <td>{time(r.endedAt, locale, w.time_zone)}</td>
                    <td>
                      {state.exercises.has(r.exerciseId) || refs.has(r.exerciseId) ? loggedName(refs.get(r.exerciseId)!, state.exercises, locale) : r.exerciseName} {r.number}
                      {r.warmup && <small className="muted"> · {t("set.warmup")}</small>}
                      {r.changeover && <small className="muted"> · {t("history.changeover")}</small>}
                      {over > 60 && <small> · {t("history.over", { time: clock(over) })}</small>}
                    </td>
                    <td className="right">{clock(r.sincePreviousS)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
      </div>
      {/* One at a time: another workout may be in progress, or this one still waiting to be sent. */}
      {w.ended_at && (
        <div className="tools">
          <button
            disabled={activeWorkout(state) !== undefined || !synced}
            onClick={() => {
              reopenWorkout(w);
              navigate("/workout");
            }}
          >
            {t("history.reopen")}
          </button>
          <button
            className="danger"
            onClick={async () => {
              if (!(await ask({ text: t("history.deleteConfirm"), action: t("history.delete"), danger: true }))) return;
              const now = nowIso();
              save("workout", { ...(getState().workouts.get(w.id) ?? w), updated_at: now, deleted_at: now });
              navigate("/history", { replace: true });
            }}
          >
            {t("history.delete")}
          </button>
        </div>
      )}
    </Page>
  );
}
