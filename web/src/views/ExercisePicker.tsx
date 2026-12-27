// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useRef, useState } from "react";
import { exerciseName, matchedName, searchExercises, timesUsed } from "../lib/search";
import type { MessageKey } from "../lib/messages";
import type { Exercise } from "../lib/types";
import { capital } from "../lib/format";
import { customExercise, type CustomKind, KINDS } from "../lib/custom";
import { MUSCLES } from "../lib/muscles";
import { save } from "../lib/store";
import { artFor } from "../lib/art";
import { ExerciseTile, Icon, Instructions, Media, useFocusBack, useNameLocale, useStore, useT } from "../ui";

export function ExercisePicker(props: { onPick: (e: Exercise) => void; onClose: () => void }) {
  const state = useStore();
  const t = useT();
  const naming = useNameLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const picked = useRef<Exercise | null>(null);
  const done = useRef(() => {});
  done.current = () => (picked.current ? props.onPick(picked.current) : props.onClose());
  useFocusBack();
  useEffect(() => {
    // A step to go back from, so that the phone's back closes the list and not the page.
    history.pushState(history.state, "");
    const back = () => done.current();
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, []);
  const close = () => history.back();
  const pick = (e: Exercise) => {
    if (picked.current) return;
    picked.current = e;
    close();
  };
  useEffect(() => {
    dialog.current?.showModal();
    // With a keyboard one types at once; on a phone the recent exercises stay in view instead.
    if (matchMedia("(hover: hover)").matches) search.current?.focus();
  }, []);
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const recent = useMemo(() => timesUsed(state.workouts.values()), [state.workouts]);
  const gym = state.profile.default_gym_id ? state.gyms.get(state.profile.default_gym_id) : [...state.gyms.values()][0];
  const kinds = useMemo(() => (gym?.equipment.length ? new Set(gym.equipment.map((e) => e.kind)) : null), [gym]);
  const found = useMemo(
    () => searchExercises(state.exercises.values(), query, recent, kinds),
    [state.exercises, query, recent, kinds],
  );
  const [creating, setCreating] = useState(false);
  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-label={t("picker.title")}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === dialog.current && close()}
    >
      <header className="bar">
        <h1>{t(creating ? "custom.title" : "picker.title")}</h1>
        <div className="actions">
          <button className="ghost" aria-label={t("common.close")} onClick={close}>
            <Icon name="close" />
          </button>
        </div>
      </header>
      {creating && (
        <NewExercise
          name={capital(query.trim())}
          onBack={() => setCreating(false)}
          onCreate={(e) => {
            save("exercise", e);
            pick(e);
          }}
        />
      )}
      <input
        hidden={creating}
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
          if (matchMedia("(hover: hover)").matches && query.trim() && found[0]) pick(found[0]);
          else e.currentTarget.blur();
        }}
      />
      <div className="list" hidden={creating}>
        {state.exercises.size === 0 && <p className="muted pad">{t("picker.loading")}</p>}
        {state.exercises.size > 0 && found.length === 0 && <p className="muted pad">{t("picker.none")}</p>}
        {found.map((e) => (
          <section key={e.id} className="fold">
            <div className="fold-head">
              <button className="row" onClick={() => pick(e)}>
                <ExerciseTile exercise={e} />
                <span className="grow">
                  <b>{exerciseName(e, naming)}</b>
                  {matchedName(e, query, naming) && <small>{matchedName(e, query, naming)}</small>}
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
                <Instructions exercise={e} known={e} />
              </div>
            )}
          </section>
        ))}
        {state.exercises.size > 0 && (
          <button className="link create" onClick={() => setCreating(true)}>
            <Icon name="plus" size={20} />
            {query.trim() ? t("picker.create", { name: capital(query.trim()) }) : t("picker.createAny")}
          </button>
        )}
      </div>
    </dialog>
  );
}

/** An exercise the catalog does not have: a name, how it is counted, the muscle it works. */
function NewExercise(props: { name: string; onBack: () => void; onCreate: (e: Exercise) => void }) {
  const t = useT();
  const [name, setName] = useState(props.name);
  const [kind, setKind] = useState<CustomKind>("weight");
  const [muscle, setMuscle] = useState("");
  return (
    <form
      className="new-exercise"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) props.onCreate(customExercise(name, kind, muscle || null));
      }}
    >
      <input autoFocus aria-label={t("common.name")} placeholder={t("common.name")} value={name} onChange={(e) => setName(e.target.value)} />
      <label>
        {t("custom.kind")}
        <select value={kind} onChange={(e) => setKind(e.target.value as CustomKind)}>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`custom.${k}`)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("custom.muscle")}
        <select value={muscle} onChange={(e) => setMuscle(e.target.value)}>
          <option value="">{t("custom.noMuscle")}</option>
          {MUSCLES.map((m) => (
            <option key={m} value={m}>
              {t(`muscle.${m}` as MessageKey)}
            </option>
          ))}
        </select>
      </label>
      <button className="primary big" disabled={!name.trim()}>
        {t("custom.save")}
      </button>
      <button type="button" className="link" onClick={props.onBack}>
        {t("common.back")}
      </button>
    </form>
  );
}
