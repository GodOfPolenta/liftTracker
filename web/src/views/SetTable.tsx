// SPDX-License-Identifier: AGPL-3.0-or-later
import { dates } from "../lib/format";
import { MUCH_SLOWER, type PushSummary, pushSummary } from "../lib/push";
import { timedText } from "../lib/tracking";
import type { WorkoutExercise, WorkoutSet } from "../lib/types";
import { setNumber } from "../lib/workout";
import { useLocale, useT, useUnits } from "../ui";

const done = (e: WorkoutExercise, warmup: boolean) => e.sets.filter((x) => x.completed && (x.set_type === "warmup") === warmup);
/** True when a set shows the speed the watch measured. */
export const showsSpeed = (e: WorkoutExercise) => e.sets.some((x) => x.completed && pushSummary(x.pushes) !== null);

const perSide = (x: WorkoutSet) => x.reps_left != null || x.reps_right != null;

/** A bar per rep, as tall as its speed against the fastest of the set; a gap where a rep was not measured whole. */
function Pushes(props: { speed: PushSummary; warmup: boolean }) {
  const t = useT();
  const { speeds, fastest, slowdown } = props.speed;
  const pitch = Math.min(6, 54 / speeds.length);
  const width = pitch * 0.66;
  const height = 16;
  const percent = Math.round(slowdown * 100);
  const measured = speeds.at(-1) !== null;
  const much = measured && !props.warmup && slowdown >= MUCH_SLOWER;
  return (
    <span className={much ? "pushes much" : "pushes"}>
      <svg width={pitch * speeds.length} height={height} aria-hidden="true">
        {speeds.map((v, i) => {
          const tall = v === null ? 2 : Math.max(2, (height * v) / fastest);
          return <rect key={i} className={v === null ? "gap" : undefined} x={i * pitch + pitch - width} y={height - tall} width={width} height={tall} />;
        })}
      </svg>
      <span aria-hidden="true">{measured ? `${percent}%` : "–"}</span>
      <span className="sr-only">{measured ? t("history.lastSlower", { percent }) : t("history.lastUnknown")}</span>
    </span>
  );
}

/** What was done in an exercise, one row per set, warm-ups first. */
export function SetTable(props: { item: WorkoutExercise; name: string }) {
  const t = useT();
  const u = useUnits();
  const locale = useLocale();
  const { item } = props;
  const warmups = done(item, true);
  const working = done(item, false);
  const sets = [...warmups, ...working];
  if (sets.length === 0) return null;
  const speeds = showsSpeed(item);
  const loads = sets.some((x) => x.load_kg !== null);
  // The time of sets held takes the place of the reps; beside reps or a distance it has the two last columns.
  const held = sets.some((x) => x.duration_s) && sets.every((x) => x.reps === null && !x.distance_m);
  // Said once above the column when it is the same for every set, else beside its load.
  const modes = new Set(sets.filter((x) => x.load_kg !== null).map((x) => x.load_mode ?? "total"));
  const [mode] = modes.size === 1 ? modes : [];
  const fast = (value: number) => value.toLocaleString(dates(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const row = (x: WorkoutSet) => {
    const speed = pushSummary(x.pushes);
    const time = timedText(x, u);
    const beside = held ? "" : time;
    return (
      <tr key={x.id}>
        <td>
          {setNumber(item, x)}
          {(x.set_type === "drop" || x.set_type === "failure") && ` ${t(`set.${x.set_type}`)}`}
        </td>
        <td>
          {x.load_kg !== null && u.number(u.shownLoad(x.load_kg))}
          {!mode && x.load_kg !== null && x.load_mode && <small>{t(`mode.${x.load_mode}`)}</small>}
        </td>
        <td>
          {x.reps ?? ((held && time) || (beside ? "" : "–"))}
          {perSide(x) && <small>{t("set.eachSide")}</small>}
        </td>
        {beside ? (
          <td colSpan={2}>{beside}</td>
        ) : (
          <>
            <td>{speed && fast(speed.fastest)}</td>
            <td>{speed && <Pushes speed={speed} warmup={x.set_type === "warmup"} />}</td>
          </>
        )}
      </tr>
    );
  };
  return (
    <div className="sets">
      <table aria-label={props.name}>
        <colgroup>
          <col />
          <col />
          <col />
          <col />
          <col />
        </colgroup>
        <thead>
          <tr>
            {/* "kg per side of the bar" is wider than its column: it takes the empty one before. */}
            <th scope="col" colSpan={2}>
              {loads && u.mass}
              {mode && mode !== "total" && ` ${t(`mode.${mode}`)}`}
            </th>
            <th scope="col">{held ? t("history.held") : sets.some((x) => x.reps !== null) && t("set.reps")}</th>
            <th scope="col">{speeds && "m/s"}</th>
            <th scope="col">{speeds && t("history.slowdown")}</th>
          </tr>
        </thead>
        {warmups.length > 0 && (
          <tbody className="warmups">
            <tr>
              <th scope="rowgroup" colSpan={5}>
                {t("set.warmup")}
              </th>
            </tr>
            {warmups.map(row)}
          </tbody>
        )}
        {working.length > 0 && <tbody>{working.map(row)}</tbody>}
      </table>
    </div>
  );
}
