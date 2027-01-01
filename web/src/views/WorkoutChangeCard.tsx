// SPDX-License-Identifier: AGPL-3.0-or-later
// A change to a workout that the assistant wrote (docs/assistant.md, "A workout"): shown on the workout as it is now, and
// applied here, because the one in progress is only on this device.

import { useEffect, useRef, useState } from "react";
import { ApiFailure } from "../lib/api";
import type { WorkoutDone } from "../lib/chat";
import { clock } from "../lib/format";
import { loggedName } from "../lib/search";
import { getState, save } from "../lib/store";
import type { Workout, WorkoutExercise, WorkoutSet } from "../lib/types";
import { applyChange, difference, newNext, newOrder, type ExerciseLines, type SetLine, type WorkoutChange } from "../lib/workoutchange";
import { runningSet } from "../lib/workout";
import { Groups, GroupTag, Icon, navigate, useNameLocale, useStore, useT, useUnits } from "../ui";
import { setText } from "./setText";

/** What was chosen here, so that it stays chosen when the server could not be told. */
const chosen = new Map<string, boolean>();

type Store = ReturnType<typeof getState>;

/** The workout, if it is here: the one in progress, or a finished one. */
function workoutOf(state: Store, id: string): Workout | undefined {
  const w = state.workouts.get(id);
  return w && !w.deleted_at && (w.ended_at || state.activeWorkoutId === id) ? w : undefined;
}

const applied = (state: Store, w: Workout, change: WorkoutChange, askedAt: string | null) =>
  applyChange(w, change, state.exercises, state.profile.default_rest_s, Date.now(), state.reopened?.id === w.id ? null : askedAt);

