// SPDX-License-Identifier: AGPL-3.0-or-later
import { gymInUse } from "../lib/gyms";
import { groupKind, groupTags } from "../lib/groups";
import { Fragment, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { clock, minutes } from "../lib/format";
import { barbells, loadsFor, machineStep, platesPerSide, stepLoad } from "../lib/plates";
import { reportRest } from "../lib/host";
import { pausedSince, trainedS } from "../lib/pause";
import { changeRoutineExercise, repsText, repsUnit } from "../lib/routine";
import { reportEvent } from "../lib/events";
import { loggedName } from "../lib/search";
import { type Fields, fieldsOf, hasRecording, isHeld, shownDuration, storedDuration, timedText } from "../lib/tracking";
import { ask } from "../lib/question";
import { markedIn } from "../lib/units";
import { activeWorkout, closeReopened, discardLocalWorkout, getState, save, setActiveWorkout } from "../lib/store";
import { nowIso } from "../lib/ids";
import type { MessageKey } from "../lib/messages";
import type { Exercise, Gym, LoadMode, Routine, SetType, Workout, WorkoutExercise, WorkoutSet } from "../lib/types";
import {
  addExercise,
  addSet,
  addWarmups,
  adjustRest,
  blockOf,
  cancelTimer,
  DEFAULT_REST_S,
  doNow,
  finishWorkout,
  type Followers,
  followersOf,
  lastCompleted,
  type Lighter,
  lighterLoad,
  lastPerformance,
  moveExercise,
  nextSet,
  pauseWorkout,
  removeExercise,
  removeSet,
  restFrom,
  replaceExercise,
  restState,
  resumeWorkout,
  runningSet,
  setLoadMode,
  setNote,
  setNumber,
  setSided,
  startTimer,
  stopTimer,
  setSidedTime,
  sided,
  sidedTime,
  sideToHold,
  holdGoal,
  HELD_ON,
  takeLighter,
  toggleSet,
  totalLoadKg,
  makeSuperset,
  leaveSuperset,
  plannedRest,
  setRest,
  undoLighter,
  updateSet,
} from "../lib/workout";
import { closeRecording, machineIn, openMachine, recordingSet, reportTick } from "../lib/treadmill";
import { closesOnEnter, ExerciseTile, Fold, goBack, groupColour, Groups, GroupTag, Icon, leavePage, Lines, LoadField, navigate, NumberField, SET_TYPES, setsText, useFocusBack, useNameLocale, useNow, useRecording, useStore, useT, useUnits } from "../ui";
import { readySound } from "./Rest";
import { AssistantButton } from "./Chat";
import { ProposedChange } from "./ProposedChange";
import { ExercisePicker } from "./ExercisePicker";
import { setsDoneText, setText, sidesText } from "./setText";

/** Nothing of it is held one in each hand, so "per hand" would mean nothing. */
function wholeLoad(exercise: Exercise): boolean {
  const kinds = exercise.equipment_kinds;
  return kinds.length > 0 && kinds.every((k) => ["barbell", "machine", "cable_stack", "band"].includes(k));
}

function modeFor(exercise: Exercise | undefined): LoadMode {
  return exercise?.default_load_mode ?? "total";
}

/** Keeps the screen on while the workout is open, where the browser allows it. */
function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const acquire = () => {
      if (document.visibilityState === "visible") {
        navigator.wakeLock?.request("screen").then(
          (l) => (lock = l),
          () => undefined,
        );
      }
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release();
    };
  }, []);
}

/** A set done by reps needs them: opens its field instead of ticking it empty. */
function missingReps(set: WorkoutSet, exercise: Exercise | undefined): boolean {
  return !set.completed && fieldsOf(exercise).reps && set.reps === null && !set.duration_s && !set.distance_m;
}

function focusField(setId: string, field: Column): void {
  // After the row has been drawn with its fields.
  setTimeout(() => document.querySelector<HTMLInputElement>(`#set-${setId} .${field} input`)?.focus());
}

