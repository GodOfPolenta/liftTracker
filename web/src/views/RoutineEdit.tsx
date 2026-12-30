// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRef, useState } from "react";
import { capital, weekday } from "../lib/format";
import { blocksOf, canLink, groupKind } from "../lib/groups";
import { nowIso } from "../lib/ids";
import { LOCAL_BUILD } from "../lib/local";
import { addRoutineExercise, arrangeRoutine, changeRoutineExercise, normalizeContent, removeRoutineExercise, repsText, routineFollowers } from "../lib/routine";
import { weekdaysOf } from "../lib/plan";
import { exerciseName } from "../lib/search";
import { other } from "../lib/other";
import { ask } from "../lib/question";
import { activeWorkout, getState, save, saveLeaving } from "../lib/store";
import { fieldsOf, shownDuration, storedDuration, timedText } from "../lib/tracking";
import type { Routine, RoutineContent, RoutineExercise, RoutineSet } from "../lib/types";
import { DEFAULT_REST_S } from "../lib/workout";
import { closesOnEnter, Fold, Groups, Heads, Icon, type Leave, LoadField, navigate, NumberField, Page, SetTypeSelect, setsText, useLeaving, useLocale, useNameLocale, useStore, useT, useUnits } from "../ui";
import { AskAbout } from "./Chat";
import { ExercisePicker } from "./ExercisePicker";
import { begin } from "./Home";
import { RoutineVersions } from "./RoutineChanges";

