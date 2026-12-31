// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { capital, clock, dates, day, minutes, time } from "../lib/format";
import { cardioPart, separateSessions, weightsOf } from "../lib/cardio";
import { muscleSets } from "../lib/muscles";
import { byWeek, weeksAgo } from "../lib/plan";
import { mainRecords } from "../lib/records";
import { loggedName } from "../lib/search";
import type { RecordEvent } from "../lib/stats";
import { nowIso } from "../lib/ids";
import { LOCAL_BUILD } from "../lib/local";
import { other } from "../lib/other";
import { ask } from "../lib/question";
import { activeWorkout, getState, reopenWorkout, save } from "../lib/store";
import { timedText } from "../lib/tracking";
import type { WorkoutHeart } from "../lib/heart";
import { e1rm, summarize, timeline } from "../lib/workout";
import { BodyMap } from "./BodyMap";
import { partLine, useCardio } from "./Cardio";
import { AskAbout, AssistantButton } from "./Chat";
import { type Done, DoneRow } from "./DoneRow";
import { HeartCard } from "./Heart";
import { FeedbackShown, WorkoutComments, WorkoutFeedbackCard } from "./Coach";
import { NextLoads } from "./NextLoads";
import { recordText, useStats } from "./Progress";
import { SetTable, showsSpeed } from "./SetTable";
import { WeekMap, weekTitle } from "./WeekMap";
import { ExerciseTile, Groups, GroupTag, Icon, Lines, navigate, Page, setsText, useLocale, useNameLocale, useStore, useT, useUnits } from "../ui";

interface WorkoutStats {
  records: RecordEvent[];
  previous_same_routine: { duration_s: number | null; sets: number; volume_kg: number } | null;
  heart?: WorkoutHeart | null;
}

const FILTERS = ["all", "weights", "cardio"] as const;

type Entry = { started_at: string } & Done;

/** What the list shows, kept while its workouts and the other tabs are looked at. */
let left: { filter: (typeof FILTERS)[number]; week: number | null } = { filter: "all", week: null };

/**
 * Weights and cardio in one list, week by week. A workout with both is under both filters. The panel
 * above shows one week with its muscles; going back in time moves the list too, which starts from that week.
 */