export function WorkoutChangeCard(props: { done: WorkoutDone; /** When the person wrote the message it answers. */ askedAt: string | null; decide: (id: string, approve: boolean) => Promise<void>; reload: () => void; /** Over the page of the workout: called once the person has chosen. */ onChosen?: (approve: boolean) => void; /** Something newer waits: this one can only be read. */ old?: boolean }) {
  const t = useT();
  const u = useUnits();
  const naming = useNameLocale();
  const state = useStore();
  const { done } = props;
  const [decided, setDecided] = useState(chosen.get(done.id));
  const row = useRef<HTMLButtonElement & HTMLDivElement>(null);
  const pressed = useRef(false);
  // The button that was pressed is gone: the focus goes to what took its place.
  useEffect(() => {
    if (pressed.current) row.current?.focus({ preventScroll: true });
  }, [decided]);
  const w = workoutOf(state, done.workout_id);
  const pending = done.status === "pending" && done.change !== undefined;
  // The server did not hear of the choice: it is told again.
  useEffect(() => {
    if (pending && decided !== undefined) void props.decide(done.id, decided).then(props.reload, () => undefined);
  }, [pending]);
  if (!pending || decided !== undefined) {
    const approved = decided ?? done.status === "approved";
    const said = (
      <span className="grow">
        <small>{t(approved ? "chat.workoutChange.approved" : "chat.workoutChange.dismissed")}</small>
        <b>{w?.name ?? done.name}</b>
      </span>
    );
    if (!w) return <div ref={row} tabIndex={-1} className="row note-saved">{said}</div>;
    return (
      <button ref={row} className="row note-saved" onClick={() => navigate(w.ended_at ? `/history/${w.id}` : "/workout")}>
        {said}
        <Icon name="next" size={20} />
      </button>
    );
  }
  const change = done.change!;
  const decide = (approve: boolean) => {
    if (approve) {
      // The watch may have ticked a set since the card was drawn.
      const now = getState();
      const here = workoutOf(now, done.workout_id);
      if (!here || runningSet(here)) return;
      save("workout", applied(now, here, change, props.askedAt), { local: !here.ended_at });
      // Back to the set to do, with the change in sight.
      if (!here.ended_at && !props.onChosen) navigate("/workout", { replace: true });
    }
    if (props.onChosen) {
      void props.decide(done.id, approve);
      return props.onChosen(approve);
    }
    pressed.current = true;
    chosen.set(done.id, approve);
    setDecided(approve);
    void props.decide(done.id, approve).then(props.reload, (e) => {
      if (e instanceof ApiFailure && e.status !== null) props.reload();
    });
  };
  const after = w && applied(state, w, change, props.askedAt);
  const flips = (s: WorkoutSet) => {
    const find = (x: Workout | undefined) => x?.exercises.flatMap((e) => e.sets).find((y) => y.id === s.id);
    return !w?.ended_at && find(w)?.completed !== find(after)?.completed;
  };
  const text = (s: WorkoutSet, e: WorkoutExercise) =>
    [
      setText(s, u, t, state.exercises.get(e.exercise.id)),
      (s.set_type === "drop" || s.set_type === "failure") && t(`set.${s.set_type}`).toLowerCase(),
      s.rir != null && `RIR ${s.rir}`,
      flips(s) && (s.completed ? t("chat.workoutChange.done") : after?.exercises.some((x) => x.sets.includes(s)) && t("chat.workoutChange.toDo")),
    ]
      .filter(Boolean)
      .join(", ");
  const lines = w && after ? difference(w, after, text) : [];
  const order = w && after ? newOrder(w, after) : null;
  const next = w && after ? newNext(w, after) : null;
  const restText = (s: number | null) => (s === null ? null : s === 0 ? t("chat.workoutChange.noRest") : clock(s));
  const nothing = lines.length === 0 && !order && !next;
  const nameOf = (e: WorkoutExercise) => loggedName(e.exercise, state.exercises, naming);
  // Its time would be lost with a set that goes away or is no longer the next one.
  const holding = w !== undefined && runningSet(w) !== null;
  return (
    <section className={props.onChosen ? "for-today" : "panel"}>
      {!props.onChosen && (
        <>
          <b>{w?.name ?? done.name}</b>
          <small className="muted">{t("chat.workoutChange.title")}</small>
        </>
      )}
      {!w && <p>{t("chat.workoutChange.away")}</p>}
      {w && nothing && <p className="muted">{t("chat.workoutChange.nothing")}</p>}
      <div className="changes">
        {lines.map((e) => (
          <div key={e.exercise.id}>
            <b>{nameOf(e.exercise)}</b>
            {e.is !== "there" && <small className="muted"> · {t(e.is === "new" ? "chat.workoutChange.new" : "chat.workoutChange.gone")}</small>}
            <ul className="plain">
              {e.sets.map((s) => (
                <Line key={`${s.warmup}${s.numbers[0]}${s.after === null}`} line={s} is={e.is} />
              ))}
              {e.rest && (
                <li>
                  {t("workout.rest")}: <Values before={restText(e.rest.before)} after={restText(e.rest.after)} />
                </li>
              )}
              {e.warmupRest && (
                <li>
                  {t("workout.rest")} {t("workout.restWarmups")}: <Values before={restText(e.warmupRest.before)} after={restText(e.warmupRest.after)} />
                </li>
              )}
              {e.note && (
                <li>
                  {t("workout.noteSession")}: <Values before={e.note.before} after={e.note.after ?? t("chat.workoutChange.removed")} />
                </li>
              )}
            </ul>
          </div>
        ))}
        {order && (
          <div className="line">
            <b>{t("chat.workoutChange.order")}</b>
            {order.regrouped && <p className="muted">{t("changes.regrouped")}</p>}
            <ul className="summary">
              <Groups items={order.exercises} as="li" keyOf={(e) => e.id}>
                {(e, tag) => (tag ? <p key={e.id}><GroupTag tag={tag} />{nameOf(e)}</p> : <li key={e.id}>{nameOf(e)}</li>)}
              </Groups>
            </ul>
          </div>
        )}
        {next && (
          <p className={order ? undefined : "line"}>
            <b>{t("chat.workoutChange.next")}</b>
            <br />
            {nameOf(next)}
          </p>
        )}
      </div>
      {w && change.note && !nothing && (
        <p>
          <small className="muted">{t("chat.workoutChange.note")}</small>
          <br />
          {change.note}
        </p>
      )}
      {w && !w.ended_at && <small className="muted">{t("chat.workoutChange.only")}</small>}
      {holding && <p>{t("chat.workoutChange.holding")}</p>}
      <div className="tools">
        <button className="primary" disabled={nothing || holding || props.old} onClick={() => decide(true)}>
          {t("chat.workoutChange.approve")}
        </button>
        <button disabled={props.old} onClick={() => decide(false)}>{t("routines.reject")}</button>
      </div>
    </section>
  );
}

function Line(props: { line: SetLine; is: ExerciseLines["is"] }) {
  const t = useT();
  const { numbers, warmup, before, after } = props.line;
  const n = numbers.length > 2 ? `${numbers[0]}–${numbers.at(-1)}` : numbers.join(", ");
  return (
    <li>
      {t(warmup ? "chat.workoutChange.warmup" : numbers.length > 1 ? "chat.workoutChange.sets" : "chat.workoutChange.set", { n })}:{" "}
      <Values before={before} after={after ?? (props.is === "there" ? t("chat.workoutChange.removed") : null)} />
    </li>
  );
}

function Values(props: { before: string | null; after: string | null }) {
  const t = useT();
  const { before, after } = props;
  return (
    <>
      {before !== null && (
        <>
          <span className="sr-only">{t("chat.gymChange.before")}</span>
          <s>{before}</s>
        </>
      )}
      {before !== null && after !== null && <span aria-hidden="true"> → </span>}
      {after !== null && (
        <>
          {before !== null && <span className="sr-only">{t("chat.gymChange.now")}</span>}
          {after}
        </>
      )}
    </>
  );
}
