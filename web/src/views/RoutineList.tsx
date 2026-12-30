// SPDX-License-Identifier: AGPL-3.0-or-later
import { clock } from "../lib/format";
import { setsText } from "../lib/routinediff";
import { exerciseName } from "../lib/search";
import type { Exercise, RoutineContent, RoutineExercise } from "../lib/types";
import { ExerciseTile, GroupTag, Groups, hasHowTo, HowToButton, useNameLocale, useStore, useT, useUnits } from "../ui";

/** The exercises of a routine to read: picture, sets, rest and note of each. `missing`: whose load is still to be chosen. */
export function RoutineList(props: { content: RoutineContent; exercises: Map<string, Exercise>; missing?: string[] }) {
  const t = useT();
  const u = useUnits();
  const naming = useNameLocale();
  const { token } = useStore();
  const line = (e: RoutineExercise) => {
    const warmups = e.sets.filter((s) => s.set_type === "warmup").length;
    // Beside the weight: it is that one which is a guess.
    const units = e.estimated ? { ...u, load: (kg: number) => `${u.load(kg)} (${t("routine.estimated")})` } : u;
    return [
      setsText(e.sets.filter((s) => s.set_type !== "warmup"), units, t, props.exercises.get(e.exercise_id)?.unilateral),
      props.missing?.includes(e.exercise_id) ? t("shared.noLoad") : "",
      warmups === 0 ? "" : t(warmups === 1 ? "routine.warmupOne" : "routine.warmups", { n: warmups }),
      !e.rest_s ? "" : t("routine.restFor", { time: clock(e.rest_s) }),
    ]
      .filter(Boolean)
      .join("\u00a0· ");
  };
  return (
    <>
      {props.content.notes?.trim() && <p className="written">{props.content.notes}</p>}
      <div className="rows planned">
        <Groups items={props.content.exercises} keyOf={(e) => e.key}>
          {(e, tag) => {
            const known = props.exercises.get(e.exercise_id);
            const name = known ? exerciseName(known, naming) : t("shared.unknownOne");
            return (
              <div key={e.key} className="row person">
                {token && known && hasHowTo(known, known) ? <HowToButton exercise={known} name={name} exerciseId={known.id} known={known} /> : <ExerciseTile exercise={known ?? { name }} />}
                <span className="grow">
                  <b>
                    <GroupTag tag={tag} />
                    {name}
                  </b>
                  <small>{line(e)}</small>
                  {e.notes?.trim() && <small className="written">{e.notes}</small>}
                </span>
              </div>
            );
          }}
        </Groups>
      </div>
    </>
  );
}
