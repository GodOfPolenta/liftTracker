// SPDX-License-Identifier: AGPL-3.0-or-later
import { capital } from "../lib/format";
import { other } from "../lib/other";
import { plannedMuscles, weekdaysOf } from "../lib/plan";
import { activeWorkout } from "../lib/store";
import type { Routine } from "../lib/types";
import { exerciseCount, navigate, useStore, useT } from "../ui";
import { begin } from "./Home";
import { useDays } from "./RoutineChanges";
import { WorkoutIcon } from "./WorkoutIcon";

/** A routine in a list: a tap opens it to look inside, only its button starts it. */
export function RoutineRow(props: { routine: Routine; note?: string }) {
  const state = useStore();
  const t = useT();
  const r = props.routine;
  const days = useDays()(weekdaysOf(r.content));
  const refs = r.content.exercises.flatMap((e) => {
    const x = state.exercises.get(e.exercise_id);
    return x ? [{ name: x.name_en, name_it: x.name_it, source_ref: x.source_ref }] : [];
  });
  return (
    <div className="row-with">
      <button className="row" onClick={() => navigate(`/routines/${r.id}`)}>
        <WorkoutIcon sets={plannedMuscles(r, state.exercises)} exercises={refs} />
        <span className="grow">
          <b>{r.name}</b>
          {days ? (
            <>
              <small>{`${capital(days)} · ${exerciseCount(t, r)}`}</small>
              {props.note && <small>{props.note}</small>}
            </>
          ) : (
            <small>{[exerciseCount(t, r), r.content.once ? t("routines.once") : props.note].filter(Boolean).join(" · ")}</small>
          )}
        </span>
      </button>
      {!activeWorkout(state) && !other() && (
        <button aria-label={`${t("home.start")}: ${r.name}`} onClick={() => begin(r, r.name)}>
          {t("home.start")}
        </button>
      )}
    </div>
  );
}
