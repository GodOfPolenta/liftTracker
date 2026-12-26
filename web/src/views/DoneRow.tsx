// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CardioPart } from "../lib/cardio";
import { weightsOf } from "../lib/cardio";
import { kg, minutes } from "../lib/format";
import { muscleSets } from "../lib/muscles";
import { loggedName } from "../lib/search";
import { shownKm } from "../lib/tracking";
import type { Workout } from "../lib/types";
import { summarize } from "../lib/workout";
import { ExerciseTile, useLocale, useNameLocale, useStore, useT } from "../ui";
import type { CardioSession } from "./Cardio";
import { TREADMILL, WorkoutIcon } from "./WorkoutIcon";

export type Done = { workout: Workout; part: CardioPart | null } | { cardio: CardioSession };

/**
 * Something that was done, in a list: picture, name and day on the left, its two numbers in a column on
 * the right, time first. `cardio` shows only the cardio of a workout that has weights too.
 */
export function DoneRow(props: { item: Done; day?: string; cardio?: boolean; onOpen: (path: string) => void }) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const naming = useNameLocale();
  const { item } = props;
  const time = (s: number | null | undefined) => (s ? minutes(s) : "");
  const far = (m: number | null | undefined) => (m ? `${kg(shownKm(m)!, locale)} km` : "");
  let path, picture, name, numbers;
  let under = "";
  if ("cardio" in item) {
    const c = item.cardio;
    path = `/cardio/${c.id}`;
    picture = <WorkoutIcon sets={{}} exercises={[{ name: c.name, ...TREADMILL }]} />;
    name = c.name;
    numbers = [time(c.summary?.duration_s), far(c.summary?.distance_m)];
  } else {
    const { workout: w, part } = item;
    path = `/history/${w.id}`;
    name = w.name;
    if (part && (part.only || props.cardio)) {
      const first = part.exercises[0]!.exercise;
      picture = <ExerciseTile exercise={first} tall />;
      if (!part.only) {
        name = loggedName(first, state.exercises, naming);
        under = w.name;
      }
      numbers = [time(part.durationS), far(part.distanceM)];
    } else {
      const s = summarize(w);
      picture = <WorkoutIcon sets={muscleSets([w], state.exercises)} exercises={w.exercises.map((e) => e.exercise)} />;
      numbers = [
        s.durationS === null ? t("history.inProgress") : minutes(s.durationS),
        s.volumeKg > 0 ? `${kg(s.volumeKg, locale)} kg` : `${summarize(weightsOf(w, state.exercises)).sets} ${t("home.sets")}`,
      ];
    }
    if (state.pending.has(`workout:${w.id}`)) under = [under, "↑"].filter(Boolean).join(" · ");
  }
  const [first, second] = numbers.filter(Boolean);
  return (
    <button className="row" onClick={() => props.onOpen(path)}>
      {picture}
      <span className="grow">
        <b>{name}</b>
        {(props.day || under) && <small>{[props.day, under].filter(Boolean).join(" · ")}</small>}
      </span>
      {first && (
        <span className="numbers">
          <span>{first}</span>
          {second && <small>{second}</small>}
        </span>
      )}
    </button>
  );
}