export function RoutineEdit(props: { id: string }) {
  const state = useStore();
  const t = useT();
  const u = useUnits();
  const locale = useLocale();
  const naming = useNameLocale();
  const stored = state.routines.get(props.id);
  const active = activeWorkout(state);
  const [name, setName] = useState(stored?.name ?? "");
  const [content, setContent] = useState<RoutineContent>(stored?.content ?? { notes: "", exercises: [] });
  const [dirty, setDirty] = useState(!stored);
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const days = weekdaysOf(content);
  const change = (next: RoutineContent) => {
    setContent(next);
    setDirty(true);
  };
  const build = (title: string): Routine => {
    return {
      ...stored,
      id: props.id,
      name: title,
      folder_id: stored?.folder_id ?? null,
      position: stored?.position ?? 0,
      content: normalizeContent(content, (id) => state.exercises.get(id)?.default_load_mode ?? "total"),
      comment: null,
      updated_at: nowIso(),
      deleted_at: null,
    };
  };
  const store = (): Routine | null => {
    if (name.trim() === "") {
      void ask({ text: t("routine.unnamed") });
      return null;
    }
    const doc = build(name.trim());
    if (dirty) {
      save("routine", doc);
      // As it was saved: a range typed the wrong way round is now in order.
      setContent(doc.content);
      setDirty(false);
    }
    return doc;
  };
  // Leaving the page keeps the changes: nothing typed is lost by a tap on a tab.
  const leave = useRef<Leave>(() => {});
  const deleted = useRef(false);
  leave.current = (closing) => {
    if (!dirty || deleted.current || (!stored && content.exercises.length === 0)) return;
    (closing ? saveLeaving : save)("routine", build(name.trim() || stored?.name || t("routines.new")));
  };
  useLeaving(leave);
  const setSet = (key: string, index: number, patch: Partial<RoutineSet> | null) =>
    change(
      changeRoutineExercise(content, key, (e) => ({
        ...e,
        sets: patch === null ? e.sets.filter((_, i) => i !== index) : e.sets.map((s, i) => (i === index ? { ...s, ...patch } : s)),
      })),
    );
  // Which later sets take the same number is decided when its field is chosen, so that a digit on the way does not attach others.
  const following = useRef<number[] | undefined>(undefined);
  const setNumberOf = (item: RoutineExercise, index: number, patch: Partial<Pick<RoutineSet, "load_kg" | "reps_min" | "reps_max" | "duration_s">>) => {
    const key = Object.keys(patch)[0] as keyof typeof patch;
    const also = routineFollowers(item.sets, index, key, following.current);
    following.current = also;
    change(changeRoutineExercise(content, item.key, (e) => ({ ...e, sets: e.sets.map((s, i) => (i === index || also.includes(i) ? { ...s, ...patch } : s)) })));
  };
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
        {...closesOnEnter}
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setDirty(true);
        }}
      />
      {stored && active && (
        <section className="panel">
          <p>{active.routine_id === stored.id ? t("routine.running") : t("routine.otherRunning", { name: active.name })}</p>
          <button className="primary" onClick={() => navigate("/workout")}>
            {t(state.reopened?.id === active.id ? "home.resumeCorrecting" : "home.resume")}
          </button>
        </section>
      )}
      {(content.once || stored?.content.once) && (
        <label className="check top">
          <input
            type="checkbox"
            checked={content.once ?? false}
            onChange={(e) => {
              setContent({ ...content, once: e.target.checked, weekdays: undefined });
              setDirty(true);
            }}
          />
          <span>
            <b>{t("routine.once")}</b>
            <small className="muted">{t(content.once ? "routine.onceHelp" : "routine.onceKept")}</small>
          </span>
        </label>
      )}
      {!content.once && (
        <div className="days" role="group" aria-labelledby="days-title" aria-describedby="days-help">
          <b id="days-title">{t("days.title")}</b>
          <div className="chips">
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <button key={n} aria-pressed={days.includes(n)} aria-label={weekday(n, locale, "long")} onClick={() => change({ ...content, weekdays: days.includes(n) ? days.filter((d) => d !== n) : [...days, n].sort() })}>
                {capital(weekday(n, locale))}
              </button>
            ))}
          </div>
          <small id="days-help" className="muted">{t(days.length ? "days.some" : "days.none")}</small>
        </div>
      )}
      <Groups items={content.exercises} keyOf={(e) => e.key}>
      {(item, tag) => {
        const exercise = state.exercises.get(item.exercise_id);
        const work = item.sets.filter((x) => x.set_type !== "warmup");
        const fields = fieldsOf(exercise);
        const block = blocksOf(content.exercises).find((b) => b.includes(item))!;
        const together = block.length;
        const restLabel = t(together < 2 ? "routine.rest" : item === block.at(-1) ? "routine.restRound" : "routine.restNext");
        const title = exercise ? exerciseName(exercise, naming) : item.exercise_id;
        return (
          <Fold
            key={item.key}
            exercise={exercise ?? { name: item.exercise_id }}
            name={title}
            tag={tag}
            info={[setsText(t, work.length), fields.reps ? repsText(work[0]) : work[0] ? timedText(work[0], u) : "", work[0]?.load_kg != null ? u.load(work[0].load_kg) : ""].filter(Boolean).join(" · ")}
            open={open === item.key}
            onToggle={() => setOpen(open === item.key ? null : item.key)}
            exerciseId={item.exercise_id}
            known={exercise}
          >
            {item.sets.length > 0 && fields.reps && (
              <Heads first="type" between={fields.weight ? "×–" : "–"} of={[...(fields.weight ? [u.mass] : []), t("routine.repsMin"), t("routine.repsMax")]} />
            )}
            {item.sets.map((s, i) => (
              <div key={i} className="set-line" onFocus={() => (following.current = undefined)}>
                  <SetTypeSelect type={s.set_type} position={item.sets.slice(0, i + 1).filter((x) => (x.set_type === "warmup") === (s.set_type === "warmup")).length} onChange={(set_type) => setSet(item.key, i, { set_type })} />
                  {fields.weight && (
                    <>
                      <LoadField value={s.load_kg} placeholder={u.mass} onChange={(v) => setNumberOf(item, i, { load_kg: v })} />
                      <span className="x">×</span>
                    </>
                  )}
                  {fields.reps && (
                    <>
                      <NumberField integer value={s.reps_min ?? null} label={t("routine.repsMin")} placeholder={t("set.reps")} onChange={(v) => setNumberOf(item, i, { reps_min: v })} />
                      <span className="x">–</span>
                      <NumberField integer value={s.reps_max ?? null} label={t("routine.repsMax")} placeholder={t("set.reps")} onChange={(v) => setNumberOf(item, i, { reps_max: v })} />
                    </>
                  )}
                  {fields.duration && (
                    <>
                      <NumberField
                        value={shownDuration(s.duration_s, fields.duration)}
                        label={t(`set.${fields.duration}`)}
                        placeholder={t(`set.${fields.duration}`)}
                        onChange={(v) => setNumberOf(item, i, { duration_s: storedDuration(v, fields.duration!) })}
                      />
                      <span className="x">{t(`set.${fields.duration}`)}</span>
                    </>
                  )}
                  <button className="ghost" aria-label={t("workout.removeSet")} onClick={() => setSet(item.key, i, null)}>
                    <Icon name="close" size={20} />
                  </button>
              </div>
            ))}
            <button
              className="link"
              onClick={() =>
                change(changeRoutineExercise(content, item.key, (e) => ({ ...e, sets: [...e.sets, { ...(e.sets.at(-1) ?? { set_type: "normal" }) }] })))
              }
            >
              <Icon name="plus" size={20} />{t("workout.addSet")}
            </button>
            <label className="routine-note">
              {t("workout.noteRoutine")}
              <textarea rows={1} value={item.notes ?? ""} onChange={(ev) => change(changeRoutineExercise(content, item.key, (e) => ({ ...e, notes: ev.target.value })))} />
            </label>
            <div className="tools">
              <label className="line">
                {restLabel}{" "}
                <NumberField
                  integer
                  label={`${restLabel}, ${t("set.s")}`}
                  value={item.rest_s ?? null}
                  onChange={(v) => change(changeRoutineExercise(content, item.key, (e) => ({ ...e, rest_s: v })))}
                />
                <span>s</span>
              </label>
              <button onClick={() => change(arrangeRoutine(content, item.key, "up"))}>{t("workout.moveUp")}</button>
              <button onClick={() => change(arrangeRoutine(content, item.key, "down"))}>{t("workout.moveDown")}</button>
              <button className="danger" onClick={async () => {
                  if (await ask({ text: t("routine.removeConfirm", { name: title }), action: t("workout.removeExercise"), danger: true })) change(removeRoutineExercise(content, item.key));
                }}>
                {t("routine.remove")}
              </button>
              {canLink(content.exercises, item) && <button onClick={() => change(arrangeRoutine(content, item.key, "link"))}>{t("workout.linkNext")}</button>}
              {together > 1 && <button onClick={() => change(arrangeRoutine(content, item.key, "unlink"))}>{t(`workout.unlink.${groupKind(together)}`)}</button>}
            </div>
          </Fold>
        );
      }}
      </Groups>
      <button className="big" onClick={() => setPicking(true)}>
        <Icon name="plus" size={20} />{t("workout.addExercise")}
      </button>
      {!stored && content.exercises.length === 0 && <AskAbout label={t("chat.writeRoutine")} words={t("chat.aboutNewRoutine")} />}
      {stored && !active && !other() && (
        <div className="stays">
          <button
            className="primary big"
            onClick={() => {
              const doc = store();
              if (doc) begin(doc, doc.name);
            }}
          >
            {t("routine.start")}
          </button>
        </div>
      )}
      {stored && <AskAbout words={t("chat.aboutRoutine", { name: name.trim() || stored.name })} />}
      {!LOCAL_BUILD && stored?.revision !== undefined && stored.revision > 1 && <RoutineVersions id={props.id} current={stored.revision} content={content} onRestore={change} />}
      {stored && (
        <button
          className="link danger"
          onClick={async () => {
            if (!(await ask({ text: t("routine.deleteConfirm"), action: t("routine.delete"), danger: true }))) return;
            const now = nowIso();
            deleted.current = true;
            save("routine", { ...(getState().routines.get(stored.id) ?? stored), updated_at: now, deleted_at: now });
            navigate("/routines", { replace: true });
          }}
        >
          {t("routine.delete")}
        </button>
      )}
      {picking && (
        <ExercisePicker
          onClose={() => setPicking(false)}
          onPick={(e) => {
            const next = addRoutineExercise(content, e, state.profile.default_rest_s ?? DEFAULT_REST_S);
            change(next);
            setOpen(next.exercises.at(-1)?.key ?? null);
            setPicking(false);
          }}
        />
      )}
    </Page>
  );
}
