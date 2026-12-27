// SPDX-License-Identifier: AGPL-3.0-or-later
import { dates } from "../lib/format";
import { pushSummary } from "../lib/push";
import { timedText } from "../lib/tracking";
import type { WorkoutExercise, WorkoutSet } from "../lib/types";
import { setNumber } from "../lib/workout";
import { useLocale, useT, useUnits } from "../ui";

const done = (e: WorkoutExercise, warmup: boolean) => e.sets.filter((x) => x.completed && (x.set_type === "warmup") === warmup);
const loaded = (e: WorkoutExercise) => done(e, false).some((x) => x.load_kg !== null);
/** True when a working set shows the speed the watch measured; that of the warm-ups is stored, not shown. */
export const showsSpeed = (e: WorkoutExercise) => done(e, false).some((x) => pushSummary(x.pushes) !== null);

const perSide = (x: WorkoutSet) => x.reps_left != null || x.reps_right != null;

/** Working sets without a load, in one line: a table would hold a single column. */
export function SetLine(props: { item: WorkoutExercise }) {
  const t = useT();
  const u = useUnits();
  const sets = done(props.item, false);
  if (sets.length === 0 || loaded(props.item) || showsSpeed(props.item)) return null;
  const reps = sets.some((x) => x.reps !== null);
  return (
    <span className="setline">
      {sets.map((x) => (
        <span key={x.id}>
          {x.set_type !== "normal" && <small>{t(`set.${x.set_type}`)} </small>}
          {[x.reps, timedText(x, u)].filter(Boolean).join(" · ") || "–"}
          {perSide(x) && <small> {t("set.eachSide")}</small>}
        </span>
      ))}
      {reps && <small>{t("set.reps")}</small>}
    </span>
  );
}

/** What was done in an exercise with a load: warm-ups in one line, then a row per working set. */
export function SetTable(props: { item: WorkoutExercise; name: string }) {
  const t = useT();
  const u = useUnits();
  const locale = useLocale();
  const { item } = props;
  const warmups = done(item, true);
  const sets = done(item, false);
  const speeds = showsSpeed(item);
  const table = sets.length > 0 && (loaded(item) || speeds);
  if (warmups.length === 0 && !table) return null;
  const load = (x: WorkoutSet) => (x.load_kg === null ? "" : u.number(u.shownLoad(x.load_kg)));
  // Said once above the column when it is the same for every set, else beside its load.
  const modes = new Set(sets.filter((x) => x.load_kg !== null).map((x) => x.load_mode ?? "total"));
  const [mode] = modes.size === 1 ? modes : [];
  const fast = (value: number) => value.toLocaleString(dates(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <div className="sets">
      {warmups.length > 0 && (
        <p className="warmups">
          <span>{t("set.warmup")}</span>
          {warmups.map((x) => (
            <span key={x.id}>{[load(x), [x.reps, timedText(x, u)].filter(Boolean).join(" · ")].filter(Boolean).join(" × ")}</span>
          ))}
        </p>
      )}
      {table && (
        <table aria-label={props.name}>
          <thead>
            <tr>
              <th scope="col" aria-label={t("history.set")} />
              <th scope="col">
                {u.mass}
                {mode && mode !== "total" && ` ${t(`mode.${mode}`)}`}
              </th>
              <th scope="col">{sets.some((x) => x.reps !== null) && t("set.reps")}</th>
              <th scope="col">{speeds && "m/s"}</th>
              <th scope="col">{speeds && t("history.slowdown")}</th>
            </tr>
          </thead>
          <tbody>
            {sets.map((x) => {
              const speed = pushSummary(x.pushes);
              const timed = timedText(x, u);
              return (
                <tr key={x.id}>
                  <td>
                    {setNumber(item, x)}
                    {x.set_type !== "normal" && ` ${t(`set.${x.set_type}`)}`}
                  </td>
                  <td>
                    {load(x)}
                    {!mode && x.load_kg !== null && x.load_mode && <small>{t(`mode.${x.load_mode}`)}</small>}
                  </td>
                  <td>
                    {x.reps ?? (timed ? "" : "–")}
                    {perSide(x) && <small>{t("set.eachSide")}</small>}
                  </td>
                  {timed ? (
                    <td colSpan={2}>{timed}</td>
                  ) : (
                    <>
                      <td>{speed && fast(speed.fastest)}</td>
                      <td>{speed && `${Math.round(speed.slowdown * 100)}%`}</td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