export function History() {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const cardio = useCardio();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>(left.filter);
  const [chosen, setChosen] = useState<number | null>(left.week);
  useEffect(() => {
    left = { filter, week: chosen };
  }, [filter, chosen]);
  const workouts = [...state.workouts.values()].filter((w) => !w.deleted_at && w.id !== state.activeWorkoutId);
  const entries: Entry[] = [
    ...workouts
      .map((workout) => ({ started_at: workout.started_at, workout, part: cardioPart(workout, state.exercises) }))
      .filter(({ part }) => (filter === "cardio" ? part : filter === "weights" ? !part?.only : true)),
    ...(filter === "weights" ? [] : separateSessions(cardio.sessions, workouts, state.exercises).map((c) => ({ started_at: c.started_at, cardio: c }))),
  ];
  const now = new Date();
  const agoOf = (e: Entry) => weeksAgo(new Date(e.started_at), now);
  const ago = entries.map(agoOf);
  // The last week with something in it, until another one is chosen: on a Monday the page is not empty.
  const week = chosen ?? (ago.length ? Math.min(...ago) : 0);
  const ofWeek = entries.filter((_, i) => ago[i] === week);
  const lifted = ofWeek.flatMap((e) => ("workout" in e && !e.part?.only ? [e.workout] : []));
  const listed = chosen !== null ? entries.filter((e) => agoOf(e) >= week) : entries;
  const count = (n: number) =>
    n === 1 ? t(filter === "cardio" ? "progress.cardioOne" : "history.countOne") : t(filter === "cardio" ? "progress.cardioCount" : "history.count", { n });
  const seconds = (e: Entry) =>
    ("cardio" in e ? e.cardio.summary?.duration_s : e.part && filter === "cardio" ? e.part.durationS : summarize(e.workout).durationS) ?? 0;
  const spent = ofWeek.reduce((sum, e) => sum + seconds(e), 0);
  const weekday = (iso: string) => capital(new Date(iso).toLocaleDateString(dates(locale), { weekday: "short", day: "numeric" }));
  return (
    <Page title={t("nav.history")} actions={<AssistantButton />}>
      {(entries.length > 0 || filter !== "all") && (
        <div className="chips">
          {FILTERS.map((f) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {t(f === "cardio" ? "cardio.title" : `history.${f}`)}
            </button>
          ))}
        </div>
      )}
      {entries.length === 0 && <p className="muted">{filter === "cardio" ? t(LOCAL_BUILD ? "local.noCardio" : "cardio.empty") : t(other() ? "history.emptyOther" : "history.empty")}</p>}
      {cardio.failed && filter !== "weights" && <p className="muted">{t("history.cardioOffline")}</p>}
      {entries.length > 0 && (
        <div className="with-map">
          <WeekMap
            low
            jump
            period={{ span: 1, end: week }}
            first={Math.max(...ago, week)}
            onEnd={setChosen}
            note={[count(ofWeek.length), spent > 0 && minutes(spent)].filter(Boolean).join(" · ")}
            sets={filter === "cardio" ? null : muscleSets(lifted, state.exercises)}
          />
          <div className="stack">
            {chosen !== null && chosen > Math.min(...ago) && (
              <button className="link" onClick={() => setChosen(null)}>
                <Icon name="back" size={20} />
                {t("history.latest")}
              </button>
            )}
            {byWeek(listed).map(({ monday, items }) => (
              <section key={monday.getTime()}>
                {/* The panel above says the same of its week; beside it, on a wide page, the list keeps its titles. */}
                <h2 className={weeksAgo(monday, now) === week ? "wide-only" : undefined}>
                  {weekTitle(monday, t, locale)}
                  <small>{count(items.length)}</small>
                </h2>
                <div className="rows many">
                  {items.map((entry) => (
                    <DoneRow
                      key={"cardio" in entry ? entry.cardio.id : entry.workout.id}
                      item={entry}
                      day={weekday(entry.started_at)}
                      cardio={filter === "cardio"}
                      onOpen={navigate}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </Page>
  );
}

export function WorkoutDetail(props: { id: string }) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const u = useUnits();
  const naming = useNameLocale();
  const w = state.workouts.get(props.id);
  const synced = w !== undefined && !state.pending.has(`workout:${w.id}`);
  const { data: stats } = useStats<WorkoutStats>(synced ? `/api/v1/stats/workouts/${w.id}?v=${encodeURIComponent(w.updated_at)}` : null);
  if (!w || w.deleted_at) return <Page title={t("nav.history")} back="/history">{null}</Page>;
  const correctable = w.ended_at && !other();
  const s = summarize(w);
  const part = cardioPart(w, state.exercises);
  const rows = timeline(w);
  const recordings = w.exercises.flatMap((e) => e.sets.filter((x) => x.cardio_session_id));
  const worked = muscleSets([w], state.exercises);
  const refs = new Map(w.exercises.map((e) => [e.exercise.id, e.exercise]));
  const recordName = (r: RecordEvent) => {
    const ref = refs.get(r.exercise_id);
    return ref ? loggedName(ref, state.exercises, naming) : r.exercise;
  };
  return (
    <Page
      title={w.name}
      back="/history"
      actions={
        // One at a time: another workout may be in progress, or this one still waiting to be sent.
        correctable && (
          <button
            disabled={activeWorkout(state) !== undefined || !synced}
            onClick={() => {
              reopenWorkout(w);
              navigate("/workout");
            }}
          >
            {t("history.reopen")}
          </button>
        )
      }
    >
      <p className="muted">
        {capital(day(w.started_at, locale, w.time_zone))} · {time(w.started_at, locale, w.time_zone)}
      </p>
      {correctable && activeWorkout(state) !== undefined && <p className="muted">{t("history.reopenLater")}</p>}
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
              <b>{u.total(s.volumeKg)}</b>
              <span>{t("history.volume")}</span>
              {s.warmupKg > 0 && <small>{t("history.warmup", { volume: u.total(s.warmupKg) })}</small>}
            </div>
          </>
        )}
        {part && partLine(part, u) && (
          <div>
            <b>{part.only && part.distanceM ? partLine({ durationS: 0, distanceM: part.distanceM }, u) : partLine(part, u)}</b>
            <span>{t(part.only && part.distanceM ? "cardio.distance" : "cardio.title")}</span>
          </div>
        )}
      </div>
      {stats?.previous_same_routine && !part?.only && (
        <p className="muted">
          {t("history.previous", {
            duration: stats.previous_same_routine.duration_s !== null ? minutes(stats.previous_same_routine.duration_s) : "–",
            sets: setsText(t, stats.previous_same_routine.sets),
            volume: u.total(stats.previous_same_routine.volume_kg),
          })}
        </p>
      )}
      {other() && w.notes && <p>{w.notes}</p>}
      {stats && stats.records.length > 0 && (
        <section className="panel">
          <b className="tag">{t("record.title")}</b>
          <ul>
            {mainRecords(stats.records).map((r, i) => (
              <li key={i}>
                {recordName(r)}: {recordText(t, u, r)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {w.routine_id && w.ended_at && <NextLoads key={`next-${w.id}`} routine={state.routines.get(w.routine_id)} workoutId={w.id} />}
      {other() ? <FeedbackShown workout={w} /> : <WorkoutFeedbackCard key={w.id} workout={w} />}
      {synced && <WorkoutComments id={w.id} />}
      </div>
      <div>
      <h2>{t("history.sets")}</h2>
      <div className="rows">
        <Groups items={w.exercises} keyOf={(e) => e.id}>
        {(e, tag) => {
          const best = e1rm(e.sets);
          const name = loggedName(e.exercise, state.exercises, naming);
          return (
            // The whole block opens the trend; the button in it is for the keyboard and for screen readers.
            <div key={e.id} className="done-exercise" onClick={() => navigate(`/exercise/${e.exercise.id}`)}>
              <button className="row">
                <ExerciseTile exercise={e.exercise} />
                <span className="grow">
                  <b>
                    <GroupTag tag={tag} />
                    {name}
                  </b>
                  {best !== null && <small>{t("history.e1rm", { load: u.weight(best) })}</small>}
                </span>
                <Icon name="next" size={20} />
              </button>
              {/* Without a routine the note was written that day: it needs no name. */}
              {e.notes && (
                <p className="session-note">
                  {e.planned_key && <small>{t("workout.noteRoutineShort")}</small>} {e.notes}
                </p>
              )}
              {e.session_notes && (
                <p className="session-note">
                  <small>{t("workout.noteSessionShort")}</small> {e.session_notes}
                </p>
              )}
              <SetTable item={e} name={name} />
            </div>
          );
        }}
        </Groups>
      </div>
      {w.ended_at && !other() && !part?.only && (
        <button className="big" onClick={() => navigate(`/history/${w.id}/routine`)}>
          {t("past.title")}
        </button>
      )}
      {w.exercises.some(showsSpeed) && (
        <div>
          <p className="muted">{t("history.push")}</p>
          <details>
            <summary>{t("history.pushHow")}</summary>
            <Lines text={t("history.pushHelp")} />
          </details>
        </div>
      )}
      {recordings.map((x) => (
        <button key={x.id} className="banner" onClick={() => navigate(`/cardio/${x.cardio_session_id}`)}>
          {t("history.recording")} · {timedText(x, u)}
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
                const detail = [
                  r.warmup && t("set.warmup"),
                  r.changeover && t("history.changeover"),
                  over > 60 && t("history.over", { time: clock(over) }),
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <tr key={r.setId} className={over > 60 ? "slow" : ""}>
                    <td>{time(r.endedAt, locale, w.time_zone)}</td>
                    <td>
                      {state.exercises.has(r.exerciseId) || refs.has(r.exerciseId) ? loggedName(refs.get(r.exerciseId)!, state.exercises, naming) : r.exerciseName} {r.number}
                      {detail && <small className={`detail${over > 60 ? "" : " muted"}`}>{detail}</small>}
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
      {correctable && synced && <AskAbout label={t("chat.openWorkout")} words={t("chat.aboutWorkout", { name: w.name, day: day(w.started_at, locale, w.time_zone) })} />}
      {correctable && (
        <button
          className="big danger"
          onClick={async () => {
            if (!(await ask({ text: t("history.deleteConfirm"), action: t("history.delete"), danger: true }))) return;
            const now = nowIso();
            save("workout", { ...(getState().workouts.get(w.id) ?? w), updated_at: now, deleted_at: now });
            navigate("/history", { replace: true });
          }}
        >
          {t("history.delete")}
        </button>
      )}
    </Page>
  );
}
