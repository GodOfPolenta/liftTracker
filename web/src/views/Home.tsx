// SPDX-License-Identifier: AGPL-3.0-or-later
import { capital, dates, minutes, time } from "../lib/format";
import { muscleSets } from "../lib/muscles";
import { finished, lastOf, plannedMuscles, routinesInTurn, sameDay, weekDays } from "../lib/plan";
import { loadsFor } from "../lib/plates";
import { getState, save, setActiveWorkout } from "../lib/store";
import type { Routine, Workout } from "../lib/types";
import { startWorkout, summarize } from "../lib/workout";
import { Icon, navigate, Page, useLocale, useStore, useT } from "../ui";
import { FocusFigure } from "./BodyMap";
import { useCardio } from "./Cardio";
import { TREADMILL, WorkoutIcon } from "./WorkoutIcon";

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

/** "Saturday" within the last week, "12 Dec" before. */
function useWhen(): (w: Workout | undefined) => string {
  const t = useT();
  const locale = useLocale();
  return (w) => {
    if (!w) return t("home.never");
    const at = new Date(w.started_at);
    const near = Date.now() - at.getTime() < 6 * 86_400_000;
    return t("home.last", { day: at.toLocaleDateString(dates(locale), near ? { weekday: "long" } : { day: "numeric", month: "short" }) });
  };
}

/** The days of this week, each with what was done on it. */
function Week(props: { done: Workout[] }) {
  const state = useStore();
  const locale = useLocale();
  const cardio = useCardio();
  const today = new Date();
  return (
    <div className="week">
      {weekDays(today).map((d) => {
        const w = props.done.find((x) => sameDay(new Date(x.started_at), d));
        const c = w ? undefined : cardio.sessions.find((x) => sameDay(new Date(x.started_at), d));
        const name = capital(d.toLocaleDateString(dates(locale), { weekday: "short" }));
        const cls = sameDay(d, today) ? "today" : "";
        if (!w && !c) {
          return (
            <div key={name} className={cls}>
              {name}
              <span className="date">{d.getDate()}</span>
            </div>
          );
        }
        return (
          <button key={name} className={cls} aria-label={`${name}: ${w ? w.name : c!.name}`} onClick={() => navigate(w ? `/history/${w.id}` : `/cardio/${c!.id}`)}>
            {name}
            {w ? <WorkoutIcon small sets={muscleSets([w], state.exercises)} exercises={w.exercises.map((e) => e.exercise)} /> : <WorkoutIcon small sets={{}} exercises={[{ name: c!.name, ...TREADMILL }]} />}
          </button>
        );
      })}
    </div>
  );
}

function setCount(r: Routine): number {
  return r.content.exercises.reduce((n, e) => n + e.sets.filter((s) => s.set_type !== "warmup").length, 0);
}

function Hero(props: { label: string; name: string; sets: Record<string, number>; lines: string[]; action: string; onAction: () => void }) {
  return (
    <section className="hero">
      <FocusFigure card sets={props.sets} />
      <div className="words">
        <small className="muted">{props.label}</small>
        <div className={props.name.length > 12 ? "name long" : "name"}>{props.name}</div>
        {props.lines.map((line) => (
          <div key={line}>
            <small>{line}</small>
          </div>
        ))}
      </div>
      <button className="primary big" onClick={props.onAction}>
        {props.action}
      </button>
    </section>
  );
}

export function Home() {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const when = useWhen();
  const active = state.activeWorkoutId ? state.workouts.get(state.activeWorkoutId) : undefined;
  const done = finished(state.workouts.values());
  const [next, ...others] = routinesInTurn(state.routines.values(), done);
  const exerciseRefs = (r: Routine) =>
    r.content.exercises.flatMap((e) => {
      const x = state.exercises.get(e.exercise_id);
      return x ? [{ name: x.name_en, name_it: x.name_it, source_ref: x.source_ref }] : [];
    });
  const last = next && lastOf(next, done);
  const lastTime = last && summarize(last).durationS;
  return (
    <Page
      title={`${capital(new Date().toLocaleDateString(dates(locale), { weekday: "long" }))} ${new Date().getDate()}`}
      actions={
        <button className="ghost narrow-only" aria-label={t("more.title")} onClick={() => navigate("/more")}>
          <Icon name="settings" />
        </button>
      }
    >
      <div className="cols">
      <div>
      <Week done={done} />
      {state.proposals.length > 0 && (
        <button className="banner" onClick={() => navigate("/routines")}>
          {state.proposals.length === 1 ? t("home.proposalOne") : t("home.proposals", { n: state.proposals.length })}
          <Icon name="next" size={20} />
        </button>
      )}
      {active ? (
        <Hero
          label={capital(t("home.started", { time: time(active.started_at, locale) }))}
          name={active.name}
          sets={activeMuscles(active, state.exercises)}
          lines={[]}
          action={t("home.resume")}
          onAction={() => navigate("/workout")}
        />
      ) : (
          next && (
            <Hero
              label={t("home.next")}
              name={next.name}
              sets={plannedMuscles(next, state.exercises)}
              lines={[
                t("home.exercises", { n: next.content.exercises.length, sets: setCount(next) }),
                ...(lastTime ? [t("home.about", { time: minutes(lastTime) })] : []),
                when(last),
              ]}
              action={t("home.start")}
              onAction={() => begin(next, next.name)}
            />
          )
      )}
      </div>
      {!active && (
        <div>
          {next && <h2>{t("home.or")}</h2>}
          {!next && <p className="muted">{t("home.noRoutines")}</p>}
          <div className="rows">
            {others.map((r) => (
              <button key={r.id} className="row" onClick={() => begin(r, r.name)}>
                <WorkoutIcon sets={plannedMuscles(r, state.exercises)} exercises={exerciseRefs(r)} />
                <span className="grow">
                  <b>{r.name}</b>
                  <small>
                    {t("routines.exercises", { n: r.content.exercises.length })} · {when(lastOf(r, done))}
                  </small>
                </span>
                <Icon name="next" size={20} />
              </button>
            ))}
          </div>
          <button className="link" onClick={() => begin(undefined, t("workout.defaultName"))}>
            <Icon name="plus" size={22} />
            {t("home.empty")}
          </button>
        </div>
      )}
      </div>
    </Page>
  );
}

/** Muscles of the whole workout in progress, sets still to do included. */
function activeMuscles(w: Workout, exercises: Parameters<typeof muscleSets>[1]): Record<string, number> {
  return muscleSets([{ ...w, exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, completed: true })) })) }], exercises);
}
