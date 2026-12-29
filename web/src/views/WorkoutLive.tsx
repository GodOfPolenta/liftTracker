// SPDX-License-Identifier: AGPL-3.0-or-later
import { canLink, groupKind } from "../lib/groups";
import { useCallback, useEffect, useRef, useState } from "react";
import { clock, minutes } from "../lib/format";
import { barbells, loadsFor, platesPerSide, stepLoad } from "../lib/plates";
import { reportRest } from "../lib/host";
import { pausedSince, trainedS } from "../lib/pause";
import { repsText } from "../lib/routine";
import { reportEvent } from "../lib/events";
import { loggedName } from "../lib/search";
import { type Fields, fieldsOf, hasRecording, isHeld, machineOf, namesMachine, shownDuration, storedDuration, timedText } from "../lib/tracking";
import { ask } from "../lib/question";
import { activeWorkout, closeReopened, discardLocalWorkout, save, setActiveWorkout } from "../lib/store";
import type { Exercise, Gym, LoadMode, Workout, WorkoutExercise, WorkoutSet } from "../lib/types";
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
  lastPerformance,
  moveExercise,
  type NextSet,
  nextSet,
  pauseWorkout,
  removeExercise,
  removeSet,
  replaceExercise,
  restState,
  resumeWorkout,
  runningSet,
  setLoadMode,
  setNumber,
  setSided,
  startTimer,
  stopTimer,
  sided,
  toggleSet,
  totalLoadKg,
  totalReps,
  leaveSuperset,
  linkNext,
  updateSet,
} from "../lib/workout";
import { closeRecording, openMachine, recordingSet, reportTick } from "../lib/treadmill";
import { closesOnEnter, Fold, goBack, Groups, Icon, LoadField, navigate, NumberField, SetTypeSelect, setsText, useNameLocale, useNow, useStore, useT, useUnits } from "../ui";
import { readySound } from "./Rest";
import { AssistantButton } from "./Chat";
import { ProposedChange } from "./ProposedChange";
import { ExercisePicker } from "./ExercisePicker";
import { setText } from "./setText";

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

function focusField(setId: string, field: "load" | "reps" | "time"): void {
  // After the row has been drawn with its fields.
  setTimeout(() => document.querySelector<HTMLInputElement>(`#set-${setId} .${field} input`)?.focus());
}

const focusReps = (setId: string) => focusField(setId, "reps");

/** The same for the seconds of a set held for a time and ticked without its timer. */
function missingTime(set: WorkoutSet, exercise: Exercise | undefined): boolean {
  return !set.completed && isHeld(exercise) && !set.duration_s;
}

const askedLoad = new Set<string>();

/** A set without the load of its exercise: its field opens once, a second tap takes the set as it is. */
function missingLoad(set: WorkoutSet, exercise: Exercise | undefined): boolean {
  if (set.completed || set.load_kg !== null || !fieldsOf(exercise).weight || askedLoad.has(set.id)) return false;
  askedLoad.add(set.id);
  return true;
}

