// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef } from "react";
import { clock } from "../lib/format";
import { host } from "../lib/host";
import { nextSet, restState } from "../lib/workout";
import { Icon, navigate, useNow, useStore, useT } from "../ui";

let audio: AudioContext | null = null;

/** iPhones let a page sound only after a touch: every tap during a workout keeps the sound ready. */
function readySound(): void {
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

/** Rings at the end of a rest on every page, and on the pages other than the workout shows the way back to it. */
export function RestBar(props: { hidden: boolean }) {
  const state = useStore();
  const w = state.activeWorkoutId ? state.workouts.get(state.activeWorkoutId) : undefined;
  return w ? <Running workoutId={w.id} hidden={props.hidden} /> : null;
}

function Running(props: { workoutId: string; hidden: boolean }) {
  const t = useT();
  const now = useNow();
  const state = useStore();
  const w = state.workouts.get(props.workoutId)!;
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
  useEffect(() => {
    if (host()?.restStart) return;
    addEventListener("click", readySound);
    return () => removeEventListener("click", readySound);
  }, []);
  if (props.hidden) return null;
  return (
    <button className="primary restbar" onClick={() => navigate("/workout")}>
      <span className="grow">{w.name}</span>
      {running && (
        <span>
          {running.remainingS > 0 ? t("workout.rest") : t("workout.restOver")} <b>{clock(Math.abs(running.remainingS))}</b>
        </span>
      )}
      <Icon name="next" size={20} />
    </button>
  );
}
