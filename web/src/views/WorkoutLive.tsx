// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef, useState } from "react";
import { clock, kg } from "../lib/format";
import { barbells, barbellTotals, dumbbellLoads, platesPerSide, plateSideLoads, stepLoad } from "../lib/plates";
import { exerciseName } from "../lib/search";
import { discardLocalWorkout, save, setActiveWorkout } from "../lib/store";
import type { Exercise, Gym, LoadMode, SetType, Workout, WorkoutExercise, WorkoutSet } from "../lib/types";
import {
  addExercise,
  addSet,
  DEFAULT_REST_S,
  finishWorkout,
  lastPerformance,
  moveExercise,
  removeExercise,
  removeSet,
  restState,
  toggleSet,
  updateSet,
} from "../lib/workout";
import { artFor } from "../lib/art";
import { type T, ExerciseArt, Media, navigate, NumberField, useLocale, useNow, useStore, useT } from "../ui";
import { ExercisePicker } from "./ExercisePicker";

const TYPES: SetType[] = ["warmup", "normal", "drop", "failure"];
const DUMBBELL = ["fixed_weight", "dumbbell_handle", "adjustable_dumbbell"];

function modeFor(exercise: Exercise | undefined): LoadMode {
  return exercise?.default_load_mode ?? "total";
}

function loadsFor(gym: Gym | undefined, exercise: Exercise | undefined, mode: LoadMode): number[] {
  if (!gym || !exercise) return [];
  if (mode === "total" && exercise.equipment_kinds.includes("barbell")) return barbellTotals(gym);
  if (mode === "per_hand" && exercise.equipment_kinds.some((k) => DUMBBELL.includes(k))) return dumbbellLoads(gym);
  if (mode === "per_side") return plateSideLoads(gym);
  return [];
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

function RestBar(props: { workout: Workout; t: T }) {
  const now = useNow();
  const rest = restState(props.workout, now);
  const rang = useRef<number | null>(null);
  useEffect(() => {
    if (rest && rest.remainingS <= 0 && rest.remainingS > -3 && rang.current !== rest.since) {
      rang.current = rest.since;
      beep();
    }
  });
  const elapsed = Math.round((now - Date.parse(props.workout.started_at)) / 1000);
  return (
    <div className={`rest ${rest && rest.remainingS <= 0 ? "over" : ""}`} aria-live="off">
      <span>
        {props.t("workout.elapsed")} {clock(elapsed)}
      </span>
      {rest && (
        <span className="count">
          {rest.remainingS > 0 ? props.t("workout.rest") : props.t("workout.restOver")} <b>{clock(Math.abs(rest.remainingS))}</b>
        </span>
      )}
    </div>
  );
}

function SetRow(props: {
  set: WorkoutSet;
  previous: WorkoutSet | undefined;
  loads: number[];
  mode: LoadMode;
  weighted: boolean;
  plates: string | null;
  onChange: (change: Partial<WorkoutSet>) => void;
  onToggle: () => void;
  onRemove: () => void;
}) {
  const { set: s } = props;
  const t = useT();
  const locale = useLocale();
  const target = s.planned
    ? [s.planned.reps_min, s.planned.reps_max].filter((v) => v !== null && v !== undefined).filter((v, i, a) => a.indexOf(v) === i).join("–")
    : "";
  return (
    <div className={`set ${s.completed ? "done" : ""} ${s.set_type}`}>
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
        {props.weighted && (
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
        <NumberField value={s.reps} integer label={t("set.reps")} placeholder={target || t("set.reps")} onChange={(v) => props.onChange({ reps: v })} />
        <button className={`tick ${s.completed ? "on" : ""}`} aria-label={t("workout.done")} aria-pressed={s.completed} onClick={props.onToggle}>
          ✓
        </button>
      </div>
      <div className="set-hint muted">
        {props.weighted && s.load_kg !== null && <span>{t(`mode.${s.load_mode ?? props.mode}`)}</span>}
        {props.plates && <span>{props.plates}</span>}
        {target && (
          <span>
            {t("workout.target")} {target}
          </span>
        )}
        {props.previous && (
          <span>
            {t("workout.previous")}: {props.previous.load_kg !== null ? `${kg(props.previous.load_kg, locale)} × ` : ""}
            {props.previous.reps ?? ""}
          </span>
        )}
        {!s.completed && (
          <button className="link" onClick={props.onRemove}>
            {t("workout.removeSet")}
          </button>
        )}
      </div>
    </div>
  );
}

function ExerciseCard(props: {
  workout: Workout;
  item: WorkoutExercise;
  gym: Gym | undefined;
  apply: (next: Workout) => void;
}) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const { workout: w, item } = props;
  const exercise = state.exercises.get(item.exercise.id);
  const mode = modeFor(exercise);
  const loads = loadsFor(props.gym, exercise, mode);
  const weighted = !exercise || exercise.tracking_type.startsWith("weight");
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
          {item.notes && <small className="muted">{item.notes}</small>}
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
          <button className="link danger" onClick={() => props.apply(removeExercise(w, item.id))}>
            {t("workout.removeExercise")}
          </button>
        </div>
      )}
      {item.sets.map((s) => (
        <SetRow
          key={s.id}
          set={s}
          previous={s.set_type === "warmup" ? undefined : (previous[workIndex++] ?? previous.at(-1))}
          loads={loads}
          mode={mode}
          weighted={weighted}
          plates={plateText(s)}
          onChange={(change) => props.apply(updateSet(w, item.id, s.id, change, mode))}
          onToggle={() => props.apply(toggleSet(w, item.id, s.id))}
          onRemove={() => props.apply(removeSet(w, item.id, s.id))}
        />
      ))}
      <button className="link" onClick={() => props.apply(addSet(w, item.id))}>
        + {t("workout.addSet")}
      </button>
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
  const finish = () => {
    if (!w.exercises.some((e) => e.sets.some((s) => s.completed))) {
      alert(t("workout.finishEmpty"));
      return;
    }
    if (!confirm(t("workout.finishConfirm"))) return;
    const done = finishWorkout(w);
    leaving.current = true;
    save("workout", done);
    setActiveWorkout(null);
    navigate(`/history/${done.id}`);
  };
  const discard = () => {
    if (!confirm(t("workout.discardConfirm"))) return;
    leaving.current = true;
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
      <RestBar workout={w} t={t} />
      <main className="workout">
        {w.exercises.map((item) => (
          <ExerciseCard key={item.id} workout={w} item={item} gym={gym} apply={apply} />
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
