// SPDX-License-Identifier: AGPL-3.0-or-later
import { askingCoaches, GROUPS, isSeen, useAround } from "../lib/around";
import { cardioPart } from "../lib/cardio";
import { backupDue } from "../lib/backup";
import { reportEvent } from "../lib/events";
import { LOCAL_BUILD } from "../lib/local";
import { capital, dates, minutes, nearDay, pastDay, time } from "../lib/format";
import { uuidv7 } from "../lib/ids";
import { gymInUse, sharedGyms } from "../lib/gyms";
import { muscleSets } from "../lib/muscles";
import { expectedS, roundedS } from "../lib/estimate";
import { pausedSince } from "../lib/pause";
import { finished, lastOf, plannedMuscles, routinesInTurn, sameDay, turnOf, weekDays } from "../lib/plan";
import { loadsFor } from "../lib/plates";
import { receivedPath, useReceived } from "../lib/received";
import { activeWorkout, getState, save, setActiveWorkout } from "../lib/store";
import type { Routine, Workout } from "../lib/types";
import { unitsOf } from "../lib/units";
import { resumeWorkout, startWorkout } from "../lib/workout";
import { exerciseCount, Icon, navigate, Page, setsText, useLocale, useStore, useT, useWide } from "../ui";
import { MainFigure } from "./BodyMap";
import { YearCalendar } from "./Calendar";
import { useCardio } from "./Cardio";
import { AssistantButton } from "./Chat";
import { ReadyEntry } from "./TakeRoutine";
import { RoutineRow } from "./RoutineRow";
import { machinePicture, WorkoutIcon } from "./WorkoutIcon";

export function begin(routine: Routine | undefined, name: string): void {
  const s = getState();
  const workout = startWorkout({
    routine,
    exercises: s.exercises,
    history: [...s.workouts.values()],
    defaultRestS: s.profile.default_rest_s,
    loadsFor: (e) => loadsFor(gymInUse(s), e),
    stepKg: unitsOf(s.profile, "en").stepKg,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    name,
  });
  save("workout", workout, { local: true });
  setActiveWorkout(workout.id);
  reportEvent(s.token, "workout.started");
  navigate("/workout");
}

/** "Last time on Saturday": when a routine was done. */
export function useWhen(): (w: Workout | undefined) => string {
  const t = useT();
  const locale = useLocale();
  return (w) => (w ? t("home.last", { day: pastDay(w.started_at, locale) }) : t("home.never"));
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
        const that = props.done.filter((x) => sameDay(new Date(x.started_at), d));
        const w = that.find((x) => !cardioPart(x, state.exercises)?.only) ?? that[0];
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
            {w ? <WorkoutIcon small sets={muscleSets([w], state.exercises)} exercises={w.exercises.map((e) => e.exercise)} /> : <WorkoutIcon small sets={{}} exercises={[{ name: c!.name, ...machinePicture(c!.kind) }]} />}
          </button>
        );
      })}
    </div>
  );
}

function setCount(r: Routine): number {
  return r.content.exercises.reduce((n, e) => n + e.sets.filter((s) => s.set_type !== "warmup").length, 0);
}

function Hero(props: { label: string; name: string; sets: Record<string, number>; lines: string[]; action: string; onAction: () => void; onOpen?: () => void }) {
  const t = useT();
  return (
    <section className="hero">
      <MainFigure card sets={props.sets} />
      <div className="words">
        <small className="muted">{props.label}</small>
        <div className={props.name.length > 12 ? "name long" : "name"}>{props.name}</div>
        {props.lines.map((line) => (
          <div key={line}>
            <small>{line}</small>
          </div>
        ))}
        {props.onOpen && (
          <button className="link open" aria-label={`${t("home.look")}: ${props.name}`} onClick={props.onOpen}>
            {t("home.look")}
            <Icon name="next" size={18} />
          </button>
        )}
      </div>
      <button className="primary big" onClick={props.onAction}>
        {props.action}
      </button>
    </section>
  );
}

const DEMO = import.meta.env.MODE === "demo";

