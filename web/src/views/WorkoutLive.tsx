// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef, useState } from "react";
import { clock, kg } from "../lib/format";
import { barbells, loadsFor, platesPerSide, stepLoad } from "../lib/plates";
import { host, reportRest } from "../lib/host";
import { exerciseName } from "../lib/search";
import { type Fields, fieldsOf, hasRecording, isTreadmill, shownDuration, shownKm, storedDuration, timedText } from "../lib/tracking";
import { discardLocalWorkout, save, setActiveWorkout } from "../lib/store";
import type { Exercise, Gym, LoadMode, SetType, Workout, WorkoutExercise, WorkoutSet } from "../lib/types";
import {
  addExercise,
  addSet,
  addWarmups,
  adjustRest,
  DEFAULT_REST_S,
  finishWorkout,
  lastPerformance,
  moveExercise,
  nextSet,
  removeExercise,
  removeSet,
  restState,
  setLoadMode,
  setSided,
  sided,
  toggleSet,
  toggleSuperset,
  totalLoadKg,
  totalReps,
  updateSet,
} from "../lib/workout";
import { artFor } from "../lib/art";
import { ExerciseArt, Media, navigate, NumberField, useLocale, useNow, useStore, useT } from "../ui";
import { ExercisePicker } from "./ExercisePicker";

const TYPES: SetType[] = ["warmup", "normal", "drop", "failure"];

function modeFor(exercise: Exercise | undefined): LoadMode {
  return exercise?.default_load_mode ?? "total";
}

function setText(s: WorkoutSet, locale: Parameters<typeof kg>[1], t: ReturnType<typeof useT>): string {
  const mode = s.load_mode && s.load_mode !== "total" ? ` ${t(`mode.${s.load_mode}`)}` : "";
  const load = s.load_kg !== null ? `${kg(s.load_kg, locale)} kg${mode} × ` : "";
  const timed = timedText(s, locale);
  if (timed && s.reps === null) return `${load}${timed}`;
  return `${load}${s.reps ?? "–"}${sided(s) ? ` ${t("set.eachSide")}` : ""}`;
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

function beep(): void {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
    osc.onended = () => void ctx.close();
  } catch {
    // No audio: the countdown on screen is enough.
  }
  navigator.vibrate?.([200, 100, 200]);
}

