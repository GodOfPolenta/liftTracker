// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useRef, useState } from "react";
import { exerciseName, searchExercises } from "../lib/search";
import type { MessageKey } from "../lib/messages";
import type { Exercise } from "../lib/types";
import { artFor } from "../lib/art";
import { ExerciseTile, Icon, Media, useLocale, useStore, useT } from "../ui";

export function ExercisePicker(props: { onPick: (e: Exercise) => void; onClose: () => void }) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    // With a keyboard one types at once; on a phone the recent exercises stay in view instead.
    if (matchMedia("(hover: hover)").matches) search.current?.focus();
  }, []);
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
    <dialog
      ref={dialog}
      className="sheet"
      aria-label={t("picker.title")}
      onCancel={props.onClose}
      onClick={(e) => e.target === dialog.current && props.onClose()}
    >
      <header className="bar">
        <h1>{t("picker.title")}</h1>
        <div className="actions">
          <button className="ghost" aria-label={t("common.close")} onClick={props.onClose}>
            <Icon name="close" />
          </button>
        </div>
      </header>
      <input
        ref={search}
        className="search"
        enterKeyHint="search"
        placeholder={t("picker.search")}
        aria-label={t("picker.search")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (matchMedia("(hover: hover)").matches && query.trim() && found[0]) props.onPick(found[0]);
          else e.currentTarget.blur();
        }}
      />
      <div className="list">
        {state.exercises.size === 0 && <p className="muted pad">{t("picker.loading")}</p>}
        {state.exercises.size > 0 && found.length === 0 && <p className="muted pad">{t("picker.none")}</p>}
        {found.map((e) => (
          <section key={e.id} className="fold">
            <div className="fold-head">
              <button className="row" onClick={() => props.onPick(e)}>
                <ExerciseTile exercise={e} />
                <span className="grow">
                  <b>{exerciseName(e, locale)}</b>
                  <small>{e.primary_muscles.map((m) => t(`muscle.${m}` as MessageKey)).join(", ")}</small>
                </span>
              </button>
              <button className="ghost" aria-label={t("a11y.details")} aria-expanded={preview === e.id} onClick={() => setPreview(preview === e.id ? null : e.id)}>
                <Icon name="info" />
              </button>
            </div>
            {preview === e.id && (
              <div className="fold-body">
                <Media exerciseId={e.id} mediaRef={e.media_ref} art={artFor(e)} />
                <p className="muted pre">{(locale === "it" && e.instructions_it) || e.instructions_en}</p>
              </div>
            )}
          </section>
        ))}
      </div>
    </dialog>
  );
}
