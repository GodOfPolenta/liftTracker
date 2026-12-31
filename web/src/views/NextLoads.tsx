// SPDX-License-Identifier: AGPL-3.0-or-later
// The loads for the next time, to write in the routine with one tap (docs/design.md, "Workout in progress").
import { useState } from "react";
import { gymInUse } from "../lib/gyms";
import { nowIso } from "../lib/ids";
import { lastOf, type NextLoad, nextLoads, withNextLoads } from "../lib/nextload";
import { other } from "../lib/other";
import { exerciseName } from "../lib/search";
import { getState, save } from "../lib/store";
import type { Routine, RoutineContent } from "../lib/types";
import type { Units } from "../lib/units";
import { useNameLocale, useStore, useT, useUnits } from "../ui";

/** "72.5 → 75 kg": the unit once, after the last number. */
const stepText = (s: { from: number; to: number }, u: Units) => `${u.load(s.from).replace(` ${u.mass}`, "")} → ${u.load(s.to)}`.replaceAll(" ", "\u00a0");

/** Just written, by routine: what it was, for whoever has second thoughts. Kept while the app is open and the routine stays so. */
const written = new Map<string, { workoutId: string; before: RoutineContent; after: string }>();

/** For a routine; `workoutId`: only when that workout is its last one, on the page of that workout. */
export function NextLoads(props: { routine: Routine | undefined; workoutId?: string }) {
  const state = useStore();
  const t = useT();
  const u = useUnits();
  const naming = useNameLocale();
  const [left, setLeft] = useState<string[]>([]);
  const { routine, workoutId } = props;
  if (!routine || other()) return null;
  const last = lastOf(routine.id, state.workouts.values());
  if (!last || (workoutId && last.id !== workoutId)) return null;
  const store = (content: RoutineContent) => save("routine", { ...(getState().routines.get(routine.id) ?? routine), content, comment: null, updated_at: nowIso() });
  const done = written.get(routine.id);
  if (done?.workoutId === last.id && done.after === JSON.stringify(routine.content)) {
    return (
      <section className="panel">
        <p role="status" className="sent">{t("next.written")}</p>
        <button
          onClick={() => {
            written.delete(routine.id);
            store(done.before);
          }}
        >
          {t("next.undo")}
        </button>
      </section>
    );
  }
  const offers = nextLoads(routine, { exercises: state.exercises, workouts: state.workouts.values(), proposals: state.proposals, gym: gymInUse(state) });
  if (offers.length === 0) return null;
  const chosen = offers.filter((o) => !left.includes(o.key));
  const row = (o: NextLoad) => {
    const mode = o.load_mode === "total" ? "" : ` ${t(`mode.${o.load_mode}`)}`;
    const used = u.load(o.used).replace(" ", "\u00a0") + mode;
    return (
      <span>
        <b>{exerciseName(state.exercises.get(o.exercise_id)!, naming)}</b>
        <span className="next-load">{o.steps.map((s) => stepText(s, u)).join(", ") + mode}</span>
        <small className="muted">{o.why === "done" ? t("next.done") : t(o.steps[0]!.to > o.used ? "next.usedAll" : "next.used", { load: used })}</small>
      </span>
    );
  };
  return (
    <section className="panel">
      <b>{t("next.title")}</b>
      {offers.map((o) =>
        offers.length === 1 ? (
          <div key={o.key}>{row(o)}</div>
        ) : (
          <label key={o.key} className="check top">
            <input type="checkbox" checked={!left.includes(o.key)} onChange={(e) => setLeft(e.target.checked ? left.filter((k) => k !== o.key) : [...left, o.key])} />
            {row(o)}
          </label>
        ),
      )}
      {/* On the page of the routine the main button is the one that starts the workout. */}
      <button
        className={workoutId ? "primary" : undefined}
        disabled={chosen.length === 0}
        onClick={() => {
          const after = withNextLoads(routine.content, chosen);
          written.set(routine.id, { workoutId: last.id, before: routine.content, after: JSON.stringify(after) });
          store(after);
        }}
      >
        {t("next.write")}
      </button>
    </section>
  );
}