export function Home() {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const when = useWhen();
  const active = activeWorkout(state);
  const { around } = useAround();
  const coach = askingCoaches(around)[0];
  const received = useReceived();
  const wide = useWide();
  const correcting = active !== undefined && state.reopened?.id === active.id;
  const done = finished(state.workouts.values());
  // What came with the invitation: shown until it was looked at once.
  const gyms = gymInUse(state) ? [] : sharedGyms(state).filter((g) => !isSeen(state.me?.id, g.id));
  const groups = around?.groups ?? [];
  const invited = done.length === 0 && groups.length > 0 && !groups.some((g) => g.friends) && !isSeen(state.me?.id, GROUPS);
  const [next, ...others] = routinesInTurn(state.routines.values(), done);
  // Under the buttons of who has no routine: neither is needed to begin.
  const offered = gyms.length > 0 ? (
    <button className="banner" onClick={() => navigate(gyms.length === 1 ? `/more/gym/${gyms[0]!.id}` : "/more/training")}>
      {gyms.length === 1 ? t("home.gym", { gym: gyms[0]!.name }) : t("home.gyms")}
      <Icon name="next" size={20} />
    </button>
  ) : invited && (
    <button className="banner" onClick={() => navigate("/people")}>
      {t("home.group")}
      <Icon name="next" size={20} />
    </button>
  );
  const label = (r: Routine) => {
    const { why, day } = turnOf(r, done);
    if (why === "today") return t("home.today");
    if (why === "missed") return t("home.missed", { day: nearDay(day!, locale) });
    return why === "planned" ? t("home.planned", { day: nearDay(day!, locale) }) : t("home.next");
  };
  const last = next && lastOf(next, done);
  const expected = next && !active ? expectedS(next, done, { exercises: state.exercises, defaultRestS: state.profile.default_rest_s }) : null;
  const onHold = active && !correcting ? pausedSince(active) : null;
  const resume = () => {
    if (active && onHold !== null) save("workout", resumeWorkout(active), { local: true });
    navigate("/workout");
  };
  return (
    <Page
      title={`${capital(new Date().toLocaleDateString(dates(locale), { weekday: "long" }))} ${new Date().getDate()}`}
      actions={
        <>
          <AssistantButton />
          <button className="ghost narrow-only" aria-label={t("more.title")} onClick={() => navigate("/more")}>
            <Icon name="settings" />
          </button>
        </>
      }
    >
      {DEMO && <p className="muted">{t("demo.note")}</p>}
      {LOCAL_BUILD && backupDue(state.workouts.values(), state.backupAt, Date.now()) && (
        <button className="banner" onClick={() => navigate("/more/data")}>
          {t("backup.due")}
          <Icon name="next" size={20} />
        </button>
      )}
      <div className="cols">
      <div>
      <Week done={done} />
      {state.proposals.length > 0 && (
        <button className="banner" onClick={() => navigate("/routines")}>
          {state.proposals.length === 1 ? t("home.proposalOne") : t("home.proposals", { n: state.proposals.length })}
          <Icon name="next" size={20} />
        </button>
      )}
      {coach && (
        <button className="banner" onClick={() => navigate("/people")}>
          {t("groups.coachAsks", { name: coach.name })}
          <Icon name="next" size={20} />
        </button>
      )}
      {received.length > 0 && (
        <button className="banner" onClick={() => navigate(received.length === 1 ? receivedPath(received[0]!) : "/people")}>
          {received.length === 1 ? t("received.one", { name: received[0]!.from.name, routine: received[0]!.name }) : t("received.many", { n: received.length })}
          <Icon name="next" size={20} />
        </button>
      )}
      {(active || next) && offered}
      {active ? (
        <Hero
          label={capital(correcting ? t("home.correcting", { day: pastDay(active.started_at, locale) }) : onHold !== null ? t("home.paused", { time: time(new Date(onHold).toISOString(), locale) }) : t("home.started", { time: time(active.started_at, locale) }))}
          name={active.name}
          sets={activeMuscles(active, state.exercises)}
          lines={[]}
          action={t(correcting ? "home.resumeCorrecting" : "home.resume")}
          onAction={resume}
        />
      ) : (
          next && (
            <Hero
              label={label(next)}
              name={next.name}
              sets={plannedMuscles(next, state.exercises)}
              lines={[
                `${exerciseCount(t, next)}, ${setsText(t, setCount(next))}`,
                ...(expected ? [t("home.about", { time: minutes(roundedS(expected)) })] : []),
                next.content.once ? capital(t("routines.once")) : when(last),
              ]}
              action={t("home.start")}
              onAction={() => begin(next, next.name)}
              onOpen={() => navigate(`/routines/${next.id}`)}
            />
          )
      )}
      </div>
      {!active && (
        <div>
          {next && <h2>{t("home.or")}</h2>}
          {!next && (
            <>
              {received.length === 0 && <p className="muted">{t("home.noRoutines")}</p>}
              <button className={received.length === 0 ? "primary big" : "big"} onClick={() => navigate(`/routines/${uuidv7()}`)}>
                {t("home.createFirst")}
              </button>
              {received.length === 0 && state.proposals.length === 0 && <ReadyEntry />}
              {offered}
            </>
          )}
          <div className="rows">
            {others.map((r) => (
              <RoutineRow key={r.id} routine={r} note={when(lastOf(r, done))} />
            ))}
          </div>
          <button className="link" onClick={() => begin(undefined, t("workout.defaultName"))}>
            <Icon name="plus" size={22} />
            {t("home.empty")}
          </button>
        </div>
      )}
      </div>
      {wide && done.length > 0 && <YearCalendar />}
    </Page>
  );
}

/** Muscles of the whole workout in progress, sets still to do included. */
function activeMuscles(w: Workout, exercises: Parameters<typeof muscleSets>[1]): Record<string, number> {
  return muscleSets([{ ...w, exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, completed: true })) })) }], exercises);
}
