// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from "react";
import { dates } from "../lib/format";
import { nowIso, uuidv7 } from "../lib/ids";
import { bestSet, hasTable, lastWeighed, levelOf, LEVELS, liftOf, limitsAt, type Sex, SOURCE } from "../lib/level";
import { LOCAL_BUILD } from "../lib/local";
import { other } from "../lib/other";
import { save } from "../lib/store";
import type { Measurement } from "../lib/types";
import { NumberField, useLocale, useStore, useT, useUnits } from "../ui";
import { useStats } from "./Progress";

const MIN_KG = 25;
const MAX_KG = 350;

/** Beginner to top, among people of the same sex and weight who log the lift (docs/stats.md, "Strength level").
 *  Nothing for a lift nobody measured, or not done in the last year. */
export function StrengthLevel(props: { id: string }) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const u = useUnits();
  const [open, setOpen] = useState(false);
  const lift = liftOf(state.exercises.get(props.id));
  const best = lift && bestSet(state.workouts.values(), props.id, Date.now());
  // A friend does not see body weight, so no level either.
  const shown = lift && best && other()?.level !== "friend";
  const online = shown && !LOCAL_BUILD;
  const typed = useStats<{ measurements: Measurement[] }>(online ? "/api/v1/measurements" : null);
  const scale = useStats<{ records: { start_at: string; data: { kg?: number } }[] }>(online ? "/api/v1/health/records?type=body_mass&limit=1" : null);
  if (!shown) return null;
  if (online && ((!typed.data && !typed.failed) || (!scale.data && !scale.failed))) return null;

  const weighed = lastWeighed([...state.measurements.values(), ...(typed.data?.measurements ?? [])], scale.data?.records ?? []);
  const sex: Sex | null = state.profile.sex === "female" || state.profile.sex === "male" ? state.profile.sex : null;
  if (sex && !hasTable(lift, sex)) return null;
  const mine = !other();
  if (!sex || !weighed) {
    if (!mine) return null;
    return (
      <section className="stack">
        <h2>{t("level.title")}</h2>
        <p className="muted">{t("level.ask")}</p>
        <AboutMe sex={sex} kg={weighed?.kg ?? null} onDone={() => setOpen(false)} />
      </section>
    );
  }

  const limits = limitsAt(lift, sex, weighed.kg);
  const now = limits && levelOf(best.e1rmKg, limits);
  const at = new Date(weighed.at).toLocaleDateString(dates(locale), { day: "numeric", month: "short", year: "numeric" });
  const step = now ? LEVELS.indexOf(now.level) : 0;
  const about = (kg: number) => `${u.number(Math.round(u.shownWeight(kg)))} ${u.mass}`;
  return (
    <section className="stack">
      <h2>{t("level.title")}</h2>
      {now && limits ? (
        <>
          <div>
            <b className="level-name">{t(`level.${now.level}`)}</b>
            <div>{t(`level.${now.level}.means`)}</div>
          </div>
          <div className="level" aria-hidden="true">
            {LEVELS.map((level, i) => (
              <span key={level}>
                <i>{i <= step && <i style={{ width: `${i < step ? 100 : Math.max(6, 100 * now.within)}%` }} />}</i>
                {i > 0 && <small>{u.number(Math.round(u.shownWeight(limits[i - 1]!)))}</small>}
              </span>
            ))}
          </div>
          <div>
            {t("level.best", { e1rm: about(best.e1rmKg) })}
            {now.nextKg !== null && ` ${t("level.next", { level: t(`level.${LEVELS[step + 1]!}`), e1rm: about(now.nextKg) })}`}
          </div>
        </>
      ) : (
        <p className="muted">{t("level.outside")}</p>
      )}
      <small className="muted">
        {t("level.who", { load: u.load(best.set.load_kg!), reps: best.set.reps!, weight: u.weight(Math.round(weighed.kg * 10) / 10), date: at })}{" "}
        <a href={SOURCE.url} target="_blank" rel="noreferrer">
          {SOURCE.name}
        </a>
      </small>
      {mine && !open && (
        <button className="link" onClick={() => setOpen(true)}>
          {t("level.change")}
        </button>
      )}
      {mine && open && <AboutMe sex={sex} kg={weighed.kg} onDone={() => setOpen(false)} />}
    </section>
  );
}

/** Sex and body weight, asked where they are needed. */
function AboutMe(props: { sex: Sex | null; kg: number | null; onDone: () => void }) {
  const { profile } = useStore();
  const t = useT();
  const u = useUnits();
  const [sex, setSex] = useState(props.sex);
  const start = props.kg === null ? null : Math.round(u.shownWeight(props.kg) * 10) / 10;
  const [value, setValue] = useState(start);
  const kg = value === null ? null : u.storedLoad(value);
  const fits = kg !== null && kg >= MIN_KG && kg <= MAX_KG;
  const store = () => {
    if (!sex || !fits) return;
    const now = nowIso();
    if (sex !== profile.sex) save("profile", { ...profile, sex, updated_at: now });
    if (value !== start) save("measurement", { id: uuidv7(), kind: "body_mass", measured_at: now, value: kg, updated_at: now });
    props.onDone();
  };
  return (
    <div className="panel stack">
      <div className="field">
        {t("level.sex")}
        <div className="chips">
          {(["female", "male"] as const).map((s) => (
            <button key={s} aria-pressed={s === sex} onClick={() => setSex(s)}>
              {t(`level.${s}`)}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        {t("level.weight", { unit: u.mass })}
        <NumberField label={t("level.weight", { unit: u.mass })} value={value} onChange={setValue} onEnter={store} />
      </label>
      <button className="primary" disabled={!sex || !fits} onClick={store}>
        {t("level.save")}
      </button>
    </div>
  );
}
