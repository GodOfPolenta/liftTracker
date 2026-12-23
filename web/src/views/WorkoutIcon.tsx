// SPDX-License-Identifier: AGPL-3.0-or-later
import { focus } from "../lib/focus";
import type { ExerciseRef } from "../lib/types";
import { ExerciseTile } from "../ui";
import { FocusFigure } from "./BodyMap";

/** Picture of the treadmill in the exercise drawings; the other machines have none yet. */
export const TREADMILL = { source_ref: "Walking_Treadmill" };

/**
 * What a workout looks like in a list: the area of the body it worked, or the picture of the
 * exercise when there was only one or none has known muscles (cardio).
 */
export function WorkoutIcon(props: { sets: Record<string, number>; exercises: Pick<ExerciseRef, "name" | "name_it" | "source_ref">[]; small?: boolean }) {
  const first = props.exercises[0];
  if (first && (props.exercises.length === 1 || !focus(props.sets))) return <ExerciseTile exercise={first} small={props.small} />;
  return (
    <span className={`tile ${props.small ? "small" : ""}`} aria-hidden="true">
      <FocusFigure sets={props.sets} />
    </span>
  );
}
