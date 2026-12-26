// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect } from "react";
import { host } from "./lib/host";
import { Icon, navigate, useLocale, useRoute, useScrollPlace, useStore, useT } from "./ui";
import { CardioDetail } from "./views/Cardio";
import { CoachPage } from "./views/Coach";
import { GymEdit } from "./views/GymEdit";
import { Health } from "./views/Health";
import { HeartPage } from "./views/Heart";
import { History, WorkoutDetail } from "./views/History";
import { Home } from "./views/Home";
import { More } from "./views/More";
import { ExerciseProgress, Progress } from "./views/Progress";
import { Questions } from "./views/Questions";
import { RoutineEdit } from "./views/RoutineEdit";
import { Routines } from "./views/Routines";
import { Devices } from "./views/Devices";
import { Pair, Setup, Welcome } from "./views/Setup";
import { RestBar } from "./views/Rest";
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

  useScrollPlace(route.join("/"));

  const signedIn = state.ready && state.token !== null;
  useEffect(() => {
    if (signedIn) host()?.ownTabs?.();
  }, [signedIn]);

  if (!state.ready) return null;
  const [section = "", id] = route;
  const connected = state.token !== null && state.sync.status !== "unauthorized";
  if (section === "pair" && id) return <Pair code={id} connected={connected} />;
  if (!connected) return <Setup />;
  if (section === "welcome") return <Welcome />;

  const tab = section === "cardio" ? "history" : section === "exercise" ? "progress" : section;
  let view;
  if (section === "workout") view = <WorkoutLive />;
  else if (section === "routines" && id) view = <RoutineEdit id={id} />;
  else if (section === "routines") view = <Routines />;
  else if (section === "progress" && id === "health") view = <Health />;
  else if (section === "progress" && id === "heart") view = <HeartPage />;
  else if (section === "progress") view = <Progress />;
  else if (section === "cardio" && id) view = <CardioDetail id={id} />;
  else if (section === "exercise" && id) view = <ExerciseProgress id={id} />;
  else if (section === "history" && id) view = <WorkoutDetail id={id} />;
  else if (section === "history") view = <History />;
  else if (section === "more" && id === "gym") view = <GymEdit id={route[2]} />;
  else if (section === "more" && id === "coach") view = <CoachPage />;
  else if (section === "more" && id === "devices") view = <Devices />;
  else if (section === "more") view = <More />;
  else view = <Home />;

  return (
    <div className="app">
      {view}
      <Questions />
      <RestBar hidden={section === "workout" || section === ""} />
      <nav className={section === "workout" ? "tabs live" : "tabs"}>
          {TABS.map(([path, label, icon]) => (
            <button key={path} className={tab === path ? "on" : ""} aria-current={tab === path ? "page" : undefined} onClick={() => navigate(`/${path}`)}>
              <Icon name={icon} />
              {t(label)}
            </button>
          ))}
          <button className={tab === "more" ? "wide-only on" : "wide-only"} aria-current={tab === "more" ? "page" : undefined} onClick={() => navigate("/more")}>
            <Icon name="settings" />
            {t("more.title")}
          </button>
      </nav>
    </div>
  );
}
