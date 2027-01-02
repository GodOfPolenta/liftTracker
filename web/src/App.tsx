// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { askingCoaches, readAround, useAround, useHasPeople } from "./lib/around";
import { host } from "./lib/host";
import { LOCAL_BUILD } from "./lib/local";
import { other } from "./lib/other";
import { inPhoneBrowser } from "./lib/pairing";
import { useReceived } from "./lib/received";
import { getState, leaveOther, sync, unsent } from "./lib/store";
import { ask } from "./lib/question";
import { forgetTabs, Icon, navigate, openedTab, openTab, useLocale, useArrival, useRoute, useScrollPlace, useStore, useT } from "./ui";
import { CardioDetail } from "./views/Cardio";
import { Assistant } from "./views/Assistant";
import { Chat } from "./views/Chat";
import { InviteForOthers, InvitePage, MyCoach, TakeInvite } from "./views/CoachInvite";
import { Connect } from "./views/Connect";
import { Copy } from "./views/Copy";
import { CoachPage } from "./views/Coach";
import { Feedback } from "./views/Feedback";
import { GymForOthers, TakeGym } from "./views/GymCode";
import { GymPage } from "./views/GymEdit";
import { Health } from "./views/Health";
import { HeartPage } from "./views/Heart";
import { History, WorkoutDetail } from "./views/History";
import { Home } from "./views/Home";
import { About, Data, Look, More, Pictures, Training } from "./views/More";
import { PeoplePage } from "./views/People";
import { ExerciseProgress, Progress } from "./views/Progress";
import { Questions } from "./views/Questions";
import { RoutineEdit } from "./views/RoutineEdit";
import { RoutineOnly, RoutinePage } from "./views/RoutinePage";
import { RoutineQr, ShareRoutine } from "./views/ShareRoutine";
import { OwnAi, OwnAiAnswer } from "./views/OwnAi";
import { InvitationPage, MakeInvitation } from "./views/Invitations";
import { JoinNew, JoinSigned } from "./views/Join";
import { isReady } from "./lib/ready";
import { FromWorkout, PasteLink, RoutineForOthers, ReadyRoutines, TakeLink, TakeReady, TakeReceived } from "./views/TakeRoutine";
import { Routines } from "./views/Routines";
import { Devices } from "./views/Devices";
import { Begin, Pair, Setup, Unreadable, Welcome } from "./views/Setup";
import { RestBar } from "./views/Rest";
import { Together } from "./views/Together";
import { WorkoutLive } from "./views/WorkoutLive";

const TABS = [
  ["", "nav.train", "train"],
  ["routines", "nav.routines", "routines"],
  ["history", "nav.history", "history"],
  ["progress", "nav.progress", "progress"],
] as const;