/** The one place to look during a workout: the rest that is running, the set to do next, one button to tick it. */
function Dock(props: { workout: Workout; apply: (next: Workout) => void; onFinish: () => void }) {
  const t = useT();
  const locale = useLocale();
  const now = useNow();
  const { workout: w } = props;
  const rest = restState(w, now);
  const next = nextSet(w);
  const rang = useRef<number | null>(null);
  useEffect(() => {
    if (rest && !rest.changeover && rest.remainingS <= 0 && rest.remainingS > -3 && rang.current !== rest.since) {
      rang.current = rest.since;
      // Inside the app, the app's own notification gives the signal.
      if (!host()?.restStart) beep();
    }
  });
  const nextId = next?.set.id;
  const restEnd = rest && !rest.changeover && next ? rest.since + rest.plannedS * 1000 : null;
  const nextTitle = next ? exerciseName(next.exercise.exercise, locale) : "";
  const nextText = next ? setText(next.set, locale, t) : "";
  useEffect(() => {
    reportRest(restEnd !== null && restEnd > Date.now() ? { endMs: restEnd, title: nextTitle, text: nextText } : null);
  }, [restEnd, nextTitle, nextText]);
  useEffect(() => {
    if (nextId) document.getElementById(`set-${nextId}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [nextId]);
  const resting = rest !== null && !rest.changeover && next !== null;
  const elapsed = Math.round((now - Date.parse(w.started_at)) / 1000);
  let label = t("workout.next");
  if (rest?.changeover) label = t("workout.nowSuperset");
  if (!next) label = t("workout.allDone");
  return (
    <div className={`dock ${resting && rest.remainingS <= 0 ? "over" : ""}`}>
      <div className="dock-info">
        <div className="grow">
          <div className="dock-top">
            {resting ? (
              <span className="count">
                {rest.remainingS > 0 ? t("workout.rest") : t("workout.restOver")} <b>{clock(Math.abs(rest.remainingS))}</b>
              </span>
            ) : (
              <span className="muted">{label}</span>
            )}
            <span className="muted">{clock(elapsed)}</span>
          </div>
          {next && (
            <div className="dock-next">
              <b>{exerciseName(next.exercise.exercise, locale)}</b>
              <span>
                {next.set.set_type === "warmup" ? `${t("set.warmup")} · ` : ""}
                {setText(next.set, locale, t)}
              </span>
            </div>
          )}
        </div>
        {resting && (
          <>
            <button className="step" aria-label={t("a11y.restLess")} onClick={() => props.apply(adjustRest(w, -15))}>
              −15
            </button>
            <button className="step" aria-label={t("a11y.restMore")} onClick={() => props.apply(adjustRest(w, 15))}>
              +15
            </button>
          </>
        )}
      </div>
      {next ? (
        <button className="tick big-tick" aria-label={t("workout.done")} onClick={() => props.apply(toggleSet(w, next.exercise.id, next.set.id))}>
          ✓
        </button>
      ) : (
        <button className="primary" onClick={props.onFinish}>
          {t("workout.finish")}
        </button>
      )}
    </div>
  );
}

function SetRow(props: {
  set: WorkoutSet;
  previous: WorkoutSet | undefined;
  loads: number[];
  mode: LoadMode;
  fields: Fields;
  current: boolean;
  editing: boolean;
  plates: string | null;
  onChange: (change: Partial<WorkoutSet>) => void;
  onToggle: () => void;
  onRemove: () => void;
  onMode: (mode: LoadMode) => void;
  /** Opens the app's treadmill screen for this set, where there is one. */
  onTreadmill?: () => void;
}) {
  const { set: s, fields } = props;
  const t = useT();
  const locale = useLocale();
  const unit = fields.duration;
  const target = s.planned && fields.reps
    ? [s.planned.reps_min, s.planned.reps_max].filter((v) => v !== null && v !== undefined).filter((v, i, a) => a.indexOf(v) === i).join("–")
    : "";
  return (
    <div id={`set-${s.id}`} className={`set ${s.completed ? "done" : ""} ${props.current ? "current" : ""} ${s.set_type}`}>
      <div className="set-line">
        <select
          className="type"
          aria-label={t("set.type")}
          value={s.set_type}
          onChange={(e) => props.onChange({ set_type: e.target.value as SetType })}
        >
          {TYPES.map((type) => (
            <option key={type} value={type}>
              {type === "normal" ? String(s.position) : t(`set.${type}`).slice(0, 1)}
            </option>
          ))}
        </select>
        {fields.weight && (
          <>
            <button className="step" aria-label={t("a11y.less")} onClick={() => props.onChange({ load_kg: stepLoad(props.loads, s.load_kg, -1) })}>
              −
            </button>
            <NumberField value={s.load_kg} label={t("set.kg")} placeholder={t("set.kg")} onChange={(v) => props.onChange({ load_kg: v })} />
            <button className="step" aria-label={t("a11y.more")} onClick={() => props.onChange({ load_kg: stepLoad(props.loads, s.load_kg, 1) })}>
              +
            </button>
            <span className="x">×</span>
          </>
        )}
        {fields.reps && (
          <NumberField value={s.reps} integer label={t("set.reps")} placeholder={target || t("set.reps")} onChange={(v) => props.onChange({ reps: v })} />
        )}
        {unit && (
          <NumberField
            value={shownDuration(s.duration_s, unit)}
            label={t(`set.${unit}`)}
            placeholder={t(`set.${unit}`)}
            onChange={(v) => props.onChange({ duration_s: storedDuration(v, unit) })}
          />
        )}
        {fields.distance && (
          <NumberField
            value={shownKm(s.distance_m)}
            label={t("set.km")}
            placeholder={t("set.km")}
            onChange={(v) => props.onChange({ distance_m: v === null ? null : Math.round(v * 1000) })}
          />
        )}
        <button className={`tick ${s.completed ? "on" : ""}`} aria-label={t("workout.done")} aria-pressed={s.completed} onClick={props.onToggle}>
          ✓
        </button>
      </div>
      {props.onTreadmill && !s.completed && (
        <button className="treadmill" onClick={props.onTreadmill}>
          {t("workout.treadmill")}
        </button>
      )}
      <div className="set-hint muted">
        {unit && <span>{[t(`set.${unit}`), fields.distance ? t("set.km") : ""].filter(Boolean).join(" · ")}</span>}
        {hasRecording(s) && <span>{t("workout.fromTreadmill")}</span>}
        {fields.weight && s.load_kg !== null && <LoadHint set={s} mode={s.load_mode ?? props.mode} fixed={props.plates !== null} onMode={props.onMode} />}
        {sided(s) && s.reps !== null && (
          <span>
            {s.reps} {t("set.eachSide")} = {totalReps(s)} {t("set.inAll")}
          </span>
        )}
        {props.plates && <span>{props.plates}</span>}
        {target && (
          <span>
            {t("workout.target")} {target}
          </span>
        )}
        {props.previous && (
          <span>
            {t("workout.previous")}: {props.previous.load_kg !== null ? `${kg(props.previous.load_kg, locale)} × ` : ""}
            {props.previous.reps ?? timedText(props.previous, locale)}
          </span>
        )}
        {props.editing && !s.completed && (
          <button className="link" onClick={props.onRemove}>
            {t("workout.removeSet")}
          </button>
        )}
      </div>
    </div>
  );
}

/** What the number typed as load means, and the whole load it gives. A tap switches between the two readings. */
function LoadHint(props: { set: WorkoutSet; mode: LoadMode; fixed: boolean; onMode: (mode: LoadMode) => void }) {
  const t = useT();
  const locale = useLocale();
  const { set: s, mode } = props;
  const whole = totalLoadKg({ ...s, load_mode: mode });
  return (
    <span>
      {mode === "per_side" || props.fixed ? (
        t(`mode.${mode}`)
      ) : (
        <button className="link mode" onClick={() => props.onMode(mode === "total" ? "per_hand" : "total")}>
          {t(`mode.${mode}`)} ⇄
        </button>
      )}
      {mode !== "total" && whole !== null && ` = ${kg(whole, locale)} kg ${t("set.inAll")}`}
    </span>
  );
}

function ExerciseCard(props: {
  workout: Workout;
  item: WorkoutExercise;
  gym: Gym | undefined;
  currentSetId: string | undefined;
  apply: (next: Workout) => void;
}) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const { workout: w, item } = props;
  const exercise = state.exercises.get(item.exercise.id);
  const mode = modeFor(exercise);
  const loads = loadsFor(props.gym, exercise);
  const finished = item.sets.length > 0 && item.sets.every((s) => s.completed);
  const folded = finished && !open;
  const canWarm = item.sets.some((s) => s.set_type !== "warmup" && s.load_kg !== null) && !item.sets.some((s) => s.set_type === "warmup");
  const fields = fieldsOf(exercise);
  const treadmill = isTreadmill(exercise) ? host()?.treadmillOpen : undefined;
  const previous = lastPerformance([...state.workouts.values()], item.exercise.id, w.started_at).filter((s) => s.set_type !== "warmup");
  const bar = props.gym && exercise?.equipment_kinds.includes("barbell") ? barbells(props.gym)[0] : undefined;
  let workIndex = 0;
  const plateText = (s: WorkoutSet): string | null => {
    if (!bar || !props.gym || s.load_kg === null || (s.load_mode ?? mode) !== "total") return null;
    const plates = platesPerSide(props.gym, s.load_kg, bar.bar_kg);
    if (plates === null) return t("workout.platesImpossible");
    return `${t("workout.plates")}: ${plates.length ? plates.map((p) => kg(p, locale)).join(" + ") : t("workout.platesBarOnly")}`;
  };
  return (
    <section className={`card exercise ${item.superset_group != null ? "superset" : ""}`}>
      <div className="row-line">
        <ExerciseArt src={artFor(item.exercise)} initial={item.exercise.name} />
        <button className="grow left" onClick={() => setOpen(!open)} aria-expanded={open}>
          <b>{exerciseName(item.exercise, locale)}</b>
          {item.superset_group != null && <small className="chip">{t("workout.superset")}</small>}
          {item.notes && !folded && <small className="muted">{item.notes}</small>}
          {folded && (
            <small className="muted">
              ✓{" "}
              {item.sets
                .filter((s) => s.set_type !== "warmup")
                .map((s) => setText(s, locale, t))
                .join(" · ")}
            </small>
          )}
        </button>
      </div>
      {open && (
        <div className="tools">
          <Media exerciseId={item.exercise.id} mediaRef={exercise?.media_ref} art={artFor(item.exercise)} />
          <button className="link" onClick={() => props.apply(moveExercise(w, item.id, -1))}>
            {t("workout.moveUp")}
          </button>
          <button className="link" onClick={() => props.apply(moveExercise(w, item.id, 1))}>
            {t("workout.moveDown")}
          </button>
          {(item.superset_group != null || w.exercises.at(-1)?.id !== item.id) && (
            <button className="link" onClick={() => props.apply(toggleSuperset(w, item.id))}>
              {item.superset_group != null ? t("workout.unlink") : t("workout.linkNext")}
            </button>
          )}
          <button className="link" onClick={() => props.apply(setSided(w, item.id, !item.sets.some(sided)))}>
            {item.sets.some(sided) ? t("workout.repsWhole") : t("workout.repsEachSide")}
          </button>
          <button className="link danger" onClick={() => props.apply(removeExercise(w, item.id))}>
            {t("workout.removeExercise")}
          </button>
        </div>
      )}
      {!folded && canWarm && (
        <button className="link" onClick={() => props.apply(addWarmups(w, item.id, loads))}>
          + {t("workout.addWarmups")}
        </button>
      )}
      {!folded && item.sets.map((s) => (
        <SetRow
          key={s.id}
          current={s.id === props.currentSetId}
          editing={open}
          set={s}
          previous={s.set_type === "warmup" ? undefined : (previous[workIndex++] ?? previous.at(-1))}
          loads={loads}
          mode={mode}
          fields={fields}
          plates={plateText(s)}
          onChange={(change) => props.apply(updateSet(w, item.id, s.id, change, mode))}
          onToggle={() => props.apply(toggleSet(w, item.id, s.id))}
          onRemove={() => props.apply(removeSet(w, item.id, s.id))}
          onMode={(next) => props.apply(setLoadMode(w, item.id, next))}
          onTreadmill={treadmill && (() => host()?.treadmillOpen?.(w.id, s.id))}
        />
      ))}
      {!folded && (
        <button className="link" onClick={() => props.apply(addSet(w, item.id))}>
          + {t("workout.addSet")}
        </button>
      )}
    </section>
  );
}

export function WorkoutLive() {
  const state = useStore();
  const t = useT();
  const [picking, setPicking] = useState(false);
  useWakeLock();
  const w = state.activeWorkoutId ? state.workouts.get(state.activeWorkoutId) : undefined;
  const leaving = useRef(false);
  useEffect(() => {
    // Opened with no workout in progress (for example from an old link): go home.
    if (!w && !leaving.current) navigate("/");
  }, [w]);
  if (!w) return null;
  const gym = state.profile.default_gym_id ? state.gyms.get(state.profile.default_gym_id) : [...state.gyms.values()][0];
  const apply = (next: Workout) => save("workout", next, { local: true });
  const current = nextSet(w);
  const finish = () => {
    if (!w.exercises.some((e) => e.sets.some((s) => s.completed))) {
      alert(t("workout.finishEmpty"));
      return;
    }
    if (!confirm(t("workout.finishConfirm"))) return;
    const done = finishWorkout(w);
    leaving.current = true;
    reportRest(null);
    save("workout", done);
    setActiveWorkout(null);
    navigate(`/history/${done.id}`);
  };
  const discard = () => {
    if (!confirm(t("workout.discardConfirm"))) return;
    leaving.current = true;
    reportRest(null);
    discardLocalWorkout(w.id);
    navigate("/");
  };
  return (
    <>
      <header className="bar">
        <button className="ghost" onClick={() => navigate("/")} aria-label={t("common.back")}>
          ‹
        </button>
        <input className="title" aria-label={t("common.name")} value={w.name} onChange={(e) => apply({ ...w, name: e.target.value })} />
        <div className="actions">
          <button className="primary" onClick={finish}>
            {t("workout.finish")}
          </button>
        </div>
      </header>
      <main className="workout">
        {w.exercises.map((item) => (
          <ExerciseCard key={item.id} workout={w} item={item} gym={gym} currentSetId={current?.set.id} apply={apply} />
        ))}
        <button className="primary big" onClick={() => setPicking(true)}>
          + {t("workout.addExercise")}
        </button>
        <textarea
          aria-label={t("workout.notes")}
          placeholder={t("workout.notes")}
          value={w.notes ?? ""}
          onChange={(e) => apply({ ...w, notes: e.target.value || null })}
        />
        <button className="link danger" onClick={discard}>
          {t("workout.discard")}
        </button>
      </main>
      <Dock workout={w} apply={apply} onFinish={finish} />
      {picking && (
        <ExercisePicker
          onClose={() => setPicking(false)}
          onPick={(e) => {
            apply(addExercise(w, e, [...state.workouts.values()], state.profile.default_rest_s ?? DEFAULT_REST_S));
            setPicking(false);
          }}
        />
      )}
    </>
  );
}
