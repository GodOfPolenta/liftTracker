// SPDX-License-Identifier: AGPL-3.0-or-later
// A routine that came from someone else, before it is among one's own (docs/shared-routine.md): sent by a friend, in a
// link or QR code, or taken from a workout of the past.
import { type FormEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import { freeName, gymInUse } from "../lib/gyms";
import { day } from "../lib/format";
import { host } from "../lib/host";
import { LOCAL_BUILD } from "../lib/local";
import { inPhoneBrowser, platformOf, routineLink } from "../lib/pairing";
import { loadsFor, machineStep } from "../lib/plates";
import { plannedMuscles } from "../lib/plan";
import { READY, type ReadyId, readyRoutine } from "../lib/ready";
import { answerReceived, useReceived } from "../lib/received";
import { cleanShared, dataOf, type Fitted, fitted, fromWorkout, inLetters, type Shared, toKeep, unpack, withOwn } from "../lib/shared";
import { ask } from "../lib/question";
import { getState, readCatalog, save, type State } from "../lib/store";
import type { MessageKey } from "../lib/messages";
import type { RoutineContent } from "../lib/types";
import { unitsOf } from "../lib/units";
import { exerciseCount, Icon, navigate, Page, useLocale, useStore, useT } from "../ui";
import { useAskAssistant } from "./Chat";
import { takeAnswer } from "./OwnAi";
import { RoutineList } from "./RoutineList";
import { WorkoutIcon } from "./WorkoutIcon";

export function fit(shared: Shared, state: State): Fitted {
  const gym = gymInUse(state);
  return fitted(shared, {
    exercises: withOwn(shared, state.exercises),
    workouts: state.workouts.values(),
    loadsFor: (e) => loadsFor(gym, e),
    stepFor: (e) => machineStep(gym, e) ?? unitsOf(state.profile, "en").stepKg,
  });
}

/** Saves the routine among one's own, with the exercises that come with it. Returns its id. */
export function keepIt(shared: Shared, content: RoutineContent, options: { once: boolean; received: boolean }): string {
  const { routines, exercises } = getState();
  const taken = [...routines.values()].filter((r) => !r.deleted_at).map((r) => r.name);
  const kept = toKeep({ ...shared, name: freeName(shared.name, taken) }, content, exercises, options);
  for (const e of kept.exercises) save("exercise", e);
  save("routine", kept.routine);
  return kept.routine.id;
}

/** What is in it, for this person. `heading`: whose it is; `onTaken`: it is among their routines; `onDecline`: they do not want it;
 *  `ready`: nobody sent it, it is one of the app. */
function Take(props: { shared: Shared; heading: MessageKey; ready?: ReadyId; onTaken?: () => void; onDecline?: () => void }) {
  const state = useStore();
  const t = useT();
  const { shared } = props;
  const { from: name, gym } = shared;
  const assistant = useAskAssistant();
  const mine = useMemo(() => fit(shared, state), [shared, state]);
  const take = (once = false) => {
    const id = keepIt(shared, mine.content, { once, received: !props.ready });
    props.onTaken?.();
    return id;
  };
  const open = (path: string) => navigate(path, { replace: true });
  const loaded = mine.content.exercises.some((e) => !e.estimated && e.sets.some((s) => s.load_kg != null));
  const estimated = mine.content.exercises.some((e) => e.estimated);
  return (
    <Page narrow title={shared.name} back={props.ready ? "/ready" : "/routines"}>
      {props.ready && <p>{t("ready.example")}{props.ready === "bodyweight" && ` ${t("ready.noPull")}`}</p>}
      {(name || gym || shared.message) && (
        <section className="panel">
          {name && <b>{t(props.heading, { name })}</b>}
          {gym && <p>{t("received.gym", { gym: gym.name })}</p>}
          {shared.message && <p className="written">{shared.message}</p>}
        </section>
      )}
      <RoutineList content={mine.content} exercises={withOwn(shared, state.exercises)} missing={mine.missing} />
      {shared.unknown > 0 && <p className="error">{t(shared.unknown === 1 ? "shared.unknown" : "shared.unknowns", { n: shared.unknown })}</p>}
      {(loaded || estimated || mine.missing.length > 0) && !props.ready && (
        <p className="muted">
          {loaded && `${t(gym ? "received.loadsGym" : "received.loads")} `}
          {estimated && `${t("received.estimated")} `}
          {mine.missing.length > 0 && t(mine.missing.length === 1 ? "received.missingOne" : "received.missing", { n: mine.missing.length })}
        </p>
      )}
      <div className="stays">
        <button className="primary big" onClick={() => open(`/routines/${take()}`)}>
          {t("received.add")}
        </button>
      </div>
      <div className="stack">
        {!LOCAL_BUILD && !props.ready && (
          <button className="big twoline" onClick={() => open(`/routines/${take(true)}`)}>
            {t("received.once")}
            <small>{t("received.onceHelp")}</small>
          </button>
        )}
        <button
          className="big"
          onClick={() => {
            const id = take();
            open(`/routines/${id}`);
            navigate(`/routines/${id}/edit`);
          }}
        >
          {t("received.edit")}
        </button>
        {assistant && (
          <button
            className="big"
            onClick={() => {
              const id = take();
              open(`/routines/${id}`);
              assistant(t("chat.aboutRoutine", { name: getState().routines.get(id)!.name }));
            }}
          >
            {t("received.assistant")}
          </button>
        )}
        {props.onDecline && (
          <button className={props.onTaken ? "big danger" : "big"} onClick={props.onDecline}>
            {t(props.onTaken ? "received.decline" : "received.no")}
          </button>
        )}
      </div>
    </Page>
  );
}

/** The button that leads to them, for who has no routine. */
export function ReadyEntry() {
  const t = useT();
  return (
    <button className="big" onClick={() => navigate("/ready")}>
      {t("ready.choose")}
    </button>
  );
}

/** Routines to start from: one for each kind of place, and nothing to answer. */
export function ReadyRoutines() {
  const { exercises } = useStore();
  const t = useT();
  return (
    <Page narrow title={t("ready.title")} back="/routines">
      <p>{t("ready.help")}</p>
      <div className="rows">
        {READY.map((id) => {
          const { content } = readyRoutine(id, exercises, t);
          return (
            <button key={id} className="row" onClick={() => navigate(`/ready/${id}`)}>
              <WorkoutIcon sets={plannedMuscles({ content }, exercises)} exercises={[]} />
              <span className="grow">
                <b>{t(`ready.${id}`)}</b>
                <small>{exerciseCount(t, { content })}</small>
              </span>
              <Icon name="next" size={20} />
            </button>
          );
        })}
      </div>
      <p className="muted">{t("ready.health")}</p>
    </Page>
  );
}

export function TakeReady(props: { id: ReadyId }) {
  const { exercises } = useStore();
  const t = useT();
  const shared = useMemo(() => readyRoutine(props.id, exercises, t), [props.id, exercises, t]);
  return <Take shared={shared} heading="received.by" ready={props.id} />;
}

/** Sent by a friend through the server. */
export function TakeReceived(props: { id: string }) {
  const t = useT();
  const { exercises } = useStore();
  const received = useReceived();
  // It stays on the page while it is being answered.
  const [found, setFound] = useState(() => received.find((r) => r.id === props.id));
  useEffect(() => setFound((f) => f ?? received.find((r) => r.id === props.id)), [received, props.id]);
  const shared = useMemo(() => found && cleanShared({ ...found.routine, from: found.from.name }, exercises), [found, exercises]);
  if (!found) return <Page title={t("received.title")} back="/">{<p className="muted">{t("received.gone")}</p>}</Page>;
  const decline = async () => {
    if (!(await ask({ text: t("received.declineConfirm", { name: found.from.name }), action: t("received.decline"), danger: true }))) return;
    answerReceived(found.id);
    navigate("/", { replace: true });
  };
  if (!shared) {
    return (
      <Page title={found.name} back="/">
        <p>{t("shared.unreadable")}</p>
        <button className="big danger" onClick={() => void decline()}>{t("received.decline")}</button>
      </Page>
    );
  }
  return <Take shared={shared} heading="received.from" onTaken={() => answerReceived(found.id)} onDecline={() => void decline()} />;
}

/** Undefined while it is being read, null when there is no routine in the link. */
function useLinked(data: string): Shared | null | undefined {
  const { exercises } = useStore();
  const [shared, setShared] = useState<Shared | null>();
  const ready = exercises.size > 0;
  useEffect(() => {
    if (!ready) return;
    let current = true;
    void unpack(data, exercises).then((s) => current && setShared(s));
    return () => void (current = false);
    // Read once: an exercise saved meanwhile must not start the page again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, ready]);
  return shared;
}

/** `copy`: taken from the page of a friend, who has not sent it. */
export function TakeLink(props: { data: string; copy: boolean }) {
  const t = useT();
  const shared = useLinked(props.data);
  if (shared) return <Take shared={shared} heading={props.copy ? "received.copying" : "received.by"} onDecline={() => navigate("/routines", { replace: true })} />;
  return (
    <Page title={t("received.title")} back="/routines">
      {shared === null && <p role="alert">{t("shared.unreadable")}</p>}
    </Page>
  );
}

/** For a link that came where it cannot be tapped, or that opens the browser and not the app. */
export function PasteLink() {
  const t = useT();
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // First: the last word of an answer may look like the data of a link.
    if (LOCAL_BUILD && takeAnswer(typed)) return;
    const data = dataOf(typed);
    if (data) navigate(`/routine/${inLetters(data)}`, { replace: true });
    else setWrong(true);
  };
  return (
    <Page narrow title={t("paste.title")} back="/routines">
      <p>{t("paste.help")}</p>
      <form className="stack" onSubmit={submit}>
        <textarea
          rows={3}
          value={typed}
          aria-label={t("paste.link")}
          placeholder={t("paste.link")}
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => {
            setTyped(e.target.value);
            setWrong(false);
          }}
        />
        <button className="primary big" disabled={typed.trim() === ""}>
          {t("paste.open")}
        </button>
      </form>
      {wrong && <p className="error" role="alert">{t("paste.wrong")}</p>}
      <p className="muted">{t("paste.qr")}</p>
    </Page>
  );
}

/** The link opened in a browser where nobody has begun, or on a phone: often the browser of a phone that has the app. */
export function RoutineForOthers(props: { data: string; onHere: () => void }) {
  const state = useStore();
  const t = useT();
  const shared = useLinked(props.data);
  const [failed, setFailed] = useState(false);
  useEffect(() => void readCatalog().catch(() => setFailed(true)), []);
  const platform = platformOf(navigator.userAgent, navigator.maxTouchPoints);
  const phone = inPhoneBrowser();
  let content: ReactNode = null;
  if (failed && state.exercises.size === 0) content = <p className="error" role="alert">{t("setup.offline")}</p>;
  else if (shared === null) content = <p role="alert">{t("shared.unreadable")}</p>;
  else if (shared) {
    content = (
      <>
        <h2>{shared.name}</h2>
        {shared.from && <p>{t("received.by", { name: shared.from })}</p>}
        <RoutineList content={shared.content} exercises={withOwn(shared, state.exercises)} />
        {shared.unknown > 0 && <p className="error">{t(shared.unknown === 1 ? "shared.unknown" : "shared.unknowns", { n: shared.unknown })}</p>}
        <div className="stack">
          {phone && (
            <button className="primary big" onClick={() => location.assign(routineLink(platform, inLetters(props.data)))}>
              {t("open.app")}
            </button>
          )}
          {phone && platform === "ios" && <p className="muted">{t("open.iphone")}</p>}
          <button className={phone ? "big" : "primary big"} onClick={props.onHere}>
            {t(host() ? "received.add" : "open.browser")}
          </button>
          {!host() && <p className="muted">{t("open.browserHelp")}</p>}
        </div>
      </>
    );
  }
  return (
    <main className="setup read">
      <h1>{t("app.name")}</h1>
      {content}
    </main>
  );
}

/** A routine from a workout of the past, with the loads of that day or with those for today. */
export function FromWorkout(props: { id: string }) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const w = state.workouts.get(props.id);
  const [today, setToday] = useState(true);
  const shared = useMemo(() => w && fromWorkout(w, state.exercises), [w, state.exercises]);
  const mine = useMemo(() => shared && fit(shared, state), [shared, state]);
  if (!w || !shared || !mine) return <Page title={t("nav.history")} back="/history">{null}</Page>;
  const content = today ? mine.content : shared.content;
  const loaded = shared.content.exercises.some((e) => e.sets.some((s) => s.load_kg != null));
  return (
    <Page narrow title={t("past.title")} back={`/history/${w.id}`}>
      <p className="muted">{t("past.help", { name: w.name, day: day(w.started_at, locale, w.time_zone) })}</p>
      {loaded && (
        <div role="radiogroup" className="choices" aria-label={t("past.loads")}>
          <h2>{t("past.loads")}</h2>
          {([true, false] as const).map((v) => (
            <label key={String(v)} className="check top">
              <input type="radio" name="loads" checked={today === v} onChange={() => setToday(v)} />
              <span>
                {t(v ? "past.today" : "past.then")}
                <small className="muted">{t(v ? "past.todayHelp" : "past.thenHelp")}</small>
              </span>
            </label>
          ))}
        </div>
      )}
      <RoutineList content={content} exercises={state.exercises} />
      {shared.unknown > 0 && <p className="error">{t(shared.unknown === 1 ? "shared.unknown" : "shared.unknowns", { n: shared.unknown })}</p>}
      <div className="stays">
        <button className="primary big" onClick={() => navigate(`/routines/${keepIt(shared, content, { once: false, received: false })}`, { replace: true })}>
          {t("past.create")}
        </button>
      </div>
    </Page>
  );
}
