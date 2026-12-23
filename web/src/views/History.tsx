// SPDX-License-Identifier: AGPL-3.0-or-later
import { clock, day, kg, time } from "../lib/format";
import type { WorkoutHeart } from "../lib/heart";
import { exerciseName } from "../lib/search";
import { timedText } from "../lib/tracking";
import { muscleSets } from "../lib/muscles";
import { e1rm, summarize, timeline } from "../lib/workout";
import { BodyMap } from "./BodyMap";
import { HeartCard } from "./Heart";
import { type RecordEvent, recordText, useStats } from "./Progress";
import { navigate, Page, useLocale, useStore, useT } from "../ui";

interface WorkoutStats {
  records: RecordEvent[];
  previous_same_routine: { duration_s: number | null; sets: number; volume_kg: number } | null;
  heart?: WorkoutHeart | null;
}

export function History() {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const workouts = [...state.workouts.values()]
    .filter((w) => !w.deleted_at && w.id !== state.activeWorkoutId)
    .sort((a, b) => b.started_at.localeCompare(a.started_at));
  return (
    <Page title={t("nav.history")}>
      {workouts.length === 0 && <p className="muted">{t("history.empty")}</p>}
      {workouts.length > 0 && (
        <button className="link" onClick={() => navigate("/history/weeks")}>
          {t("progress.weeks")} ›
        </button>
      )}
      <button className="link" onClick={() => navigate("/history/cardio")}>
        {t("cardio.title")} ›
      </button>
      <button className="link" onClick={() => navigate("/history/heart")}>
        {t("heart.title")} ›
      </button>
      {workouts.map((w) => {
        const s = summarize(w);
        return (
          <button key={w.id} className="card row" onClick={() => navigate(`/history/${w.id}`)}>
            <b>{w.name}</b>
            <small className="muted">
              {day(w.started_at, locale, w.time_zone)}
              {s.durationS !== null ? ` · ${clock(s.durationS)}` : ` · ${t("history.inProgress")}`} · {s.sets} {t("home.sets")}
              {state.pending.has(`workout:${w.id}`) ? " · ↑" : ""}
            </small>
          </button>
        );
      })}
    </Page>
  );
}

export function WorkoutDetail(props: { id: string }) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const w = state.workouts.get(props.id);
  const synced = w !== undefined && !state.pending.has(`workout:${w.id}`);
  const { data: stats } = useStats<WorkoutStats>(synced ? `/api/v1/stats/workouts/${w.id}?v=${encodeURIComponent(w.updated_at)}` : null);
  if (!w) return <Page title={t("nav.history")} back="/history">{null}</Page>;
  const s = summarize(w);
  const rows = timeline(w);
  const worked = muscleSets([w], state.exercises);
  return (
    <Page title={w.name} back="/history">
      <p className="muted">
        {day(w.started_at, locale, w.time_zone)} · {time(w.started_at, locale, w.time_zone)}
      </p>
      <section className="card stats">
        <div>
          <b>{s.durationS !== null ? clock(s.durationS) : "–"}</b> {t("history.duration")}
        </div>
        <div>
          <b>{s.sets}</b> {t("home.sets")}
        </div>
        <div>
          <b>{kg(s.volumeKg, locale)} kg</b> {t("history.volume")}
        </div>
      </section>
      {w.notes && <p>{w.notes}</p>}
      {Object.keys(worked).length > 0 && (
        <section className="card">
          <BodyMap sets={worked} full={6} />
        </section>
      )}
      {stats?.previous_same_routine && (
        <p className="muted">
          {t("history.previous", {
            duration: stats.previous_same_routine.duration_s !== null ? clock(stats.previous_same_routine.duration_s) : "–",
            sets: stats.previous_same_routine.sets,
            volume: kg(stats.previous_same_routine.volume_kg, locale),
          })}
        </p>
      )}
      {stats && stats.records.length > 0 && (
        <section className="card">
          <b>{t("record.title")}</b>
          <ul className="records">
            {stats.records.map((r, i) => (
              <li key={i}>
                {r.exercise}: {recordText(t, locale, r)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {stats?.heart && <HeartCard heart={stats.heart} workout={w} />}
      {w.exercises.map((e) => {
        const best = e1rm(e.sets);
        return (
          <section key={e.id} className="card">
            <button className="link" onClick={() => navigate(`/exercise/${e.exercise.id}`)}>
              <b>{exerciseName(e.exercise, locale)}</b> ›
            </button>
            {best !== null && <small className="muted"> {t("history.e1rm", { kg: kg(best, locale) })}</small>}
            <ol className="sets">
              {e.sets
                .filter((x) => x.completed)
                .map((x) => (
                  <li key={x.id} className={x.set_type}>
                    {x.set_type !== "normal" && <span className="muted">{t(`set.${x.set_type}`)} </span>}
                    {x.load_kg !== null && `${kg(x.load_kg, locale)} kg ${x.load_mode && x.load_mode !== "total" ? t(`mode.${x.load_mode}`) : ""} × `}
                    {x.reps ?? ""}
                    {x.reps_left != null || x.reps_right != null ? ` ${t("set.eachSide")}` : ""}
                    {" "}
                    {x.cardio_session_id ? (
                      <button className="link" onClick={() => navigate(`/cardio/${x.cardio_session_id}`)}>
                        {timedText(x, locale) || t("cardio.title")} ›
                      </button>
                    ) : (
                      timedText(x, locale)
                    )}
                  </li>
                ))}
            </ol>
          </section>
        );
      })}
      {rows.length > 1 && (
        <section className="card">
          <b>{t("history.timeline")}</b>
          <p className="muted">{t("history.timelineHelp")}</p>
          <table className="timeline">
            <tbody>
              {rows.map((r) => {
                const over = r.plannedRestS !== null && !r.changeover ? r.sincePreviousS - r.plannedRestS : 0;
                return (
                  <tr key={r.setId} className={over > 60 ? "slow" : ""}>
                    <td>{time(r.endedAt, locale, w.time_zone)}</td>
                    <td>
                      {r.exerciseName} {r.setPosition}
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
    </Page>
  );
}