/** Opens a set, and its exercise, wherever they were left, and brings it into view. */
function goToSet(exerciseId: string, setId: string): void {
  document.querySelector<HTMLElement>(`#exercise-${exerciseId} .fold-head [aria-expanded="false"]`)?.click();
  setTimeout(() => {
    document.querySelector<HTMLElement>(`#set-${setId} > .set-head[aria-expanded="false"]`)?.click();
    setTimeout(() => document.getElementById(`set-${setId}`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
  });
}

const focusReps = (setId: string) => focusField(setId, "reps");

/** The same for the seconds of a set held for a time and ticked without its timer. */
function missingTime(set: WorkoutSet, exercise: Exercise | undefined): boolean {
  return !set.completed && isHeld(exercise) && (!set.duration_s || (sideToHold(set) === "left" && !holdGoal(set)));
}

const askedLoad = new Set<string>();

/** A set without the load of its exercise: its field opens once, a second tap takes the set as it is. */
function missingLoad(set: WorkoutSet, exercise: Exercise | undefined): boolean {
  if (set.completed || set.load_kg !== null || !fieldsOf(exercise).weight || askedLoad.has(set.id)) return false;
  askedLoad.add(set.id);
  return true;
}

/** When a set was last ticked: what then comes under the finger must not take a double tap. */
let tickedAt = 0;
const tooSoon = () => Date.now() - tickedAt < 700;

/** The one place to look during a workout: the rest that is running and the set to do next. */
function Dock(props: { workout: Workout; turn: string; apply: (next: Workout) => void; onFinish: () => void; onAdd: () => void; gym: Gym | undefined }) {
  const t = useT();
  const u = useUnits();
  const naming = useNameLocale();
  const { workout: w } = props;
  const reopened = useStore().reopened?.id === w.id;
  const running = reopened ? null : runningSet(w);
  // Often enough for its seconds to change on time.
  const now = useNow(running ? 200 : 1000, running ? null : restFrom(w));
  const rest = reopened ? null : restState(w, now);
  const next = nextSet(w);
  const nextId = next?.set.id;
  const recording = useRecording(w);
  const recorded = recording !== null && recording.set.id === nextId ? recording : null;
  const { turn } = props;
  const scrolledIn = useRef<string | undefined>(undefined);
  const inside = useRef<string | undefined>(undefined);
  const bottom = useRef<HTMLDivElement>(null);
  const restStart = rest && !rest.changeover && next ? rest.since : null;
  const restEnd = rest && restStart !== null ? restStart + rest.plannedS * 1000 : null;
  const exercises = useStore().exercises;
  const nextTitle = next ? loggedName(next.exercise.exercise, exercises, naming) : "";
  const place = next && groupTags(w.exercises).get(next.exercise);
  const nextTag = place && (
    <span className={groupColour(place.index)}>
      <GroupTag tag={place.tag} />
    </span>
  );
  const nextText = next ? setText(next.set, u, t, exercises.get(next.exercise.exercise.id)) : "";
  const leftSide = next !== null && sideToHold(next.set) === "left";
  useEffect(() => {
    reportRest(restStart !== null && restEnd !== null && restEnd > Date.now() ? { startMs: restStart, endMs: restEnd, title: nextTitle, text: nextText } : null);
  }, [restStart, restEnd, nextTitle, nextText]);
  useEffect(() => {
    // A new exercise is brought into view by the page; inside it, or its superset, only keep the next set visible.
    const moved = scrolledIn.current !== turn;
    scrolledIn.current = turn;
    const row = nextId ? document.getElementById(`set-${nextId}`) : null;
    const card = row?.closest(".fold");
    const other = card?.id !== inside.current;
    inside.current = card?.id;
    if (!row) return;
    if (moved) {
      // With large letters or long notes the button that ticks the set may be left under the bar.
      const later = setTimeout(() => {
        const bar = bottom.current?.getBoundingClientRect().top ?? innerHeight;
        if (row.getBoundingClientRect().bottom > bar) row.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }, 600);
      return () => clearTimeout(later);
    }
    // Back on another exercise of the superset its name must be in view too, if both fit.
    const space = innerHeight - 330;
    const named = card && other && card.getBoundingClientRect().top < 110 && row.getBoundingClientRect().bottom - card.getBoundingClientRect().top < space;
    if (named) card.scrollIntoView({ block: "start", behavior: "smooth" });
    else row.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [nextId, turn]);
  const [accepted, setAccepted] = useState<Lighter | null>(null);
  const stop = () => {
    if (tooSoon()) return;
    tickedAt = Date.now();
    props.apply(stopTimer(w));
  };
  if (running) {
    const ms = now - Date.parse(running.set.started_at!);
    const seconds = holdGoal(running.set);
    const goal = seconds ? t("workout.goal", { reps: clock(seconds) }) : "";
    const side = sideToHold(running.set);
    return (
      <div className="dock resting">
        <ProposedChange workout={w} onChosen={() => (tickedAt = Date.now())} />
        <div className="dock-info">
          <div className="grow" role="timer">
            <span className="count">
              {side && ms >= 0 ? <strong className="side">{t(`workout.${side}`)}</strong> : t(ms < 0 ? "workout.getReady" : "workout.holding")} <b>{ms < 0 ? Math.ceil(-ms / 1000) : clock(Math.floor(ms / 1000))}</b>
            </span>
            <span className="coming">{(ms < 0 && side ? [t(`workout.${side}`), nextTitle] : [nextTitle, goal]).filter(Boolean).join(" · ")}</span>
          </div>
          {ms >= 0 && (
            <button aria-label={t("workout.cancelTimer")} onClick={() => props.apply(cancelTimer(w))}>
              <Icon name="close" size={22} />
            </button>
          )}
        </div>
        <button className={`${ms < 0 ? "" : "primary "}big`} onClick={stop}>
          {t(ms < 0 ? "workout.cancelTimer" : "workout.stopTimer")}
        </button>
      </div>
    );
  }
  const since = pausedSince(w);
  if (since !== null) {
    return (
      <div className="dock">
        <ProposedChange workout={w} onChosen={() => (tickedAt = Date.now())} />
        <div className="dock-info">
          <div className="grow">
            <span className="count">
              {t("workout.pausedFor")} <b>{minutes((now - since) / 1000)}</b>
            </span>
            {next && (
              <small>
                {nextText} · {nextTitle}
              </small>
            )}
          </div>
        </div>
        <button className="primary big" onClick={() => props.apply(resumeWorkout(w))}>
          <Icon name="play" size={26} />
          {t("workout.resume")}
        </button>
      </div>
    );
  }
  const resting = rest !== null && !rest.changeover && next !== null;
  const last = resting ? lastCompleted(w) : null;
  const lifted = last ? exercises.get(last.exercise.exercise.id) : undefined;
  const lighter = last && lighterLoad(w, loadsFor(props.gym, lifted), machineStep(props.gym, lifted) ?? u.stepKg);
  // Taken, it stays with the way back until the next set, and the bar keeps its height under the finger.
  const taken = !lighter && accepted && last?.set.id === accepted.set.id && last.exercise.sets.some((s) => !s.completed && s.load_kg === accepted.load_kg) ? accepted : null;
  const shown = lighter ?? taken;
  const lighten = (offer: Lighter) => {
    if (tooSoon()) return;
    tickedAt = Date.now();
    setAccepted(taken ? null : offer);
    props.apply(taken ? undoLighter(w, offer) : takeLighter(w, offer));
  };
  const newExercise = next !== null && next.exercise.id !== lastCompleted(w)?.exercise.id;
  let label = t("workout.ready");
  const changeover = rest?.changeover === true && next !== null;
  if (changeover) label = t("workout.nowSuperset");
  if (!next) label = t(w.exercises.length ? "workout.allDone" : "workout.noExercises");
  const late = resting && rest.remainingS <= 0;
  return (
    <div ref={bottom} className={`dock ${next ? "slim" : ""} ${resting ? "resting" : ""}`}>
      <ProposedChange workout={w} onChosen={() => (tickedAt = Date.now())} />
      {shown && (
        <div className="lighter" role="status">
          <span className="grow">
            {taken ? `${t("workout.setsLeft")} ${setText({ ...shown.set, load_kg: shown.load_kg, reps: shown.asked }, u, t, exercises.get(shown.exercise.exercise.id))}` : t("workout.under", { done: shown.done, goal: repsText(shown.set.planned) })}
            {newExercise && ` · ${loggedName(shown.exercise.exercise, exercises, naming)}`}
          </span>
          <button onClick={() => lighten(shown)}>{taken ? t("common.undo") : t("workout.lighter", { load: u.load(shown.load_kg) })}</button>
        </div>
      )}
      {(resting || changeover || !next) && (
        <div className="dock-info">
          <div className="grow">
            {resting ? (
              <span className={`count${late ? " ended" : ""}`}>
                {late ? <b className="late">{t("workout.restOver")}</b> : <span className="sr-only">{t("workout.rest")}</span>}
                {late ? <span className="by">+{clock(-rest.remainingS)}</span> : <b>{clock(rest.remainingS)}</b>}
              </span>
            ) : (
              <span className="muted">{label}</span>
            )}
          </div>
          {resting && (
            <div className="rest-change">
              <small aria-hidden="true">{t("workout.rest")}</small>
              <button aria-label={t("a11y.restLess")} disabled={late} onClick={() => props.apply(adjustRest(w, -15))}>
                −15 s
              </button>
              <button aria-label={t("a11y.restMore")} onClick={() => props.apply(adjustRest(w, 15))}>
                +15 s
              </button>
            </div>
          )}
        </div>
      )}
      {next && (
        <button className="to-set" onClick={() => (recorded ? recorded.open() : goToSet(next.exercise.id, next.set.id))}>
          <ExerciseTile exercise={next.exercise.exercise} small />
          <span className="grow">
            <b className="name">
              {nextTag}
              {nextTitle}
            </b>
            {recorded ? <span><b>{t("workout.recording")}</b></span> : <span>
              {leftSide ? t("workout.left") : t("workout.ready")} <b className="nowrap">{leftSide ? (holdGoal(next.set) ? clock(holdGoal(next.set)!) : "") : nextText}</b>
            </span>}
          </span>
          <Icon name="next" size={20} />
        </button>
      )}
      {next ? null : w.exercises.length ? (
        <button className="primary big" onClick={props.onFinish}>
          {t(reopened ? "workout.saveChanges" : "workout.finish")}
        </button>
      ) : (
        <button className="primary big" onClick={props.onAdd}>
          <Icon name="plus" size={24} />
          {t("workout.addExercise")}
        </button>
      )}
    </div>
  );
}

/** The number of a set, or the initial of its kind. */
function setLabel(s: WorkoutSet, number: number, t: ReturnType<typeof useT>): string {
  return s.set_type === "normal" ? String(number) : `${t(`set.${s.set_type}`).slice(0, 1)}${s.set_type === "warmup" ? number : ""}`;
}

type Column = "load" | "reps" | "time" | "timeRight" | "timeLeft" | "distance";

/** `sides`: a time for each side in the place of one. */
function columnsOf(fields: Fields, sides: boolean): Column[] {
  return [fields.weight && "load", fields.reps && "reps", ...(sides ? (["timeRight", "timeLeft"] as const) : [fields.duration && ("time" as const)]), fields.distance && "distance"].filter((c) => c !== false && c !== null) as Column[];
}

/** One set: closed it is a line that says what it is and whether it is done; open, its numbers, "−", "+" and the button that ticks it. */
function SetRow(props: {
  set: WorkoutSet;
  number: number;
  /** How many of its kind there are. */
  count: number;
  previous: WorkoutSet | undefined;
  loads: number[];
  /** From one load to the next where the gym does not say which ones there are. */
  stepKg: number;
  exercise: Exercise | undefined;
  fields: Fields;
  columns: Column[];
  names: Record<Column, string>;
  perHand: boolean;
  current: boolean;
  open: boolean;
  onOpen: () => void;
  onChange: (change: Partial<WorkoutSet>) => void;
  onToggle: () => void;
  /** It is held for a time and can be timed now. */
  onStart: (() => void) | null;
  onOptions: () => void;
}) {
  const { set: s, fields, columns, onChange } = props;
  const t = useT();
  const u = useUnits();
  /** The field being written in. */
  const [typing, setTyping] = useState<Column | null>(null);
  const p = props.previous;
  const load = p && p.load_kg !== null && fields.weight ? `${u.number(u.shownLoad(p.load_kg))} × ` : "";
  const previous = p && `${load}${p.reps ?? ((sidedTime(p) ? sidesText(p) : timedText(p, u)) || "–")}`;
  const numbered = t(s.set_type === "warmup" ? "workout.warmupN" : "workout.setN", { n: props.number });
  const kind = s.set_type === "drop" || s.set_type === "failure" ? t(`set.${s.set_type}`) : "";
  const name = [numbered, kind].filter(Boolean).join(", ");
  const next = typing && columns[columns.indexOf(typing) + 1];
  const ahead = (field: HTMLInputElement) => {
    const following = columns[columns.findIndex((c) => field.closest(`.${c}`)) + 1];
    if (following) return focusField(s.id, following);
    field.blur();
    if (props.current) props.onToggle();
  };
  // Never done before: how to choose a load. On an assisted machine the load is the help, and light would be hard.
  const first = columns.includes("load") && s.load_kg === null && !s.completed && s.set_type === "normal" && props.number === 1 && !p && !/assist/i.test(`${props.exercise?.name_en} ${props.exercise?.name_it}`);
  const minutes = fields.duration === "min";
  const side = sideToHold(s);
  const steps: Record<Column, ((by: 1 | -1) => void) | null> = {
    load: (by) => onChange({ load_kg: stepLoad(props.loads, s.load_kg, by, props.stepKg) }),
    reps: (by) => onChange({ reps: Math.max(0, (s.reps ?? 0) + by) }),
    time: (by) => onChange({ duration_s: Math.max(0, (s.duration_s ?? 0) + (minutes ? 60 : 5) * by) || null }),
    timeRight: (by) => onChange({ duration_right_s: Math.max(0, (s.duration_right_s ?? 0) + 5 * by) }),
    timeLeft: (by) => onChange({ duration_left_s: Math.max(0, (s.duration_left_s ?? 0) + 5 * by) }),
    distance: null,
  };
  const sideField = (side: "timeRight" | "timeLeft", key: "duration_right_s" | "duration_left_s") => (
    <NumberField value={s[key] || null} integer label={`${props.names[side]}, ${name}`} placeholder="–" onChange={(v) => onChange({ [key]: v ?? 0 })} onEnter={ahead} onStep={steps[side]!} />
  );
  const field: Record<Column, () => ReactNode> = {
    load: () => (
      <LoadField value={s.load_kg} makes={props.loads} label={`${props.names.load}, ${name}`} placeholder="–" onChange={(v) => onChange({ load_kg: v })} onEnter={ahead} onStep={steps.load!} />
    ),
    reps: () => (
      <NumberField value={s.reps} integer label={`${props.names.reps}, ${name}`} placeholder={repsText(s.planned) || "–"} onChange={(v) => onChange({ reps: v })} onEnter={ahead} onStep={steps.reps!} />
    ),
    time: () => (
      <NumberField
        value={shownDuration(s.duration_s, fields.duration ?? "s")}
        integer={!minutes}
        label={`${props.names.time}, ${name}`}
        placeholder="–"
        onChange={(v) => onChange({ duration_s: storedDuration(v, fields.duration ?? "s") })}
        onEnter={ahead}
        onStep={steps.time!}
      />
    ),
    timeRight: () => sideField("timeRight", HELD_ON.right),
    timeLeft: () => sideField("timeLeft", HELD_ON.left),
    distance: () => (
      <NumberField
        value={s.distance_m == null ? null : u.shownDistance(s.distance_m)}
        label={`${props.names.distance}, ${name}`}
        placeholder="–"
        onChange={(v) => onChange({ distance_m: v === null ? null : u.storedDistance(v) })}
        onEnter={ahead}
      />
    ),
  };
  const less: Record<Column, MessageKey> = { load: "a11y.less", reps: "a11y.fewer", time: minutes ? "a11y.minuteLess" : "a11y.fewerSeconds", timeRight: "a11y.fewerSeconds", timeLeft: "a11y.fewerSeconds", distance: "a11y.less" };
  const more: Record<Column, MessageKey> = { load: "a11y.more", reps: "a11y.moreReps", time: minutes ? "a11y.minuteMore" : "a11y.moreSeconds", timeRight: "a11y.moreSeconds", timeLeft: "a11y.moreSeconds", distance: "a11y.more" };
  return (
    <div
      id={`set-${s.id}`}
      role="group"
      aria-label={name}
      aria-current={props.current ? "step" : undefined}
      className={`set-row ${props.current ? "current" : ""} ${props.open ? "open" : ""}`}
      onFocus={() => setTyping(columns.find((c) => document.activeElement instanceof HTMLInputElement && document.activeElement.closest(`.${c}`)) ?? null)}
      onBlur={() => setTyping(null)}
    >
      <button className="set-head" aria-expanded={props.open} onClick={props.onOpen}>
        {props.open ? (
          <b className="grow">
            {t("workout.ofCount", { set: numbered, count: props.count })}
            {kind && ` · ${kind}`}
          </b>
        ) : (
          <>
            <span className={`n ${s.set_type}`} aria-hidden="true">
              {setLabel(s, props.number, t)}
            </span>
            <span className="sr-only">{name}, </span>
            {/* Whether the load is per hand is said under the digits of the open set. */}
            <b className="grow" aria-hidden="true">
              {sidedTime(s) ? `${s.load_kg !== null ? `${u.number(u.shownLoad(s.load_kg))} × ` : ""}${sidesText(s)}` : setText({ ...s, load_mode: "total" }, u, t, props.exercise)}
            </b>
            <span className="sr-only">{setText(s, u, t, props.exercise)}</span>
          </>
        )}
        {previous && (
          <span className="previous">
            <span className="sr-only">, {t("workout.previous")} </span>
            {previous}
          </span>
        )}
        <span className="is-done">
          {s.completed && <Icon name="check" size={22} />}
          {(s.completed || !props.open) && <span className="sr-only">, {t(s.completed ? "workout.done" : "workout.toDo")}</span>}
        </span>
        <Icon name="next" className="turn" size={20} />
      </button>
      {props.open && (
        <div className="set-body">
          {columns.map((c) => (
            <div key={c} className={`stepper ${c}`}>
              {steps[c] && (
                <button aria-label={t(less[c])} onClick={() => steps[c]!(-1)}>
                  <Icon name="minus" size={24} />
                </button>
              )}
              <label>
                {field[c]()}
                <span>
                  {props.names[c]}
                  {c === "timeRight" && side === "left" && (
                    <>
                      <Icon name="check" size={16} className="side-done" />
                      <span className="sr-only">, {t("workout.done")}</span>
                    </>
                  )}
                </span>
              </label>
              {steps[c] && (
                <button aria-label={t(more[c])} onClick={() => steps[c]!(1)}>
                  <Icon name="plus" size={24} />
                </button>
              )}
            </div>
          ))}
          {first && <p className="muted">{`${t("workout.firstLoad")}${props.perHand ? ` ${t("workout.firstLoadHand")}` : ""}`}</p>}
          {props.onStart && (
            <button className="primary big" onClick={props.onStart}>
              <Icon name="play" size={24} />
              {t(side ? (side === "right" ? "workout.startRight" : "workout.startLeft") : "workout.startTimer")}
            </button>
          )}
          <div className="set-actions">
            <button className="more" aria-label={t("workout.setOptions")} onClick={props.onOptions}>
              <Icon name="more" size={24} />
            </button>
            {!s.started_at || s.completed ? (
              <button className={`big mark ${s.completed || props.onStart ? "" : "primary"}`} aria-label={s.completed ? undefined : t("workout.markDone")} onClick={props.onToggle}>
                {!s.completed && <Icon name="check" size={24} />}
                {t(s.completed ? "workout.markNotDone" : "workout.done")}
              </button>
            ) : null}
          </div>
        </div>
      )}
      {/* Out of the page's flow: some phones have neither arrows nor "next" among the number keys. */}
      {typing && createPortal(
        <div
          className="keys"
          // Pressing a button must not close the keyboard.
          onMouseDown={(e) => e.preventDefault()}
        >
          <span className="grow">
            {previous && (
              <>
                {t("workout.previous")} <b>{previous}</b>
              </>
            )}
          </span>
          <button onClick={() => (next ? focusField(s.id, next) : (document.activeElement as HTMLElement | null)?.blur())}>{t(next ? "workout.nextField" : "common.ok")}</button>
        </div>,
        document.body,
      )}
    </div>
  );
}

/** A panel over the page with what is rarely changed. The phone's back closes it; `close(then)` does something once it is gone. */
function Sheet(props: { title: string; page?: string; onClosed: () => void; children: (close: (then?: () => void) => void) => ReactNode }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const after = useRef<(() => void) | null>(null);
  const closed = useRef(props.onClosed);
  closed.current = props.onClosed;
  useFocusBack();
  useEffect(() => dialog.current?.querySelector<HTMLElement>(".bar button")?.focus(), [props.page]);
  useEffect(() => {
    dialog.current?.showModal();
    history.pushState(history.state, "");
    const back = () => {
      closed.current();
      after.current?.();
    };
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, []);
  const close = (then?: () => void) => {
    after.current = then ?? null;
    history.back();
  };
  return (
    <dialog
      ref={dialog}
      className="sheet peek options"
      aria-label={props.title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === dialog.current && close()}
    >
      <header className="bar">
        <h1>{props.title}</h1>
        <div className="actions">
          <button className="ghost" aria-label={t("common.close")} onClick={() => close()}>
            <Icon name="close" />
          </button>
        </div>
      </header>
      <div className="list pad">{props.children(close)}</div>
    </dialog>
  );
}

/** What is rarely changed in a set: its kind, how the load is meant, taking it away. */
function SetOptions(props: {
  set: WorkoutSet;
  title: string;
  mode: LoadMode;
  /** A bar, a machine or a cable: the load can only be the whole one. */
  plates: boolean;
  weight: boolean;
  onType: (type: SetType) => void;
  onMode: (mode: LoadMode) => void;
  onRemove: () => void;
  onClosed: () => void;
}) {
  const t = useT();
  const u = useUnits();
  const { set: s, mode } = props;
  const whole = mode === "total" ? null : totalLoadKg({ ...s, load_mode: mode });
  return (
    <Sheet title={props.title} onClosed={props.onClosed}>
      {(close) => (
        <>
          {hasRecording(s) && <p className="muted">{t("workout.fromMachine")}</p>}
          <div className="chips" role="group" aria-label={t("set.type")}>
            {SET_TYPES.map((type) => (
              <button key={type} aria-pressed={s.set_type === type} onClick={() => close(() => props.onType(type))}>
                {t(`set.${type}`)}
              </button>
            ))}
          </div>
          <Lines text={t("set.typeHelp")} muted />
          {props.weight && !props.plates && mode !== "per_side" && (
            <>
              <h2>{t("workout.loadIs")}</h2>
              <div className="chips">
                {(["per_hand", "total"] as const).map((m) => (
                  <button key={m} aria-pressed={mode === m} onClick={() => props.onMode(m)}>
                    {t(`mode.${m}`)}
                  </button>
                ))}
              </div>
              <p className="muted">
                {t("workout.loadIsAll")}
                {whole !== null && ` ${u.load(whole)} ${t("set.inAll")}.`}
              </p>
            </>
          )}
          <button className="big danger" onClick={() => close(props.onRemove)}>
            {t("workout.removeSet")}
          </button>
        </>
      )}
    </Sheet>
  );
}

type Page = "options" | "rest" | "superset" | "notes";

const REST_STEP_S = 15;

/** The routine this exercise was planned in, while it still has it: its note can be changed from here. */
function plannedIn(w: Workout, item: WorkoutExercise, routines: ReadonlyMap<string, Routine>): Routine | undefined {
  const routine = w.routine_id && item.planned_key ? routines.get(w.routine_id) : undefined;
  return routine && !routine.deleted_at && routine.content.exercises.some((e) => e.key === item.planned_key) ? routine : undefined;
}

/** The two notes of an exercise: the routine's, found again every time, and the one of this workout. `keep` saves them, when the panel closes. */
function Notes(props: { workout: Workout; item: WorkoutExercise; change: (f: (now: Workout) => Workout) => void; keep: { current: () => void } }) {
  const t = useT();
  const state = useStore();
  const { workout: w, item } = props;
  const routine = state.reopened?.id === w.id ? undefined : plannedIn(w, item, state.routines);
  const planned = routine?.content.exercises.find((e) => e.key === item.planned_key)?.notes ?? "";
  const [always, setAlways] = useState(planned);
  const [today, setToday] = useState(item.session_notes ?? "");
  const saved = useRef({ always: planned, today });
  props.keep.current = () => {
    const now = { always, today };
    if (now.today !== saved.current.today) props.change((x) => setNote(x, item.id, "session_notes", now.today));
    const current = routine && getState().routines.get(routine.id);
    if (current && now.always !== saved.current.always) {
      const content = changeRoutineExercise(current.content, item.planned_key!, (e) => ({ ...e, notes: now.always.trim() }));
      save("routine", { ...current, content, comment: null, updated_at: nowIso() });
      props.change((x) => setNote(x, item.id, "notes", now.always));
    }
    saved.current = now;
  };
  // Whoever leaves the app with the panel open loses nothing.
  useEffect(() => {
    const hidden = () => document.visibilityState === "hidden" && props.keep.current();
    addEventListener("visibilitychange", hidden);
    return () => removeEventListener("visibilitychange", hidden);
  }, []);
  return (
    <div className="notes">
      {routine && (
        <label>
          <b>{t("workout.noteRoutine")}</b>
          <textarea rows={2} value={always} onChange={(e) => setAlways(e.target.value)} />
          <small className="muted">{t("workout.noteRoutineHelp")}</small>
        </label>
      )}
      <label>
        <b>{t("workout.noteSession")}</b>
        <textarea rows={2} value={today} onChange={(e) => setToday(e.target.value)} />
        <small className="muted">{t("workout.noteSessionHelp")}</small>
      </label>
    </div>
  );
}

/** What is rarely changed in an exercise, its rests, and which exercises are done in turns with it. */
function ExerciseOptions(props: {
  workout: Workout;
  item: WorkoutExercise;
  page: Page;
  loads: number[];
  apply: (next: Workout) => void;
  onReplace: () => void;
  onClosed: () => void;
}) {
  const t = useT();
  const u = useUnits();
  const naming = useNameLocale();
  const { exercises } = useStore();
  const { workout: w } = props;
  const [page, setPage] = useState(props.page);
  const keepNotes = useRef(() => {});
  /** Who is done in turns: chosen here, it changes the workout when the panel closes, so that nothing moves meanwhile. */
  const [group, setGroup] = useState(() => blockOf(w, props.item.id).map((e) => e.id));
  const list = w.exercises.filter((e) => e.id === props.item.id || blockOf(w, props.item.id).includes(e) || e.sets.some((s) => !s.completed));
  const item = w.exercises.find((e) => e.id === props.item.id) ?? props.item;
  const nameOf = (e: WorkoutExercise) => loggedName(e.exercise, exercises, naming);
  /** The workout may have changed, on the watch too, while the panel was open. */
  const change = (f: (now: Workout) => Workout) => {
    const now = activeWorkout();
    if (now?.id === w.id) props.apply(f(now));
  };
  if (page === "rest") {
    const block = blockOf(w, item.id);
    const rows = block.map((e, i) => ({ e, warmups: false, name: t(block.length < 2 ? "workout.restSets" : i === block.length - 1 ? "workout.restRound" : "workout.restAfter", { name: nameOf(e) }) }));
    // Not for warm-ups that are all done: it would change nothing.
    if (item.sets.some((s) => s.set_type === "warmup" && !s.completed) && plannedRest(item, true) !== null) rows.push({ e: item, warmups: true, name: t("workout.restWarmups") });
    return (
      <Sheet title={t("workout.rest")} onClosed={props.onClosed}>
        {() => (
          <div className="rests">
            {rows.map(({ e, warmups, name }) => {
              const rest = plannedRest(e, warmups) ?? 0;
              const step = (by: number) => change((now) => setRest(now, e.id, Math.max(0, rest + by), warmups));
              return (
                <div key={`${e.id}${warmups}`} className="stepper" role="group" aria-label={name}>
                  <button aria-label={t("a11y.restLess")} aria-disabled={rest === 0} onClick={() => step(-REST_STEP_S)}>
                    <Icon name="minus" size={24} />
                  </button>
                  <div className="value" role="status">
                    <b>{clock(rest)}</b>
                    <span>{name}</span>
                  </div>
                  <button aria-label={t("a11y.restMore")} onClick={() => step(REST_STEP_S)}>
                    <Icon name="plus" size={24} />
                  </button>
                </div>
              );
            })}
            <p className="muted">{t("workout.restHelp")}</p>
          </div>
        )}
      </Sheet>
    );
  }
  if (page === "notes") {
    return (
      <Sheet
        title={t("workout.exerciseNotes")}
        page={page}
        onClosed={() => {
          keepNotes.current();
          props.onClosed();
        }}
      >
        {() => <Notes workout={w} item={item} change={change} keep={keepNotes} />}
      </Sheet>
    );
  }
  if (page === "superset") {
    /** It is in another superset now, and would leave it. */
    const tags = groupTags(w.exercises);
    const other = (e: WorkoutExercise) => (group.includes(e.id) || blockOf(w, item.id).includes(e) ? undefined : tags.get(e));
    const toggle = (id: string) => setGroup(group.includes(id) ? group.filter((x) => x !== id) : [...group, id]);
    const settle = () => {
      props.onClosed();
      change((now) => {
        const before = blockOf(now, item.id).map((e) => e.id);
        const left = before.filter((id) => !group.includes(id)).reduce((x, id) => leaveSuperset(x, id), now);
        return group.every((id) => before.includes(id)) ? left : makeSuperset(left, group);
      });
    };
    return (
      <Sheet title={t(group.length > 1 ? `group.${groupKind(group.length)}` : "workout.superset")} page={page} onClosed={settle}>
        {() => (
          <div className="choices">
            <p className="muted">{t("workout.supersetHelp")}</p>
            {list.map((e) => (
              <button key={e.id} className="big" aria-pressed={group.includes(e.id)} onClick={() => toggle(e.id)}>
                <span className={`grow ${other(e) ? groupColour(other(e)!.index) : ""}`}>
                  <GroupTag tag={other(e)?.tag} />
                  {nameOf(e)}
                </span>
                <Icon name={group.includes(e.id) ? "check" : "plus"} size={22} />
              </button>
            ))}
          </div>
        )}
      </Sheet>
    );
  }
  const place = w.exercises.findIndex((e) => e.id === item.id);
  const finished = item.sets.length > 0 && item.sets.every((s) => s.completed);
  const canWarm = item.sets.some((s) => s.load_kg !== null) && !item.sets.some((s) => s.set_type === "warmup");
  const known = exercises.get(item.exercise.id);
  const fields = fieldsOf(known);
  const held = isHeld(known);
  const perSide = item.sets.some(held ? sidedTime : sided);
  const setSides = held ? setSidedTime : setSided;
  return (
    <Sheet title={nameOf(item)} onClosed={props.onClosed}>
      {(close) => {
        const act = (f: (now: Workout) => Workout) => close(() => change(f));
        return (
          <div className="choices">
            {w.exercises.length > 1 && (!finished || blockOf(w, item.id).length > 1) && (
              <button className="big" onClick={() => setPage("superset")}>
                <Icon name="turns" size={22} />
                <span className="grow">{t("workout.superset")}</span>
                <Icon name="next" size={20} />
              </button>
            )}
            <button className="big" onClick={() => setPage("notes")}>
              <Icon name="note" size={22} />
              <span className="grow">{t("workout.exerciseNotes")}</span>
              <Icon name="next" size={20} />
            </button>
            {canWarm && (
              <button className="big" onClick={() => act((now) => addWarmups(now, item.id, props.loads, Date.now(), u.stepKg))}>
                <Icon name="plus" size={22} />
                <span className="grow">{t("workout.addWarmups")}</span>
              </button>
            )}
            {!finished && (
              <button className="big" onClick={() => close(props.onReplace)}>
                <Icon name="swap" size={22} />
                <span className="grow">{t("workout.replace")}</span>
              </button>
            )}
            {w.exercises.length > 1 && (
              <div className="pair">
                <button className="big" disabled={place === 0} onClick={() => act((now) => moveExercise(now, item.id, -1))}>
                  <Icon name="up" size={22} />
                  {t("workout.moveUp")}
                </button>
                <button className="big" disabled={place === w.exercises.length - 1} onClick={() => act((now) => moveExercise(now, item.id, 1))}>
                  <Icon name="down" size={22} />
                  {t("workout.moveDown")}
                </button>
              </div>
            )}
            {(fields.reps || held) && (
              <>
                <h2>{t(held ? "workout.timeIs" : "workout.repsAre")}</h2>
                <div className="chips">
                  {[false, true].map((side) => (
                    <button key={String(side)} aria-pressed={perSide === side} onClick={() => perSide !== side && change((now) => setSides(now, item.id, side))}>
                      {t(held ? (side ? "workout.timeSides" : "workout.timeOne") : side ? "workout.repsSide" : "workout.repsAll")}
                    </button>
                  ))}
                </div>
              </>
            )}
            <button
              className="big danger"
              onClick={() =>
                close(async () => {
                  if (item.sets.some((s) => s.completed) && !(await ask({ text: t("workout.removeDone"), action: t("workout.removeExercise"), danger: true }))) return;
                  change((now) => removeExercise(now, item.id));
                })
              }
            >
              {t("workout.removeExercise")}
            </button>
          </div>
        );
      }}
    </Sheet>
  );
}

function ExerciseCard(props: {
  workout: Workout;
  item: WorkoutExercise;
  tag: string | undefined;
  gym: Gym | undefined;
  currentSetId: string | undefined;
  open: boolean;
  /** Its turn comes later: another exercise, outside its superset, is the one to do. */
  waiting: boolean;
  onToggle: () => void;
  onOptions: (page: Page) => void;
  apply: (next: Workout) => void;
}) {
  const state = useStore();
  const t = useT();
  const u = useUnits();
  const naming = useNameLocale();
  /** The set whose kind, or whose place, is being changed. */
  const [opened, setOpened] = useState<{ turn: string | undefined; set: string | undefined }>({ turn: undefined, set: undefined });
  const [chosen, setChosen] = useState<WorkoutSet | null>(null);
  const { workout: w, item } = props;
  const exercise = state.exercises.get(item.exercise.id);
  const mode = modeFor(exercise);
  const loads = loadsFor(props.gym, exercise);
  const work = item.sets.filter((s) => s.set_type !== "warmup");
  const doneCount = work.filter((s) => s.completed).length;
  const finished = item.sets.length > 0 && item.sets.every((s) => s.completed);
  // In a superset the rest that counts is the one after the round.
  const rest = plannedRest(blockOf(w, item.id).at(-1) ?? item);
  const fields = fieldsOf(exercise);
  const machine = machineIn(item, exercise);
  const openRecorder = openMachine(machine);
  const recording = useRecording(w);
  // One session at a time: opened from another set, the app would give it the one that is running.
  const machineSet = openRecorder && !recording ? item.sets.find((s) => !s.completed) : undefined;
  // Which later sets take the same correction is decided when it begins, see followersOf.
  const following = useRef<{ set: string; sets: Followers } | null>(null);
  const correct = (setId: string, change: Partial<WorkoutSet>) => {
    const before = following.current?.set === setId ? following.current.sets : undefined;
    const sets = followersOf(w, item.id, setId, before);
    following.current = { set: setId, sets };
    props.apply(updateSet(w, item.id, setId, change, mode, Date.now(), sets));
  };
  const previous = lastPerformance([...state.workouts.values()], item.exercise.id, w.started_at).filter((s) => s.set_type !== "warmup");
  const bar = props.gym && exercise?.equipment_kinds.includes("barbell") ? barbells(props.gym)[0] : undefined;
  const whole = exercise !== undefined && wholeLoad(exercise);
  const onBar = (s: WorkoutSet) => bar !== undefined && (s.load_mode ?? mode) === "total";
  const plateText = (s: WorkoutSet | undefined): string | null => {
    if (!s || s.load_kg === null) return null;
    const foreign = (kg: number) => (markedIn(kg) ?? u.system) !== u.system;
    // A dumbbell in the other unit is found by what is written on it.
    if ((s.load_mode ?? mode) === "per_hand" && foreign(s.load_kg)) return u.marked(s.load_kg);
    if (!bar || !props.gym || !onBar(s)) return null;
    const plates = platesPerSide(props.gym, s.load_kg, bar.bar_kg);
    if (plates === null) return t("workout.platesImpossible");
    // A short sum stays on one line.
    const plus = plates.length < 5 ? "\u00a0+\u00a0" : " + ";
    return plates.length ? t("workout.perSide", { plates: plates.map((p) => (plates.some(foreign) ? u.marked(p) : u.number(u.shownLoad(p)))).join(plus) }) : t("workout.platesBarOnly");
  };
  /** Done sets are lost only after a yes; the watch may have changed the workout while the question was open. */
  const lose = async (done: boolean, action: string, change: (now: Workout) => Workout) => {
    if (done && !(await ask({ text: t("workout.removeDone"), action, danger: true }))) return;
    const now = activeWorkout();
    if (now?.id === w.id) props.apply(change(now));
  };
  const remove = (s: WorkoutSet) => {
    refocus.current = true;
    void lose(s.completed, t("workout.removeSet"), (now) => removeSet(now, item.id, s.id));
  };
  const shown = item.sets.find((s) => !s.completed) ?? item.sets.at(-1);
  const plan = (shown?.set_type === "warmup" ? work[0] : shown)?.planned;
  const sides = item.sets.some(sidedTime);
  const planned = timedText(plan ?? {}, u);
  const goal = repsUnit(repsText(plan), t) || (planned && sides ? `${planned} ${t("set.eachSide")}` : planned);
  const closedText = finished
    ? setsDoneText(work, u, t, exercise).map((line, i) => (
        <span key={i} className="load-line">
          {line}
        </span>
      ))
    : [doneCount > 0 ? t("workout.progress", { done: doneCount, sets: setsText(t, work.length) }) : setsText(t, work.length), goal, work[0]?.load_kg != null ? u.load(work[0].load_kg) : ""]
        .filter(Boolean)
        .join(" · ");
  const openText = [goal && t("workout.goal", { reps: goal }), plateText(shown)].filter(Boolean).join(" · ");
  const columns = columnsOf(fields, sides);
  // Should the watch take it away meanwhile, the box stays until it is closed.
  // The set to do is open until another is, one at a time; when it changes, the new one opens.
  const kept = opened.turn === props.currentSetId && (opened.set === undefined || item.sets.some((s) => s.id === opened.set));
  const openId = kept ? opened.set : props.currentSetId;
  const show = (id: string) => setOpened({ turn: props.currentSetId, set: id !== openId ? id : id === props.currentSetId ? undefined : props.currentSetId });
  // The button pressed goes away with its set: who uses the keys goes on from the one that is open now.
  const refocus = useRef(false);
  const count = item.sets.length;
  const [added, setAdded] = useState<string | null>(null);
  useEffect(() => {
    if (refocus.current && document.activeElement === document.body && openId) document.querySelector<HTMLElement>(`#set-${openId} > .set-head`)?.focus({ preventScroll: true });
    refocus.current = false;
  }, [openId, count]);
  useEffect(() => {
    if (added) document.getElementById(`set-${item.sets.at(-1)?.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [added]);
  const reopened = state.reopened?.id === w.id;
  const canTime = isHeld(exercise) && !reopened && !runningSet(w) && pausedSince(w) === null;
  const chosenSet = chosen && (item.sets.find((s) => s.id === chosen.id) ?? chosen);
  const modeOf = (s: WorkoutSet) => s.load_mode ?? mode;
  const loadMode = item.sets[0] ? modeOf(item.sets[0]) : mode;
  const names: Record<Column, string> = {
    load: loadMode === "total" ? u.mass : `${u.mass} ${t(loadMode === "per_side" ? "workout.sideShort" : `mode.${loadMode}`)}`,
    reps: item.sets.some(sided) ? `${t("set.reps")} ${t("set.eachSide")}` : t("set.reps"),
    time: t(fields.duration === "min" ? "set.min" : "set.s"),
    timeRight: t("set.sRight"),
    timeLeft: t("set.sLeft"),
    distance: u.distance,
  };
  let workIndex = 0;
  return (
    <Fold
      id={`exercise-${item.id}`}
      exercise={item.exercise}
      name={loggedName(item.exercise, state.exercises, naming)}
      tag={props.tag}
      info={
        <>
          {props.open ? openText || closedText : closedText}
        </>
      }
      done={finished}
      open={props.open}
      onToggle={props.onToggle}
      exerciseId={item.exercise.id}
      known={exercise}
    >
      <div className="exercise-actions">
        {rest !== null && !reopened && !finished && (
          <button aria-label={`${t("workout.rest")}, ${clock(rest)}`} onClick={() => props.onOptions("rest")}>
            <Icon name="timer" size={20} />
            {clock(rest)}
          </button>
        )}
        <button className="more" aria-label={t("workout.options")} onClick={() => props.onOptions("options")}>
          <Icon name="more" size={24} />
        </button>
      </div>
      {(item.notes || item.session_notes) && (
        <button className="exercise-notes" aria-label={`${t("workout.exerciseNotes")}: ${[item.notes, item.session_notes].filter(Boolean).join(". ")}`} onClick={() => props.onOptions("notes")}>
          <span className="grow">
            {item.notes && (
              <span>
                <small>{t("workout.noteRoutineShort")}</small> {item.notes}
              </span>
            )}
            {item.session_notes && (
              <span>
                <small>{t("workout.noteSessionShort")}</small> {item.session_notes}
              </span>
            )}
          </span>
          <Icon name="next" size={20} />
        </button>
      )}
      {recording?.exercise.id === item.id && (
        <button className="big" onClick={recording.open}>
          {t("workout.toRecording")}
        </button>
      )}
      {machineSet && (
        <button className="big" onClick={() => {
            // The session is training: it does not wait for its end to resume the workout.
            if (pausedSince(w) !== null) props.apply(resumeWorkout(w));
            openRecorder?.(w.id, machineSet.id);
          }}>
          {t(machine === "treadmill" ? "workout.treadmill" : "workout.machine")}
        </button>
      )}
      {item.sets.length > 0 && (
        <div
          className="sets"
          // The next set opens near the finger that has just ticked one.
          onClickCapture={(e) => tooSoon() && e.stopPropagation()}
        >
          {item.sets.map((s) => (
            <Fragment key={s.id}>
            {s === work[0] && (previous.length > 0 || sides) && (
              <div className="previous-head" aria-hidden="true">
                {sides && <span className="sides">{t("workout.sidesShort")}</span>}
                {previous.length > 0 && t("workout.previousShort")}
              </div>
            )}
            <SetRow
              exercise={exercise}
              number={setNumber(item, s)}
              count={item.sets.filter((x) => (x.set_type === "warmup") === (s.set_type === "warmup")).length}
              current={s.id === props.currentSetId}
              open={s.id === openId}
              onOpen={() => show(s.id)}
              onStart={
                canTime && s.id === props.currentSetId && !s.completed
                  ? () => {
                      if (missingLoad(s, exercise)) return focusField(s.id, "load");
                      tickedAt = Date.now();
                      readySound();
                      props.apply(startTimer(w, item.id, s.id));
                    }
                  : null
              }
              set={s}
              previous={s.set_type === "warmup" ? undefined : (previous[workIndex++] ?? previous.at(-1))}
              loads={loads}
              stepKg={machineStep(props.gym, exercise) ?? u.stepKg}
              fields={fields}
              columns={columns}
              names={names}
              perHand={modeOf(s) === "per_hand"}
              onChange={(change) => correct(s.id, change)}
              onToggle={() => {
                if (missingLoad(s, exercise)) focusField(s.id, "load");
                else if (missingReps(s, exercise)) focusReps(s.id);
                else if (missingTime(s, exercise)) focusField(s.id, columns.find((c) => c === (sideToHold(s) === "left" ? "timeLeft" : "timeRight")) ?? "time");
                else if (s.started_at && !s.completed && state.reopened?.id !== w.id) props.apply(stopTimer(w));
                else {
                  // Safari leaves the keyboard open when a button is pressed.
                  if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
                  tickedAt = Date.now();
                  refocus.current = true;
                  // After a correction the set to do comes back.
                  if (!s.completed) setOpened({ turn: undefined, set: props.currentSetId });
                  props.apply(toggleSet(w, item.id, s.id, Date.now(), state.reopened?.id !== w.id));
                  reportTick(w.id, s.id, !s.completed);
                }
              }}
              onOptions={() => setChosen(s)}
            />
            </Fragment>
          ))}
        </div>
      )}
      {chosenSet && (
        <SetOptions
          set={chosenSet}
          title={t(chosenSet.set_type === "warmup" ? "workout.warmupN" : "workout.setN", { n: setNumber(item, chosenSet) })}
          mode={modeOf(chosenSet)}
          plates={whole && modeOf(chosenSet) === "total"}
          weight={fields.weight && chosenSet.load_kg !== null}
          onType={(set_type) => correct(chosenSet.id, { set_type })}
          onMode={(next) => props.apply(setLoadMode(w, item.id, next))}
          onRemove={() => remove(chosenSet)}
          onClosed={() => setChosen(null)}
        />
      )}
      <div className="exercise-actions">
        <button
          aria-label={t("workout.addSet")}
          onClick={() => {
            props.apply(addSet(w, item.id));
            setAdded(t("workout.setAdded", { n: work.length + 1 }));
          }}
        >
          <Icon name="plus" size={20} />
          {t("workout.oneSet")}
        </button>
        {props.waiting && !finished && item.sets.length > 0 && <button onClick={() => props.apply(doNow(w, item.id))}>{t("workout.doNow")}</button>}
        <span className="sr-only" role="status">
          {added}
        </span>
      </div>
    </Fold>
  );
}

/** Minutes trained so far, in the header: a tap puts the workout on hold. The bar at the bottom starts it again. */
function Elapsed(props: { workout: Workout; apply: (next: Workout) => void }) {
  const t = useT();
  const now = useNow();
  const { workout: w } = props;
  const time = minutes(trainedS(w, now));
  // A set held for a time has its own button to stop.
  if (pausedSince(w) !== null || runningSet(w)) return <span className="muted">{time}</span>;
  const pause = () => {
    if (recordingSet(w.id)) void ask({ text: t("workout.pauseRecording") });
    else props.apply(pauseWorkout(w));
  };
  return (
    <button className="elapsed" aria-label={`${t("workout.pause")}, ${time}`} title={t("workout.pause")} onClick={pause}>
      <Icon name="pause" size={20} />
      {time}
    </button>
  );
}

/** Marks the header while its words do not fit (a small phone, large text, over an hour): the assistant is then its picture only. */
function useTight() {
  return useCallback((bar: HTMLElement | null) => {
    if (!bar) return;
    const measure = () => {
      bar.classList.remove("tight");
      bar.classList.toggle("tight", bar.scrollWidth > bar.clientWidth);
    };
    const watch = new ResizeObserver(measure);
    watch.observe(bar);
    // Its width changes with the minutes and with the size of the text; the button may come later than the page.
    const inside = new MutationObserver(measure);
    inside.observe(bar, { childList: true, subtree: true, characterData: true });
    for (const child of bar.children) watch.observe(child);
    return () => {
      watch.disconnect();
      inside.disconnect();
    };
  }, []);
}

const anyDone = (w: Workout) => w.exercises.some((e) => e.sets.some((s) => s.completed));

export function WorkoutLive() {
  const state = useStore();
  const t = useT();
  const naming = useNameLocale();
  const [picking, setPicking] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(null);
  const [options, setOptions] = useState<{ item: WorkoutExercise; page: Page } | null>(null);
  const [hand, setHand] = useState<{ turn: string; open: Record<string, boolean> }>({ turn: "", open: {} });
  useWakeLock();
  const header = useTight();
  const w = activeWorkout(state);
  const leaving = useRef(false);
  const currentId = w ? nextSet(w)?.exercise.id : undefined;
  const turnId = w && currentId ? blockOf(w, currentId)[0]?.id : undefined;
  useEffect(() => {
    // The workout moved on to another exercise or superset: bring it to the top. Inside a superset the page stays still.
    // At the first one that is the top of the page, where the name of the workout is.
    if (turnId && turnId === w?.exercises[0]?.id) scrollTo({ top: 0, behavior: "smooth" });
    else if (turnId) document.getElementById(`exercise-${turnId}`)?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [turnId]);
  useEffect(() => {
    // Another workout, started on the watch: what was open belonged to the one before.
    setPicking(false);
    setReplacing(null);
    setOptions(null);
  }, [w?.id]);
  useEffect(() => {
    // Ended on the watch, or opened with no workout in progress: back to where it was opened from.
    if (!w && !leaving.current) leavePage("/");
  }, [w]);
  if (!w) return null;
  const gym = gymInUse(state);
  const apply = (next: Workout) => save("workout", next, { local: true });
  const current = nextSet(w);
  const reopened = state.reopened?.id === w.id ? state.reopened : null;
  // The exercise in progress (or its whole superset) is open, the others closed; what the user opens
  // or closes by hand holds until the workout moves on.
  const block = current ? blockOf(w, current.exercise.id).map((e) => e.id) : [];
  const turn = turnId ?? "";
  const byHand = hand.turn === turn ? hand.open : {};
  const isOpen = (id: string) => byHand[id] ?? (reopened !== null || block.includes(id));
  const finish = async () => {
    if (!recordingSet(w.id) && !anyDone(w)) {
      if (reopened) void ask({ text: t("workout.finishEmpty") });
      else if (await ask({ text: t("workout.finishNothing"), action: t("workout.discard"), danger: true })) {
        // A set ticked on the watch while the question was open is not thrown away.
        const now = activeWorkout();
        if (now?.id === w.id && !anyDone(now)) drop();
      }
      return;
    }
    const text = current ? t(reopened ? "workout.saveConfirm" : "workout.finishConfirm") : reopened ? null : t("workout.finishAll");
    if (text && !(await ask({ text, action: t(reopened ? "workout.saveChanges" : "workout.finish") }))) return;
    // The watch may have ticked a set while the question was open.
    const now = activeWorkout();
    if (now?.id !== w.id) return;
    const done = finishWorkout(closeRecording(now), Date.now(), reopened?.ended_at, (e) => loggedName(e.exercise, state.exercises, naming));
    if (reopened) closeReopened();
    leaving.current = true;
    reportRest(null);
    save("workout", done);
    setActiveWorkout(null);
    if (!reopened) reportEvent(state.token, "workout.ended");
    navigate(`/history/${done.id}`, { replace: true });
  };
  const discard = async () => {
    if (!(await ask({ text: t(reopened ? "workout.discardChanges" : "workout.discardConfirm"), action: t(reopened ? "workout.undoChanges" : "workout.discard"), danger: true }))) return;
    // The watch may have finished it, or started another one, while the question was open.
    if (activeWorkout()?.id === w.id) drop();
  };
  const drop = () => {
    leaving.current = true;
    reportRest(null);
    discardLocalWorkout(w.id);
    if (!reopened) reportEvent(state.token, "workout.ended");
    navigate(reopened ? `/history/${w.id}` : "/", { replace: true });
  };
  return (
    <>
      <header className="bar back" ref={header}>
        <button className="ghost" onClick={() => goBack("/")} aria-label={t("common.back")}>
          <Icon name="back" />
        </button>
        <div className="time">{!reopened && <Elapsed workout={w} apply={apply} />}</div>
        <div className="actions">
          <AssistantButton />
          <button className="end" onClick={finish}>
            {t(reopened ? "routine.save" : "workout.finish")}
          </button>
        </div>
      </header>
      <main className="workout">
        <h1 className="workout-name">
          <input {...closesOnEnter} aria-label={t("common.name")} value={w.name} onChange={(e) => apply({ ...w, name: e.target.value })} />
        </h1>
        <Groups
          items={w.exercises}
          keyOf={(e) => e.id}
          ticks={!reopened}
          action={(block) => (
            <button className="more" aria-label={t("workout.supersetChange")} onClick={() => setOptions({ item: block[0]!, page: "superset" })}>
              <Icon name="more" size={24} />
            </button>
          )}
        >
          {(item, tag) => (
            <ExerciseCard
              key={item.id}
              workout={w}
              item={item}
              tag={tag}
              gym={gym}
              currentSetId={current?.set.id}
              open={isOpen(item.id)}
              waiting={reopened === null && !block.includes(item.id)}
              onOptions={(page) => setOptions({ item, page })}
              onToggle={() => setHand({ turn, open: { ...byHand, [item.id]: !isOpen(item.id) } })}
              apply={apply}
            />
          )}
        </Groups>
        <div className="workout-end">
          {w.exercises.length > 0 && (
            <button className="big" onClick={() => setPicking(true)}>
              <Icon name="plus" size={22} />
              {t("workout.addExercise")}
            </button>
          )}
          <textarea
            aria-label={t("workout.notes")}
            placeholder={t("workout.notes")}
            value={w.notes ?? ""}
            onChange={(e) => apply({ ...w, notes: e.target.value || null })}
          />
          <button className="big danger" onClick={discard}>
            {t(reopened ? "workout.undoChanges" : "workout.discard")}
          </button>
        </div>
      </main>
      <Dock gym={gym} workout={w} turn={turn} apply={apply} onFinish={finish} onAdd={() => setPicking(true)} />
      {options && (
        <ExerciseOptions
          workout={w}
          item={options.item}
          page={options.page}
          loads={loadsFor(gym, state.exercises.get(options.item.exercise.id))}
          apply={apply}
          onReplace={() => setReplacing(options.item.id)}
          onClosed={() => {
            setOptions(null);
            // Its button may have gone with the superset: who uses the keys stays on the exercise.
            const id = options.item.id;
            setTimeout(() => document.activeElement === document.body && document.querySelector<HTMLElement>(`#exercise-${id} .more`)?.focus({ preventScroll: true }), 50);
          }}
        />
      )}
      {replacing && (
        <ExercisePicker
          instead={state.exercises.get(w.exercises.find((e) => e.id === replacing)?.exercise.id ?? "")}
          taken={w.exercises.map((e) => e.exercise.id)}
          onClose={() => setReplacing(null)}
          onPick={(e) => {
            apply(replaceExercise(w, replacing, e, [...state.workouts.values()]));
            setReplacing(null);
          }}
        />
      )}
      {picking && (
        <ExercisePicker
          onClose={() => setPicking(false)}
          onPick={(e) => {
            const next = addExercise(w, e, [...state.workouts.values()], state.profile.default_rest_s ?? DEFAULT_REST_S);
            const added = next.exercises.at(-1)!.id;
            apply(next);
            setPicking(false);
            setHand({ turn: next.exercises.length === 1 ? added : turn, open: { ...byHand, [added]: true } });
            setTimeout(() => document.getElementById(`exercise-${added}`)?.scrollIntoView({ block: "start", behavior: "smooth" }));
          }}
        />
      )}
    </>
  );
}
