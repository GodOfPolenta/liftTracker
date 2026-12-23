// SPDX-License-Identifier: AGPL-3.0-or-later
import { mainSide } from "../lib/focus";
import type { ExerciseRef } from "../lib/types";
import { ExerciseTile } from "../ui";
import { MainFigure } from "./BodyMap";

/** Picture of the treadmill in the exercise icons; the other machines have none yet. */
export const TREADMILL = { source_ref: "Walking_Treadmill" };

/**
 * What a workout looks like in a list: the whole body with the muscles it worked, or the picture
 * of the exercise when there was only one or none has known muscles (cardio).
 */
export function WorkoutIcon(props: { sets: Record<string, number>; exercises: Pick<ExerciseRef, "name" | "name_it" | "source_ref">[]; small?: boolean }) {
  const first = props.exercises[0];
  if (first && (props.exercises.length === 1 || !mainSide(props.sets))) return <ExerciseTile exercise={first} small={props.small} tall />;
  return (
    <span className={`tile tall ${props.small ? "small" : ""}`} aria-hidden="true">
      <MainFigure sets={props.sets} />
    </span>
  );
}
