// SPDX-License-Identifier: AGPL-3.0-or-later
// A change to the workout in progress that a connected assistant wrote (docs/api.md, "Workout in progress"): one line over
// the bar of the workout, and the change over the page when the person wants to see it.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { decideChange, onWaitingChange, type WaitingChange, waitingChange } from "../lib/live";
import type { Workout } from "../lib/types";
import { Icon, useFocusBack, useT } from "../ui";
import { WorkoutChangeCard } from "./WorkoutChangeCard";

export function ProposedChange(props: { workout: Workout; /** The sheet closes over the bar: the second tap of a double tap must not tick a set. */ onChosen: () => void }) {
  const t = useT();
  const waiting = useSyncExternalStore(onWaitingChange, waitingChange);
  const [seen, setSeen] = useState<WaitingChange | null>(null);
  const [applied, setApplied] = useState(false);
  useEffect(() => {
    if (!applied) return;
    const timer = setTimeout(() => setApplied(false), 5000);
    return () => clearTimeout(timer);
  }, [applied]);
  const change = waiting?.workout_id === props.workout.id ? waiting : null;
  return (
    <>
      {/* Always there, so that a screen reader says what comes into it. */}
      <div className="proposed" role="status">
        {applied && <span className="sr-only">{t("chat.workoutChange.approved")}</span>}
        {change && (
          <button onClick={() => setSeen(change)}>
            <Icon name="chat" size={20} />
            <span className="grow">{t("chat.workoutChange.waiting")}</span>
            <b>{t("chat.workoutChange.see")}</b>
          </button>
        )}
      </div>
      {seen && (
        <Sheet
          change={seen}
          newer={change && change.id !== seen.id ? () => setSeen(change) : null}
          name={props.workout.name}
          onChosen={(approve) => {
            props.onChosen();
            setApplied(approve);
          }}
          onClosed={() => {
            props.onChosen();
            setSeen(null);
          }}
        />
      )}
    </>
  );
}

function Sheet(props: { change: WaitingChange; /** Shows the one that took its place: never by itself, under the finger. */ newer: (() => void) | null; name: string; onChosen: (approve: boolean) => void; onClosed: () => void }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const onClosed = useRef(props.onClosed);
  onClosed.current = props.onClosed;
  useFocusBack();
  useEffect(() => {
    dialog.current?.showModal();
    // A step to go back from, so that the phone's back closes this and not the workout.
    history.pushState(history.state, "");
    const back = () => onClosed.current();
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, []);
  const closing = useRef(false);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    history.back();
  };
  const { change } = props;
  return (
    <dialog
      ref={dialog}
      className="sheet peek proposal"
      aria-labelledby="proposed"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === dialog.current && close()}
    >
      <header className="bar">
        <h1 id="proposed">{t("chat.workoutChange.proposed")}</h1>
        <div className="actions">
          <button className="ghost" aria-label={t("common.close")} onClick={close}>
            <Icon name="close" />
          </button>
        </div>
      </header>
      <div className="list">
        {props.newer && (
          <button className="banner" onClick={props.newer}>
            {t("chat.workoutChange.newer")}
            <b>{t("chat.workoutChange.see")}</b>
          </button>
        )}
        <WorkoutChangeCard
          key={change.id}
          done={{ kind: "workout", id: change.id, name: props.name, workout_id: change.workout_id, status: "pending", change: change.change }}
          askedAt={null}
          decide={decideChange}
          reload={() => undefined}
          old={props.newer !== null}
          onChosen={(approve) => {
            props.onChosen(approve);
            close();
          }}
        />
      </div>
    </dialog>
  );
}
