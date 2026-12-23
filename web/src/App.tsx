// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect } from "react";
import { navigate, useLocale, useRoute, useStore, useT } from "./ui";
import { CardioDetail, CardioList } from "./views/Cardio";
import { GymEdit } from "./views/GymEdit";
import { HeartPage } from "./views/Heart";
import { History, WorkoutDetail } from "./views/History";
import { Home } from "./views/Home";
import { More } from "./views/More";
import { ExerciseProgress, Weeks } from "./views/Progress";
import { RoutineEdit } from "./views/RoutineEdit";
import { Routines } from "./views/Routines";
import { Setup } from "./views/Setup";
import { WorkoutLive } from "./views/WorkoutLive";

const TABS = [
  ["", "nav.train"],
  ["routines", "nav.routines"],
  ["history", "nav.history"],
  ["more", "nav.more"],
] as const;

export function App() {
  const state = useStore();
  const route = useRoute();
  const locale = useLocale();
  const t = useT();
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  if (!state.ready) return null;
  if (!state.token || state.sync.status === "unauthorized") return <Setup />;

  const [section = "", id] = route;
  let view;
  if (section === "workout") view = <WorkoutLive />;
  else if (section === "routines" && id) view = <RoutineEdit id={id} />;
  else if (section === "routines") view = <Routines />;
  else if (section === "history" && id === "weeks") view = <Weeks />;
  else if (section === "history" && id === "cardio") view = <CardioList />;
  else if (section === "history" && id === "heart") view = <HeartPage />;
  else if (section === "cardio" && id) view = <CardioDetail id={id} />;
  else if (section === "exercise" && id) view = <ExerciseProgress id={id} />;
  else if (section === "history" && id) view = <WorkoutDetail id={id} />;
  else if (section === "history") view = <History />;
  else if (section === "more" && id === "gym") view = <GymEdit id={route[2]} />;
  else if (section === "more") view = <More />;
  else view = <Home />;

  return (
    <div className="app">
      {view}
      {section !== "workout" && (
        <nav className="tabs">
          {TABS.map(([path, label]) => (
            <button key={path} className={section === path ? "on" : ""} onClick={() => navigate(`/${path}`)}>
              {t(label)}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
