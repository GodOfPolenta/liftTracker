// SPDX-License-Identifier: AGPL-3.0-or-later
// A routine to read, with what can be done with it (docs/design.md, "Routine"). Changing it is a page of its own.
import { useState } from "react";
import { capital } from "../lib/format";
import { nowIso } from "../lib/ids";
import { LOCAL_BUILD } from "../lib/local";
import { other } from "../lib/other";
import { weekdaysOf } from "../lib/plan";
import { ask } from "../lib/question";
import { exerciseName } from "../lib/search";
import { pack, toShare, toWeigh, wasDone } from "../lib/shared";
import { activeWorkout, getState, leaveOther, save } from "../lib/store";
import type { Routine, RoutineContent } from "../lib/types";
import { navigate, Page, useNameLocale, useStore, useT } from "../ui";
import { AskAbout } from "./Chat";
import { begin } from "./Home";
import { NextLoads } from "./NextLoads";
import { RoutineVersions, useDays } from "./RoutineChanges";
import { RoutineList } from "./RoutineList";

const FRESH_MS = 10_000;
const INVITED_MS = 14 * 86_400_000;

/** "Received from Ann", for a routine that someone else gave; with it her message and invitation, while they may matter. */
function From(props: { routine: Routine }) {
  const t = useT();
  const { received, revision } = props.routine;
  const [added] = useState(() => received !== undefined && Date.now() - Date.parse(received.at) < FRESH_MS);
  if (!received) return null;
  const changed = received.changed || (revision ?? 1) > 1;
  const { from: name, gym, message } = received;
  const recent = Date.now() - Date.parse(received.at) < INVITED_MS;
  return (
    <>
      <div role="status">{added && <p className="sent">{t("received.added")}</p>}</div>
      <p className="muted">{name ? t(changed ? "routine.fromChanged" : "routine.from", { name }) : t(changed ? "routine.fromLinkChanged" : "routine.fromLink")}</p>
      {recent && (gym || message) && (
        <section className="panel">
          {gym && <p>{t("received.gym", { gym })}</p>}
          {message && <p className="written">{message}</p>}
        </section>
      )}
    </>
  );
}

export function RoutinePage(props: { routine: Routine }) {
  const state = useStore();
  const t = useT();
  const naming = useNameLocale();
  const daysText = useDays();
  const { routine } = props;
  const { content } = routine;
  const active = activeWorkout(state);
  const seen = other();
  const days = weekdaysOf(content);
  const missing = routine.received && !seen ? toWeigh(content, state.exercises, state.workouts.values()) : [];
  const shown: RoutineContent = { ...content, exercises: content.exercises.map((e) => (e.estimated && wasDone(e.exercise_id, state.workouts.values()) ? { ...e, estimated: false } : e)) };
  const names = missing.map((id) => exerciseName(state.exercises.get(id)!, naming)).join(", ");
  const restore = (next: RoutineContent) => save("routine", { ...routine, content: next, comment: null, updated_at: nowIso() });
  return (
    <Page narrow title={routine.name} back="/routines">
      {!seen && active && (
        <section className="panel">
          <p>{active.routine_id === routine.id ? t("routine.running") : t("routine.otherRunning", { name: active.name })}</p>
          <button className="primary" onClick={() => navigate("/workout")}>
            {t(state.reopened?.id === active.id ? "home.resumeCorrecting" : "home.resume")}
          </button>
        </section>
      )}
      <From routine={routine} />
      {content.once && <p className="muted">{t("routine.onceNote")}</p>}
      {days.length > 0 && <p className="muted">{`${t("changes.days")}: ${capital(daysText(days))}`}</p>}
      {content.exercises.length === 0 && <p className="muted">{t("routine.empty")}</p>}
      {!active && <NextLoads routine={routine} />}
      <RoutineList content={shown} exercises={state.exercises} missing={missing} />
      {missing.length > 0 && (
        <section className="stack">
          <p>{t(missing.length === 1 ? "routine.missingOne" : "routine.missing", { n: missing.length })}</p>
          <AskAbout label={t("routine.estimate")} words={t("chat.estimate", { name: routine.name, exercises: names })} />
        </section>
      )}
      {!active && !seen && content.exercises.length > 0 && (
        <div className="stays">
          <button className="primary big" onClick={() => begin(routine, routine.name)}>
            {t("routine.start")}
          </button>
        </div>
      )}
      <div className="stack">
        <button className="big" onClick={() => navigate(`/routines/${routine.id}/edit`)}>
          {t("routine.edit")}
        </button>
        {!seen && content.exercises.length > 0 && (
          <button className="big" onClick={() => navigate(`/routines/${routine.id}/share`)}>
            {t("share.title")}
          </button>
        )}
        <AskAbout words={t("chat.aboutRoutine", { name: routine.name })} />
      </div>
      {!LOCAL_BUILD && routine.revision !== undefined && routine.revision > 1 && <RoutineVersions id={routine.id} current={routine.revision} content={content} onRestore={restore} />}
      <button
        className="big danger"
        onClick={async () => {
          if (!(await ask({ text: t("routine.deleteConfirm"), action: t("routine.delete"), danger: true }))) return;
          const now = nowIso();
          save("routine", { ...(getState().routines.get(routine.id) ?? routine), updated_at: now, deleted_at: now });
          navigate("/routines", { replace: true });
        }}
      >
        {t("routine.delete")}
      </button>
    </Page>
  );
}

/** The routine of a friend: to look at, or to take a copy of among one's own. */
export function RoutineOnly(props: { id: string }) {
  const { routines, exercises } = useStore();
  const t = useT();
  const [failed, setFailed] = useState(false);
  const routine = routines.get(props.id);
  const seen = other();
  // The page starts again as oneself, and the routine goes along in the address, as in a link.
  const copy = () =>
    pack(toShare(routine!, exercises, true), seen!.name).then(
      (p) => leaveOther(`${p.link.slice(p.link.indexOf("#") + 1)}/copy`),
      () => setFailed(true),
    );
  return (
    <Page narrow title={routine?.name ?? ""} back="/routines">
      {routine && (
        <>
          <RoutineList content={routine.content} exercises={exercises} />
          {seen && routine.content.exercises.length > 0 && (
            <div className="stays">
              <button className="primary big" onClick={() => void copy()}>
                {t("shared.copy")}
              </button>
            </div>
          )}
          {failed && <p className="error" role="alert">{t("setup.failed")}</p>}
        </>
      )}
    </Page>
  );
}

