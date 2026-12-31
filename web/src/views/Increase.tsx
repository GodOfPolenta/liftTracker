// SPDX-License-Identifier: AGPL-3.0-or-later
// How much more load is proposed for an exercise of a routine (docs/stats.md, "Next load after a workout").
import { useId, useState } from "react";
import type { LoadMode } from "../lib/types";
import { LoadField, useT, useUnits } from "../ui";

/** `value` as `increase_kg` in the routine: absent, the next load the gym can make; 0, never. */
export function Increase(props: { value: number | undefined; mode: LoadMode; onChange: (value: number | undefined) => void }) {
  const t = useT();
  const u = useUnits();
  const id = useId();
  const [open, setOpen] = useState(false);
  const { value } = props;
  const mode = props.mode === "total" ? "" : ` ${t(`mode.${props.mode}`)}`;
  const now = value === undefined ? "auto" : value === 0 ? "never" : "least";
  const text = now === "least" ? t("increase.atLeast", { load: u.load(value!).replace(" ", "\u00a0") + mode }) : t(`increase.${now}`);
  return (
    <>
      <button aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {t("increase.title")}: {text.toLowerCase()}
      </button>
      {open && (
        <div id={id} className="increase">
          <div className="chips" role="group" aria-label={t("increase.title")}>
            {(["auto", "least", "never"] as const).map((which) => (
              <button key={which} aria-pressed={now === which} onClick={() => now !== which && props.onChange(which === "auto" ? undefined : which === "never" ? 0 : u.stepKg)}>
                {t(`increase.${which}`)}
              </button>
            ))}
          </div>
          {now === "least" && (
            <label>
              {t("increase.leastBy")} <LoadField label={t("increase.leastBy")} value={value!} onChange={(v) => v !== null && v > 0 && props.onChange(v)} /> <span>{u.mass + mode}</span>
            </label>
          )}
          <small className="muted">{t(`increase.${now}Help`)}</small>
        </div>
      )}
    </>
  );
}