/** The one place to look during a workout: the rest that is running, the set to do next, one button to tick it. */
function Dock(props: { workout: Workout; turn: string; apply: (next: Workout) => void; onFinish: () => void; onAdd: () => void }) {
  const t = useT();
  const u = useUnits();
  const naming = useNameLocale();
  const { workout: w } = props;
  const reopened = useStore().reopened?.id === w.id;
  const running = reopened ? null : runningSet(w);
  // Often enough for its seconds to change on time.
  const now = useNow(running ? 200 : 1000);
  const rest = reopened ? null : restState(w, now);
  const next = nextSet(w);
  const nextId = next?.set.id;
  const { turn } = props;
  const scrolledIn = useRef<string | undefined>(undefined);
  const restStart = rest && !rest.changeover && next ? rest.since : null;
  const restEnd = rest && restStart !== null ? restStart + rest.plannedS * 1000 : null;
  const exercises = useStore().exercises;
  const nextTitle = next ? loggedName(next.exercise.exercise, exercises, naming) : "";
  const nextText = next ? setText(next.set, u, t, exercises.get(next.exercise.exercise.id)) : "";
  useEffect(() => {
    reportRest(restStart !== null && restEnd !== null && restEnd > Date.now() ? { startMs: restStart, endMs: restEnd, title: nextTitle, text: nextText } : null);
  }, [restStart, restEnd, nextTitle, nextText]);
  useEffect(() => {
    // A new exercise is brought into view by the page; inside it, or its superset, only keep the next set visible.
    const moved = scrolledIn.current !== turn;
    scrolledIn.current = turn;
    if (nextId && !moved) document.getElementById(`set-${nextId}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [nextId, turn]);
  // The button keeps its place while its set changes: a double tap must not tick two.
  const tickedAt = useRef(0);
  const tick = (item: NextSet) => {
    if (Date.now() - tickedAt.current < 700) return;
    if (missingLoad(item.set, exercises.get(item.exercise.exercise.id))) return focusField(item.set.id, "load");
    if (missingReps(item.set, exercises.get(item.exercise.exercise.id))) return focusReps(item.set.id);
    if (missingTime(item.set, exercises.get(item.exercise.exercise.id))) return focusField(item.set.id, "time");
    tickedAt.current = Date.now();
    props.apply(toggleSet(w, item.exercise.id, item.set.id, Date.now(), !reopened));
  };
  const timed = !reopened && next !== null && isHeld(exercises.get(next.exercise.exercise.id));
  const begin = (item: NextSet) => {
    if (Date.now() - tickedAt.current < 700) return;
    if (missingLoad(item.set, exercises.get(item.exercise.exercise.id))) return focusField(item.set.id, "load");
    tickedAt.current = Date.now();
    readySound();
    props.apply(startTimer(w, item.exercise.id, item.set.id));
  };
  const stop = () => {
    if (Date.now() - tickedAt.current < 700) return;
    tickedAt.current = Date.now();
    props.apply(stopTimer(w));
  };
  if (running) {
    const ms = now - Date.parse(running.set.started_at!);
    const goal = running.set.duration_s ? t("workout.goal", { reps: clock(running.set.duration_s) }) : "";
    return (
      <div className="dock resting">
        <ProposedChange workout={w} onChosen={() => (tickedAt.current = Date.now())} />
        <div className="dock-info">
          <div className="grow" role="timer">
            <span className="count">
              {ms < 0 ? t("workout.getReady") : t("workout.holding")} <b>{ms < 0 ? Math.ceil(-ms / 1000) : clock(Math.floor(ms / 1000))}</b>
            </span>
            <span className="coming">{[nextTitle, goal].filter(Boolean).join(" · ")}</span>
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
        <ProposedChange workout={w} onChosen={() => (tickedAt.current = Date.now())} />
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
  const newExercise = next !== null && next.exercise.id !== lastCompleted(w)?.exercise.id;
  const warmup = next?.set.set_type === "warmup";
  let label = t("workout.ready");
  const changeover = rest?.changeover === true && next !== null;
  if (changeover) label = t("workout.nowSuperset");
  if (!next) label = t(w.exercises.length ? "workout.allDone" : "workout.noExercises");
  return (
    <div className={`dock ${resting ? "resting" : ""} ${resting && rest.remainingS <= 0 ? "over" : ""}`}>
      <ProposedChange workout={w} onChosen={() => (tickedAt.current = Date.now())} />
      <div className="dock-info">
        <div className="grow">
          {resting ? (
            <span className="count">
              {rest.remainingS > 0 ? t("workout.rest") : t("workout.restOver")} <b>{clock(Math.abs(rest.remainingS))}</b>
            </span>
          ) : (
            <span className="muted">{label}</span>
          )}
          {next && (resting || changeover) && (
            <span className="coming">
              {newExercise && `${nextTitle} · `}
              <span className="nowrap">{nextText}</span>
            </span>
          )}
          {next && !resting && !changeover && (
            <small>
              {nextText} · {nextTitle}
            </small>
          )}
        </div>
        {resting && (
          <>
            <button aria-label={t("a11y.restLess")} onClick={() => props.apply(adjustRest(w, -15))}>
              −15
            </button>
            <button aria-label={t("a11y.restMore")} onClick={() => props.apply(adjustRest(w, 15))}>
              +15
            </button>
          </>
        )}
      </div>
      {next && timed ? (
        <button className="primary big" onClick={() => begin(next)}>
          <Icon name="play" size={26} />
          {t(warmup ? "workout.startWarmup" : "workout.startSet", { n: setNumber(next.exercise, next.set) })}
        </button>
      ) : next ? (
        <button className="primary big big-tick" onClick={() => tick(next)}>
          <Icon name="check" size={26} />
          {t(warmup ? "workout.warmupDone" : "workout.setDone", { n: setNumber(next.exercise, next.set) })}
        </button>
      ) : w.exercises.length ? (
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

/** One set: a line to read, or large controls when it is the next one or the user is correcting it. */
function SetRow(props: {
  set: WorkoutSet;
  number: number;
  previous: WorkoutSet | undefined;
  loads: number[];
  mode: LoadMode;
  exercise: Exercise | undefined;
  fields: Fields;
  current: boolean;
  editing: boolean;
  /** It has a timer, not running now: it can also be ticked without. */
  timer: boolean;
  /** A bar, a machine or a cable: the load can only be the whole one. */
  plates: boolean;
  onEdit: () => void;
  onChange: (change: Partial<WorkoutSet>) => void;
  onToggle: () => void;
  onRemove: () => void;
  onMode: (mode: LoadMode) => void;
  onClose: () => void;
}) {
  const { set: s, fields } = props;
  const t = useT();
  const u = useUnits();
  const { onChange } = props;
  const previous = props.previous && `${t("workout.previous")} ${props.previous.load_kg !== null ? `${u.number(u.shownLoad(props.previous.load_kg))} × ` : ""}${props.previous.reps ?? timedText(props.previous, u)}`;
  const same = props.previous && setText(props.previous, u, t, props.exercise) === setText(s, u, t, props.exercise);
  const unit = fields.duration;
  const label = setLabel(s, props.number, t);
  if (!props.current && !props.editing) {
    return (
      <div id={`set-${s.id}`} className="set-row">
        <span className="n">{label}</span>
        <button className="value" aria-label={t("workout.editSet", { n: props.number })} onClick={props.onEdit}>
          <b>{setText(s, u, t, props.exercise)}</b>
          {!s.completed && previous && !same && <small>{previous}</small>}
        </button>
        <button className={`tick ${s.completed ? "on" : ""}`} aria-label={t("workout.done")} aria-pressed={s.completed} onClick={props.onToggle}>
          <Icon name="check" />
        </button>
      </div>
    );
  }
  return (
    <div id={`set-${s.id}`} className={`set-now ${props.current ? "current" : ""}`}>
      <div className="steppers">
        {fields.weight && (
          <div className="stepper load">
            <button aria-label={t("a11y.less")} onClick={() => onChange({ load_kg: stepLoad(props.loads, s.load_kg, -1, u.stepKg) })}>
              <Icon name="minus" size={22} />
            </button>
            <label>
              <LoadField
                value={s.load_kg}
                makes={props.loads}
                placeholder="–"
                onChange={(v) => onChange({ load_kg: v })}
                onEnter={() => focusReps(s.id)}
                onStep={(by) => onChange({ load_kg: stepLoad(props.loads, s.load_kg, by, u.stepKg) })}
              />
              {u.mass}
            </label>
            <button aria-label={t("a11y.more")} onClick={() => onChange({ load_kg: stepLoad(props.loads, s.load_kg, 1, u.stepKg) })}>
              <Icon name="plus" size={22} />
            </button>
          </div>
        )}
        {fields.reps && (
          <div className="stepper reps">
            <button aria-label={t("a11y.fewer")} onClick={() => onChange({ reps: Math.max(0, (s.reps ?? 1) - 1) })}>
              <Icon name="minus" size={22} />
            </button>
            <label>
              <NumberField
                value={s.reps}
                integer
                label={t("set.reps")}
                placeholder={repsText(s.planned) || "–"}
                onChange={(v) => onChange({ reps: v })}
                onEnter={(field) => {
                  field.blur();
                  if (props.current) props.onToggle();
                  else props.onClose();
                }}
                onStep={(by) => onChange({ reps: Math.max(0, (s.reps ?? 0) + by) })}
              />
              {t("set.reps")}
            </label>
            <button aria-label={t("a11y.moreReps")} onClick={() => onChange({ reps: (s.reps ?? 0) + 1 })}>
              <Icon name="plus" size={22} />
            </button>
          </div>
        )}
        {unit === "s" && (
          <div className="stepper time">
            <button aria-label={t("a11y.fewerSeconds")} onClick={() => onChange({ duration_s: Math.max(0, (s.duration_s ?? 0) - 5) || null })}>
              <Icon name="minus" size={22} />
            </button>
            <label>
              <NumberField
                integer
                value={shownDuration(s.duration_s, unit)}
                label={t(`set.${unit}`)}
                placeholder="–"
                onChange={(v) => onChange({ duration_s: storedDuration(v, unit) })}
                onStep={(by) => onChange({ duration_s: Math.max(0, (s.duration_s ?? 0) + 5 * by) || null })}
              />
              {t(`set.${unit}`)}
            </label>
            <button aria-label={t("a11y.moreSeconds")} onClick={() => onChange({ duration_s: (s.duration_s ?? 0) + 5 })}>
              <Icon name="plus" size={22} />
            </button>
          </div>
        )}
        {unit === "min" && (
          <label className="big-field time">
            <NumberField
              value={shownDuration(s.duration_s, unit)}
              label={t(`set.${unit}`)}
              placeholder="–"
              onChange={(v) => onChange({ duration_s: storedDuration(v, unit) })}
            />
            {t(`set.${unit}`)}
          </label>
        )}
        {fields.distance && (
          <label className="big-field">
            <NumberField
              value={s.distance_m == null ? null : u.shownDistance(s.distance_m)}
              label={u.distance}
              placeholder="–"
              onChange={(v) => onChange({ distance_m: v === null ? null : u.storedDistance(v) })}
            />
            {u.distance}
          </label>
        )}
      </div>
      <div className="set-hint">
        <SetTypeSelect type={s.set_type} position={props.number} onChange={(set_type) => onChange({ set_type })} />
        {hasRecording(s) && <span>{t("workout.fromMachine")}</span>}
        {fields.weight && s.load_kg !== null && <LoadHint set={s} mode={s.load_mode ?? props.mode} fixed={props.plates} onMode={props.onMode} />}
        {sided(s) && s.reps !== null && (
          <span>
            {s.reps} {t("set.eachSide")} = {totalReps(s)} {t("set.inAll")}
          </span>
        )}
        {previous && <span>{previous}</span>}
        {props.current && props.timer && <button onClick={props.onToggle}>{t("workout.withoutTimer")}</button>}
        {props.editing && !props.current && (
          <button className="danger" onClick={props.onRemove}>
            {t("workout.removeSet")}
          </button>
        )}
        {props.editing && (
          <button onClick={props.onClose}>
            {t("workout.editDone")}
          </button>
        )}
      </div>
    </div>
  );
}

/** What the number typed as load means, and the whole load it gives. A tap switches between the two readings. */
function LoadHint(props: { set: WorkoutSet; mode: LoadMode; fixed: boolean; onMode: (mode: LoadMode) => void }) {
  const t = useT();
  const u = useUnits();
  const { set: s, mode } = props;
  const whole = totalLoadKg({ ...s, load_mode: mode });
  if (mode === "total" && props.fixed) return null;
  return (
    <span>
      {mode === "per_side" || props.fixed ? (
        t(`mode.${mode}`)
      ) : (
        <button onClick={() => props.onMode(mode === "total" ? "per_hand" : "total")}>
          {t(`mode.${mode}`)} ⇄
        </button>
      )}
      {mode !== "total" && whole !== null && ` = ${u.load(whole)} ${t("set.inAll")}`}
    </span>
  );
}

function ExerciseCard(props: {
  workout: Workout;
  item: WorkoutExercise;
  gym: Gym | undefined;
  currentSetId: string | undefined;
  open: boolean;
  /** Its turn comes later: another exercise, outside its superset, is the one to do. */
  waiting: boolean;
  onToggle: () => void;
  onReplace: () => void;
  apply: (next: Workout) => void;
}) {
  const state = useStore();
  const t = useT();
  const u = useUnits();
  const naming = useNameLocale();
  const [options, setOptions] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const { workout: w, item } = props;
  const exercise = state.exercises.get(item.exercise.id);
  const mode = modeFor(exercise);
  const loads = loadsFor(props.gym, exercise);
  const work = item.sets.filter((s) => s.set_type !== "warmup");
  const doneCount = work.filter((s) => s.completed).length;
  const finished = item.sets.length > 0 && item.sets.every((s) => s.completed);
  const canWarm = work.some((s) => s.load_kg !== null) && !item.sets.some((s) => s.set_type === "warmup");
  const fields = fieldsOf(exercise);
  // An exercise this device does not have is known by the name in the workout.
  const machine = exercise ? machineOf(exercise) : namesMachine(item.exercise.name, item.exercise.name_it);
  const openRecorder = openMachine(machine);
  const machineSet = openRecorder ? item.sets.find((s) => !s.completed) : undefined;
  // Which later sets take the same correction is decided when it begins, see followersOf.
  const following = useRef<{ set: string; sets: Followers } | null>(null);
  const correct = (setId: string, change: Partial<WorkoutSet>) => {
    const before = following.current?.set === setId ? following.current.sets : undefined;
    const sets = followersOf(w, item.id, setId, before);
    following.current = { set: setId, sets };
    props.apply(updateSet(w, item.id, setId, change, mode, Date.now(), sets));
  };
  useEffect(() => setEditing(null), [props.currentSetId]);
  const previous = lastPerformance([...state.workouts.values()], item.exercise.id, w.started_at).filter((s) => s.set_type !== "warmup");
  const bar = props.gym && exercise?.equipment_kinds.includes("barbell") ? barbells(props.gym)[0] : undefined;
  const whole = exercise !== undefined && wholeLoad(exercise);
  const onBar = (s: WorkoutSet) => bar !== undefined && (s.load_mode ?? mode) === "total";
  const plateText = (s: WorkoutSet | undefined): string | null => {
    if (!s || !bar || !props.gym || s.load_kg === null || !onBar(s)) return null;
    const plates = platesPerSide(props.gym, s.load_kg, bar.bar_kg);
    if (plates === null) return t("workout.platesImpossible");
    return plates.length ? t("workout.perSide", { plates: plates.map((p) => u.number(u.shownLoad(p))).join(" + ") }) : t("workout.platesBarOnly");
  };
  /** Done sets are lost only after a yes; the watch may have changed the workout while the question was open. */
  const lose = async (done: boolean, action: string, change: (now: Workout) => Workout) => {
    if (done && !(await ask({ text: t("workout.removeDone"), action, danger: true }))) return;
    const now = activeWorkout();
    if (now?.id === w.id) props.apply(change(now));
  };
  const remove = (s: WorkoutSet) => void lose(s.completed, t("workout.removeSet"), (now) => removeSet(now, item.id, s.id));
  /** A choice that is made once closes the options: the sets come back into view. */
  const choose = (next: Workout) => {
    setOptions(false);
    props.apply(next);
  };
  const currentSet = item.sets.find((s) => s.id === props.currentSetId);
  const place = w.exercises.findIndex((e) => e.id === item.id);
  const together = blockOf(w, item.id).length;
  const shown = item.sets.find((s) => !s.completed) ?? item.sets.at(-1);
  const plan = (shown?.set_type === "warmup" ? work[0] : shown)?.planned;
  const goal = repsText(plan) || timedText(plan ?? {}, u);
  const closedText = finished
    ? work.map((s) => setText(s, u, t, exercise).replaceAll(" ", "\u00a0")).join(" · ")
    : [doneCount > 0 ? t("workout.progress", { done: doneCount, sets: setsText(t, work.length) }) : setsText(t, work.length), goal, work[0]?.load_kg != null ? u.load(work[0].load_kg) : ""]
        .filter(Boolean)
        .join(" · ");
  const openText = [goal && t("workout.goal", { reps: goal }), plateText(shown)].filter(Boolean).join(" · ");
  let workIndex = 0;
  return (
    <Fold
      id={`exercise-${item.id}`}
      exercise={item.exercise}
      name={loggedName(item.exercise, state.exercises, naming)}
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
      {item.notes && <p className="muted">{item.notes}</p>}
      {machineSet && (
        <button className="big" onClick={() => {
            // The session is training: it does not wait for its end to resume the workout.
            if (pausedSince(w) !== null) props.apply(resumeWorkout(w));
            openRecorder?.(w.id, machineSet.id);
          }}>
          {t(machine === "treadmill" ? "workout.treadmill" : "workout.machine")}
        </button>
      )}
      {item.sets.map((s) => (
        <SetRow
          key={s.id}
          exercise={exercise}
          number={setNumber(item, s)}
          current={s.id === props.currentSetId}
          editing={editing === s.id}
          onEdit={() => setEditing(s.id)}
          set={s}
          previous={s.set_type === "warmup" ? undefined : (previous[workIndex++] ?? previous.at(-1))}
          loads={loads}
          mode={mode}
          fields={fields}
          timer={isHeld(exercise) && state.reopened?.id !== w.id && !s.started_at}
          plates={whole && (s.load_mode ?? mode) === "total"}
          onChange={(change) => correct(s.id, change)}
          onToggle={() => {
            if (missingLoad(s, exercise)) {
              setEditing(s.id);
              focusField(s.id, "load");
            } else if (missingReps(s, exercise)) {
              setEditing(s.id);
              focusReps(s.id);
            } else if (missingTime(s, exercise)) {
              setEditing(s.id);
              focusField(s.id, "time");
            } else {
              props.apply(toggleSet(w, item.id, s.id, Date.now(), state.reopened?.id !== w.id));
              reportTick(w.id, s.id, !s.completed);
            }
          }}
          onRemove={() => remove(s)}
          onClose={() => setEditing(null)}
          onMode={(next) => props.apply(setLoadMode(w, item.id, next))}
        />
      ))}
      <div className="tools">
        {props.waiting && !finished && item.sets.length > 0 && <button onClick={() => props.apply(doNow(w, item.id))}>{t("workout.doNow")}</button>}
        <button onClick={() => props.apply(addSet(w, item.id))}>{t("workout.addSet")}</button>
        <button aria-expanded={options} onClick={() => setOptions(!options)}>
          {t("workout.options")}
        </button>
      </div>
      {options && (
        <div className="tools">
          {!finished && <button onClick={props.onReplace}>{t("workout.replace")}</button>}
          {canWarm && <button onClick={() => choose(addWarmups(w, item.id, loads, Date.now(), u.stepKg))}>{t("workout.addWarmups")}</button>}
          {place > 0 && <button onClick={() => props.apply(moveExercise(w, item.id, -1))}>{t("workout.moveUp")}</button>}
          {place < w.exercises.length - 1 && <button onClick={() => props.apply(moveExercise(w, item.id, 1))}>{t("workout.moveDown")}</button>}
          {canLink(w.exercises, item) && <button onClick={() => choose(linkNext(w, item.id))}>{t("workout.linkNext")}</button>}
          {together > 1 && <button onClick={() => choose(leaveSuperset(w, item.id))}>{t(`workout.unlink.${groupKind(together)}`)}</button>}
          <button onClick={() => choose(setSided(w, item.id, !item.sets.some(sided)))}>
            {item.sets.some(sided) ? t("workout.repsWhole") : t("workout.repsEachSide")}
          </button>
          {currentSet && (
            <button className="danger" onClick={() => remove(currentSet)}>
              {t("workout.removeThis", { n: setLabel(currentSet, setNumber(item, currentSet), t) })}
            </button>
          )}
          <button
            className="danger"
            onClick={() => void lose(item.sets.some((s) => s.completed), t("workout.removeExercise"), (now) => removeExercise(now, item.id))}
          >
            {t("workout.removeExercise")}
          </button>
        </div>
      )}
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

export function WorkoutLive() {
  const state = useStore();
  const t = useT();
  const [picking, setPicking] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(null);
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
    // Opened with no workout in progress (for example from an old link): go home.
    if (!w && !leaving.current) navigate("/", { replace: true });
  }, [w]);
  if (!w) return null;
  const gym = state.profile.default_gym_id ? state.gyms.get(state.profile.default_gym_id) : [...state.gyms.values()][0];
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
    if (!recordingSet(w.id) && !w.exercises.some((e) => e.sets.some((s) => s.completed))) {
      void ask({ text: t("workout.finishEmpty") });
      return;
    }
    const text = current ? t(reopened ? "workout.saveConfirm" : "workout.finishConfirm") : reopened ? null : t("workout.finishAll");
    if (text && !(await ask({ text, action: t(reopened ? "workout.saveChanges" : "workout.finish") }))) return;
    // The watch may have ticked a set while the question was open.
    const now = activeWorkout();
    if (now?.id !== w.id) return;
    const done = finishWorkout(closeRecording(now), Date.now(), reopened?.ended_at);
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
          <button className="text" onClick={finish}>
            {t(reopened ? "routine.save" : "workout.finish")}
          </button>
        </div>
      </header>
      <main className="workout">
        <h1 className="workout-name">
          <input {...closesOnEnter} aria-label={t("common.name")} value={w.name} onChange={(e) => apply({ ...w, name: e.target.value })} />
        </h1>
        <Groups items={w.exercises} keyOf={(e) => e.id}>
          {(item) => (
            <ExerciseCard
              key={item.id}
              workout={w}
              item={item}
              gym={gym}
              currentSetId={current?.set.id}
              open={isOpen(item.id)}
              waiting={reopened === null && !block.includes(item.id)}
              onReplace={() => setReplacing(item.id)}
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
          <button className="link danger" onClick={discard}>
            {t(reopened ? "workout.undoChanges" : "workout.discard")}
          </button>
        </div>
      </main>
      <Dock workout={w} turn={turn} apply={apply} onFinish={finish} onAdd={() => setPicking(true)} />
      {replacing && (
        <ExercisePicker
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