export function App() {
  const state = useStore();
  const route = useRoute();
  const locale = useLocale();
  const t = useT();
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // The same page may be open in two tabs, each scrolled its own way.
  const where = `${openedTab()} ${route.join("/")}`;
  useScrollPlace(where);
  useArrival(where);

  const signedIn = state.ready && state.token !== null;
  useEffect(() => {
    if (!signedIn) forgetTabs();
  }, [signedIn]);
  useEffect(() => {
    if (signedIn) host()?.ownTabs?.();
  }, [signedIn]);

  // The choice of who holds the phone: `host` gives no such method on someone else's pages.
  const units = state.profile.unit_system ?? "metric";
  useEffect(() => {
    if (signedIn) host()?.units?.(units);
  }, [signedIn, units]);

  const beep = state.profile.rest_beep_phone ? "yes" : "";
  useEffect(() => {
    if (signedIn) host()?.restBeep?.(beep);
  }, [signedIn, beep]);

  const waiting = unsent(state);
  useEffect(() => {
    if (state.ready && !state.unreadable) host()?.unsent?.(waiting);
  }, [state.ready, state.unreadable, waiting]);

  const [section = "", id] = route;
  // Asked at the start, and again on the home page: a coach may have come meanwhile.
  const home = section === "";
  useEffect(() => {
    if (!signedIn) return;
    void readAround();
    const again = () => document.visibilityState === "visible" && void readAround();
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, [signedIn, home]);
  const hasPeople = useHasPeople(state.me?.id);
  const asked = askingCoaches(useAround().around).length > 0;
  const received = useReceived().length > 0;
  const [here, setHere] = useState(false);
  // The link the page was opened with. On a phone whose browser was already in use too, the app comes first.
  const [arrived] = useState(section === "routine" ? id : undefined);

  if (!state.ready) return null;
  const connected = state.token !== null && state.sync.status !== "unauthorized";
  if (LOCAL_BUILD && state.unreadable) return <Unreadable />;
  if (LOCAL_BUILD && section === "routine" && id && !here && (!connected || (id === arrived && inPhoneBrowser()))) return <RoutineForOthers key={id} data={id} onHere={() => setHere(true)} />;
  if (LOCAL_BUILD && !connected) return <><Begin /><Questions /></>;
  if (section === "pair" && id) return <Pair code={id} connected={connected} />;
  if (section === "join" && id && !connected) return <><JoinNew key={id} secret={id} /><Questions /></>;
  if (section === "gym" && id && !connected) return <GymForOthers code={id} />;
  if (section === "coach" && id && !connected && !here) return <InviteForOthers data={id} onHere={() => setHere(true)} />;
  const connecting = section === "connect" && id;
  if (!connected) return <Setup forAssistant={Boolean(connecting)} />;
  if (connecting) return <Connect id={id} />;
  if (section === "welcome") return <Welcome />;

  const seen = other();
  // Where friends and coach were before they had a tab: links and older pages still lead there.
  const people = section === "people" || section === "coach" || (section === "more" && (id === "groups" || id === "copy"));
  // Someone else's pages have no home: the routines are in its place.
  const tab = seen && openedTab() === "" ? "routines" : openedTab();
  let view;
  // Someone else's pages have nothing to train with and nothing to set up.
  if (seen && ["", "workout", "more", "assistant", "gym", "people", "coach", "received", "routine", "ready"].includes(section)) view = <Routines />;
  else if (section === "workout") view = <WorkoutLive />;
  else if (section === "assistant") view = <Chat />;
  else if (people) {
    if (section === "coach" && id) view = <TakeInvite key={id} data={id} />;
    else if (id === "copy") view = <Copy />;
    else if (id === "invite") view = <InvitePage />;
    else if (id === "code") view = <TakeInvite />;
    else if (id === "coach" && route[2]) view = <MyCoach id={route[2]} />;
    else view = <Together />;
  }
  else if (section === "routines" && id && seen?.level === "friend") view = <RoutineOnly id={id} />;
  else if (section === "routines" && id) {
    const routine = state.routines.get(id);
    // Deleted while it was open in another tab: the editor would bring it back.
    if (routine?.deleted_at) view = <Routines />;
    else if (!routine || route[2] === "edit") view = <RoutineEdit key={id} id={id} />;
    else if (route[2] === "share" && !seen) view = <ShareRoutine key={id} routine={routine} />;
    else if (route[2] === "qr" && !seen) view = <RoutineQr key={id} routine={routine} />;
    else view = <RoutinePage key={id} routine={routine} />;
  }
  else if (section === "routine") view = id ? <TakeLink key={id} data={id} copy={route[2] === "copy"} /> : <PasteLink />;
  else if (section === "ready") view = isReady(id) ? <TakeReady key={id} id={id} /> : <ReadyRoutines />;
  else if (LOCAL_BUILD && section === "ownai") view = id === "answer" ? <OwnAiAnswer /> : <OwnAi key={id} paste={id === "paste"} />;
  else if (section === "received" && id) view = <TakeReceived key={id} id={id} />;
  else if (section === "routines") view = <Routines />;
  else if (section === "progress" && id === "health") view = <Health />;
  else if (section === "progress" && id === "heart") view = <HeartPage />;
  else if (section === "progress") view = <Progress />;
  else if (section === "cardio" && id) view = <CardioDetail id={id} />;
  else if (section === "exercise" && id) view = <ExerciseProgress id={id} />;
  else if (section === "history" && id && route[2] === "routine" && !seen) view = <FromWorkout id={id} />;
  else if (section === "history" && id) view = <WorkoutDetail id={id} />;
  else if (section === "history") view = <History />;
  else if (section === "join" && id) view = <JoinSigned key={id} data={id} />;
  else if (section === "gym" && id) view = <TakeGym key={id} code={id} />;
  else if (section === "more" && id === "gym-code") view = <TakeGym />;
  else if (section === "more" && id === "gym") view = <GymPage key={route[2]} id={route[2]} />;
  else if (section === "more" && id === "coach") view = <CoachPage />;
  else if (section === "more" && id === "training") view = <Training />;
  else if (section === "more" && id === "about") view = <About />;
  else if (section === "more" && id === "look") view = <Look />;
  else if (section === "more" && id === "pictures") view = <Pictures />;
  else if (section === "more" && (id === "data" || id === "import")) view = <Data at={id} />;
  else if (section === "more" && id === "feedback") view = <Feedback />;
  else if (section === "more" && id === "assistant") view = <Assistant />;
  else if (section === "more" && id === "devices") view = <Devices />;
  else if (section === "more" && id === "people" && route[2] === "invite") view = route[3] ? <InvitationPage key={route[3]} id={route[3]} /> : <MakeInvitation />;
  else if (section === "more" && id === "people") view = <PeoplePage />;
  else if (section === "more") view = <More />;
  else view = <Home />;

  return (
    <div className="app">
      {seen && <OtherBar name={seen.name} />}
      {LOCAL_BUILD && state.sync.status === "error" && (
        <p className="error" role="alert">
          {t("local.notSaved")}
        </p>
      )}
      {view}
      <Questions />
      <RestBar hidden={section === "workout"} onlyRunning={section === ""} />
      <nav className={section === "workout" && !seen ? "tabs live" : seen ? "tabs three" : hasPeople ? "tabs five" : "tabs"}>
          {TABS.filter(([path]) => path !== "" || !seen).map(([path, label, icon]) => (
            <button key={path} className={tab === path ? "on" : ""} aria-current={tab === path ? "page" : undefined} onClick={() => openTab(`/${path}`)}>
              <Icon name={icon} />
              {t(label)}
            </button>
          ))}
          {!seen && hasPeople && (
            <button className={tab === "people" ? "on" : ""} aria-current={tab === "people" ? "page" : undefined} onClick={() => openTab("/people")}>
              <span className={asked || received ? "marked" : undefined}>
                <Icon name="people" />
              </span>
              {t("nav.people")}
              {asked && <span className="sr-only">{t("nav.peopleAsked")}</span>}
              {received && <span className="sr-only">{t("nav.peopleReceived")}</span>}
            </button>
          )}
          {!seen && <button className={tab === "more" ? "wide-only on" : "wide-only"} aria-current={tab === "more" ? "page" : undefined} onClick={() => openTab("/more")}>
            <Icon name="settings" />
            {t("more.title")}
          </button>}
      </nav>
    </div>
  );
}

/** Always in sight while the pages show someone else. */
async function toOneself(t: ReturnType<typeof useT>, path?: string): Promise<void> {
  // The page may still hold a routine being written: it is saved when the page is left.
  navigate("/routines");
  await new Promise((done) => setTimeout(done, 50));
  await sync();
  const waiting = getState().pending.size + getState().failed.size;
  if (waiting > 0 && !(await ask({ text: t("other.unsent"), action: t("other.leave"), danger: true }))) return;
  await leaveOther(path);
}

function OtherBar(props: { name: string }) {
  const t = useT();
  // The link of a routine or of a coach opened while looking at someone: it is for oneself.
  const [section, id] = useRoute();
  useEffect(() => {
    if ((section === "routine" || section === "coach") && id) void toOneself(t, `/${section}/${id}`);
  }, [section, id]);
  return (
    <div className="otherbar" role="status">
      <span className="grow">{t("other.of", { name: props.name })}</span>
      <button onClick={() => void toOneself(t)}>{t("other.leave")}</button>
    </div>
  );
}
