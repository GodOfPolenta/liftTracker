// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef } from "react";
import { clock } from "../lib/format";
import { host } from "../lib/host";
import { pausedSince } from "../lib/pause";
import { activeWorkout } from "../lib/store";
import { holdGoal, nextSet, restFrom, restState, runningSet, sideToHold } from "../lib/workout";
import { Icon, navigate, useNow, useStore, useT } from "../ui";

let audio: AudioContext | null = null;

/** iPhones let a page sound only after a touch: every tap during a workout keeps the sound ready. */
export function readySound(): void {
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") audio.resume().catch(() => undefined);
  } catch {
    // No audio: the countdown on screen is enough.
  }
}

function beep(): void {
  try {
    readySound();
    const ctx = audio!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // No audio: the countdown on screen is enough.
  }
  navigator.vibrate?.([200, 100, 200]);
}

/**
 * Rings at the end of a rest on every page, and on the pages other than the workout shows the way back to it.
 * The home page has its own way back, so there it is shown only with a time that runs.
 */
export function RestBar(props: { hidden: boolean; onlyRunning: boolean }) {
  const state = useStore();
  const w = activeWorkout(state);
  return w ? <Running workoutId={w.id} {...props} /> : null;
}

function Running(props: { workoutId: string; hidden: boolean; onlyRunning: boolean }) {
  const t = useT();
  const state = useStore();
  const w = state.workouts.get(props.workoutId)!;
  const timer = state.reopened?.id === w.id ? undefined : runningSet(w)?.set;
  const now = useNow(timer ? 200 : 1000, timer ? null : restFrom(w));
  const rest = state.reopened?.id === w.id ? null : restState(w, now);
  const running = rest && !rest.changeover && nextSet(w) ? rest : null;
  // Rings only for a rest seen running, however late the browser wakes the page up.
  const armed = useRef<number | null>(null);
  useEffect(() => {
    if (!running) armed.current = null;
    else if (running.remainingS > 0) armed.current = running.since;
    else if (armed.current === running.since) {
      armed.current = null;
      // Inside the app, the app's own notification gives the signal.
      if (!host()?.restStart) beep();
    }
  });
  // A timer rings when its time starts and at the goal. The app has no signal of its own for it.
  const begins = timer ? Date.parse(timer.started_at!) : null;
  const goal = timer ? holdGoal(timer) : null;
  const side = timer && sideToHold(timer);
  const seenAt = useRef(now);
  useEffect(() => {
    const signals = begins === null ? [] : [begins, ...(goal ? [begins + goal * 1000] : [])];
    if (signals.some((at) => seenAt.current < at && at <= now)) beep();
    seenAt.current = now;
  }, [begins, goal, now]);
  useEffect(() => {
    if (host()?.restStart) return;
    addEventListener("click", readySound);
    return () => removeEventListener("click", readySound);
  }, []);
  if (props.hidden || (props.onlyRunning && begins === null && !running)) return null;
  return (
    <button className="primary restbar" onClick={() => navigate("/workout")}>
      <span className="grow">{state.reopened?.id === w.id ? t("history.correcting", { name: w.name }) : w.name}</span>
      {pausedSince(w) !== null && <span>{t("workout.paused")}</span>}
      {begins !== null && (
        <span>
          {t(now < begins ? "workout.getReady" : side ? `workout.${side}` : "workout.holding")} <b>{now < begins ? Math.ceil((begins - now) / 1000) : clock(Math.floor((now - begins) / 1000))}</b>
        </span>
      )}
      {running && (
        <span>
          {running.remainingS > 0 ? t("workout.rest") : t("workout.restOver")} <b>{running.remainingS > 0 ? "" : "+"}{clock(Math.abs(running.remainingS))}</b>
        </span>
      )}
      <Icon name="next" size={20} />
    </button>
  );
}
