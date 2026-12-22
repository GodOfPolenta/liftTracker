// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import { exerciseName, searchExercises } from "../lib/search";
import type { Exercise } from "../lib/types";
import { artFor } from "../lib/art";
import { ExerciseArt, Media, useLocale, useStore, useT } from "../ui";

export function ExercisePicker(props: { onPick: (e: Exercise) => void; onClose: () => void }) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const recent = useMemo(() => {
    const counts = new Map<string, number>();
    for (const w of state.workouts.values()) for (const e of w.exercises) counts.set(e.exercise.id, (counts.get(e.exercise.id) ?? 0) + 1);
    return counts;
  }, [state.workouts]);
  const gym = state.profile.default_gym_id ? state.gyms.get(state.profile.default_gym_id) : [...state.gyms.values()][0];
  const kinds = useMemo(() => (gym ? new Set(gym.equipment.map((e) => e.kind)) : null), [gym]);
  const found = useMemo(
    () => searchExercises(state.exercises.values(), query, recent, kinds),
    [state.exercises, query, recent, kinds],
  );
  return (
    <div className="sheet" role="dialog" aria-label={t("picker.title")}>
      <header className="bar">
        <h1>{t("picker.title")}</h1>
        <div className="actions">
          <button className="ghost" onClick={props.onClose}>
            {t("common.close")}
          </button>
        </div>
      </header>
      <input
        className="search"
        autoFocus
        placeholder={t("picker.search")}
        aria-label={t("picker.search")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="list">
        {state.exercises.size === 0 && <p className="muted">{t("picker.loading")}</p>}
        {state.exercises.size > 0 && found.length === 0 && <p className="muted">{t("picker.none")}</p>}
        {found.map((e) => (
          <div key={e.id} className="card">
            <div className="row-line">
              <ExerciseArt src={artFor(e)} initial={e.name_en} />
              <button className="grow left" onClick={() => props.onPick(e)}>
                <b>{exerciseName(e, locale)}</b>
                <small className="muted">{e.primary_muscles.join(", ")}</small>
              </button>
              <button className="ghost" aria-label={t("a11y.details")} onClick={() => setPreview(preview === e.id ? null : e.id)}>
                ⓘ
              </button>
            </div>
            {preview === e.id && (
              <div>
                <Media exerciseId={e.id} mediaRef={e.media_ref} art={artFor(e)} />
                <p className="muted pre">{(locale === "it" && e.instructions_it) || e.instructions_en}</p>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
