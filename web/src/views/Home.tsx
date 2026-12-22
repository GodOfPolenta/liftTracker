// SPDX-License-Identifier: AGPL-3.0-or-later
import { clock, time } from "../lib/format";
import { loadsFor } from "../lib/plates";
import { exerciseName } from "../lib/search";
import { getState, save, setActiveWorkout } from "../lib/store";
import type { Routine } from "../lib/types";
import { startWorkout, summarize } from "../lib/workout";
import { navigate, Page, useLocale, useStore, useT } from "../ui";

function startOfWeek(now: Date): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

export function begin(routine: Routine | undefined, name: string): void {
  const s = getState();
  const workout = startWorkout({
    routine,
    exercises: s.exercises,
    history: [...s.workouts.values()],
    defaultRestS: s.profile.default_rest_s,
    loadsFor: (e) => loadsFor(s.profile.default_gym_id ? s.gyms.get(s.profile.default_gym_id) : [...s.gyms.values()][0], e),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    name,
  });
  save("workout", workout, { local: true });
  setActiveWorkout(workout.id);
  navigate("/workout");
}

export function Home() {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const active = state.activeWorkoutId ? state.workouts.get(state.activeWorkoutId) : undefined;
  const routines = [...state.routines.values()].filter((r) => !r.deleted_at).sort((a, b) => a.name.localeCompare(b.name));
  const weekStart = startOfWeek(new Date());
  const week = [...state.workouts.values()].filter((w) => w.ended_at && !w.deleted_at && Date.parse(w.started_at) >= weekStart);
  const totals = week.map(summarize);
  return (
    <Page title={t("app.name")}>
      {state.proposals.length > 0 && (
        <button className="banner" onClick={() => navigate("/routines")}>
          {t("home.proposals", { n: state.proposals.length })}
        </button>
      )}
      <section className="card stats">
        <h2>{t("home.week")}</h2>
        <div>
          <b>{week.length}</b> {t("home.workouts")}
        </div>
        <div>
          <b>{totals.reduce((n, s) => n + s.sets, 0)}</b> {t("home.sets")}
        </div>
        <div>
          <b>{clock(totals.reduce((n, s) => n + (s.durationS ?? 0), 0))}</b> {t("home.time")}
        </div>
      </section>
      {active ? (
        <button className="primary big" onClick={() => navigate("/workout")}>
          {t("home.resume")}
          <small>
            {active.name} · {t("home.started", { time: time(active.started_at, locale) })}
          </small>
        </button>
      ) : (
        <>
          <button className="primary big" onClick={() => begin(undefined, t("workout.defaultName"))}>
            {t("home.empty")}
          </button>
          <h2>{t("home.startFrom")}</h2>
          {routines.length === 0 && <p className="muted">{t("home.noRoutines")}</p>}
          {routines.map((r) => (
            <button key={r.id} className="card row" onClick={() => begin(r, r.name)}>
              <b>{r.name}</b>
              <small className="muted">
                {r.content.exercises
                  .map((e) => state.exercises.get(e.exercise_id))
                  .filter((e) => e !== undefined)
                  .map((e) => exerciseName(e, locale))
                  .join(" · ")}
              </small>
            </button>
          ))}
        </>
      )}
    </Page>
  );
}
