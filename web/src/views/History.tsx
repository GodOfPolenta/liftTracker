// SPDX-License-Identifier: AGPL-3.0-or-later
import { clock, day, kg, time } from "../lib/format";
import { exerciseName } from "../lib/search";
import { e1rm, summarize, timeline } from "../lib/workout";
import { navigate, Page, useLocale, useStore, useT } from "../ui";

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
  if (!w) return <Page title={t("nav.history")} back="/history">{null}</Page>;
  const s = summarize(w);
  const rows = timeline(w);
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
      {w.exercises.map((e) => {
        const best = e1rm(e.sets);
        return (
          <section key={e.id} className="card">
            <b>{exerciseName(e.exercise, locale)}</b>
            {best !== null && <small className="muted"> {t("history.e1rm", { kg: kg(best, locale) })}</small>}
            <ol className="sets">
              {e.sets
                .filter((x) => x.completed)
                .map((x) => (
                  <li key={x.id} className={x.set_type}>
                    {x.set_type !== "normal" && <span className="muted">{t(`set.${x.set_type}`)} </span>}
                    {x.load_kg !== null && `${kg(x.load_kg, locale)} kg ${x.load_mode && x.load_mode !== "total" ? t(`mode.${x.load_mode}`) : ""} × `}
                    {x.reps ?? ""}
                    {x.duration_s ? ` ${clock(x.duration_s)}` : ""}
                    {x.distance_m ? ` ${kg(x.distance_m / 1000, locale)} km` : ""}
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
