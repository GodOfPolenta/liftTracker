// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from "react";
import { nowIso } from "../lib/ids";
import { addRoutineExercise, changeRoutineExercise, moveRoutineExercise, normalizeContent } from "../lib/routine";
import { exerciseName } from "../lib/search";
import { save } from "../lib/store";
import type { Routine, RoutineContent, RoutineSet, SetType } from "../lib/types";
import { DEFAULT_REST_S } from "../lib/workout";
import { navigate, NumberField, Page, useLocale, useStore, useT } from "../ui";
import { ExercisePicker } from "./ExercisePicker";
import { begin } from "./Home";

const TYPES: SetType[] = ["warmup", "normal", "drop", "failure"];

export function RoutineEdit(props: { id: string }) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const stored = state.routines.get(props.id);
  const [name, setName] = useState(stored?.name ?? "");
  const [content, setContent] = useState<RoutineContent>(stored?.content ?? { notes: "", exercises: [] });
  const [dirty, setDirty] = useState(!stored);
  const [picking, setPicking] = useState(false);
  const change = (next: RoutineContent) => {
    setContent(next);
    setDirty(true);
  };
  const build = (): Routine | null => {
    if (name.trim() === "") {
      alert(t("routine.unnamed"));
      return null;
    }
    return {
      ...stored,
      id: props.id,
      name: name.trim(),
      folder_id: stored?.folder_id ?? null,
      position: stored?.position ?? 0,
      content: normalizeContent(content, (id) => state.exercises.get(id)?.default_load_mode ?? "total"),
      comment: null,
      updated_at: nowIso(),
      deleted_at: null,
    };
  };
  const store = (): Routine | null => {
    const doc = build();
    if (doc && dirty) {
      save("routine", doc);
      setDirty(false);
    }
    return doc;
  };
  const setSet = (key: string, index: number, patch: Partial<RoutineSet> | null) =>
    change(
      changeRoutineExercise(content, key, (e) => ({
        ...e,
        sets: patch === null ? e.sets.filter((_, i) => i !== index) : e.sets.map((s, i) => (i === index ? { ...s, ...patch } : s)),
      })),
    );
  return (
    <Page
      title={stored ? stored.name : t("routines.new")}
      back="/routines"
      actions={
        <button className="primary" disabled={!dirty} onClick={() => store()}>
          {t("routine.save")}
        </button>
      }
    >
      <input
        aria-label={t("routine.name")}
        placeholder={t("routine.name")}
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setDirty(true);
        }}
      />
      {content.exercises.map((item) => {
        const exercise = state.exercises.get(item.exercise_id);
        const weighted = !exercise || exercise.tracking_type.startsWith("weight");
        return (
          <section key={item.key} className="card exercise">
            <b>{exercise ? exerciseName(exercise, locale) : item.exercise_id}</b>
            <div className="tools">
              <label>
                {t("routine.rest")}{" "}
                <NumberField
                  integer
                  label={t("routine.rest")}
                  value={item.rest_s ?? null}
                  onChange={(v) => change(changeRoutineExercise(content, item.key, (e) => ({ ...e, rest_s: v })))}
                />
              </label>
              <button className="link" onClick={() => change(moveRoutineExercise(content, item.key, -1))}>
                {t("workout.moveUp")}
              </button>
              <button className="link" onClick={() => change(moveRoutineExercise(content, item.key, 1))}>
                {t("workout.moveDown")}
              </button>
              <button className="link danger" onClick={() => change(changeRoutineExercise(content, item.key, () => null))}>
                {t("workout.removeExercise")}
              </button>
            </div>
            {item.sets.map((s, i) => (
              <div key={i} className={`set ${s.set_type}`}>
                <div className="set-line">
                  <select className="type" aria-label={t("set.type")} value={s.set_type} onChange={(e) => setSet(item.key, i, { set_type: e.target.value as SetType })}>
                    {TYPES.map((type) => (
                      <option key={type} value={type}>
                        {t(`set.${type}`)}
                      </option>
                    ))}
                  </select>
                  {weighted && (
                    <>
                      <NumberField value={s.load_kg ?? null} label={t("set.kg")} placeholder={t("set.kg")} onChange={(v) => setSet(item.key, i, { load_kg: v })} />
                      <span className="x">×</span>
                    </>
                  )}
                  <NumberField integer value={s.reps_min ?? null} label={t("routine.repsMin")} placeholder={t("set.reps")} onChange={(v) => setSet(item.key, i, { reps_min: v })} />
                  <span className="x">–</span>
                  <NumberField integer value={s.reps_max ?? null} label={t("routine.repsMax")} placeholder={t("set.reps")} onChange={(v) => setSet(item.key, i, { reps_max: v })} />
                  <button className="ghost" aria-label={t("workout.removeSet")} onClick={() => setSet(item.key, i, null)}>
                    ✕
                  </button>
                </div>
              </div>
            ))}
            <button
              className="link"
              onClick={() =>
                change(changeRoutineExercise(content, item.key, (e) => ({ ...e, sets: [...e.sets, { ...(e.sets.at(-1) ?? { set_type: "normal" }) }] })))
              }
            >
              + {t("workout.addSet")}
            </button>
          </section>
        );
      })}
      <button className="primary big" onClick={() => setPicking(true)}>
        + {t("workout.addExercise")}
      </button>
      {stored && !state.activeWorkoutId && (
        <button
          className="big"
          onClick={() => {
            const doc = store();
            if (doc) begin(doc, doc.name);
          }}
        >
          {t("routine.start")}
        </button>
      )}
      {stored && (
        <button
          className="link danger"
          onClick={() => {
            if (!confirm(t("routine.deleteConfirm"))) return;
            const now = nowIso();
            save("routine", { ...stored, updated_at: now, deleted_at: now });
            navigate("/routines");
          }}
        >
          {t("routine.delete")}
        </button>
      )}
      {picking && (
        <ExercisePicker
          onClose={() => setPicking(false)}
          onPick={(e) => {
            change(addRoutineExercise(content, e, state.profile.default_rest_s ?? DEFAULT_REST_S));
            setPicking(false);
          }}
        />
      )}
    </Page>
  );
}
