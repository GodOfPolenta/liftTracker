// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRef, useState } from "react";
import { capital, weekday } from "../lib/format";
import { blocksOf, canLink, groupKind } from "../lib/groups";
import { nowIso } from "../lib/ids";
import { assisted } from "../lib/ownloads";
import { addRoutineExercise, arrangeRoutine, changeRoutineExercise, normalizeContent, removeRoutineExercise, repsText, repsUnit, routineFollowers } from "../lib/routine";
import { weekdaysOf } from "../lib/plan";
import { exerciseName } from "../lib/search";
import { ask } from "../lib/question";
import { save, saveLeaving } from "../lib/store";
import { fieldsOf, shownDuration, storedDuration, timedText } from "../lib/tracking";
import type { Routine, RoutineContent, RoutineExercise, RoutineSet } from "../lib/types";
import { DEFAULT_REST_S } from "../lib/workout";
import { closesOnEnter, Fold, goBack, Groups, Heads, Icon, type Leave, LoadField, NumberField, Page, SetTypeSelect, setsText, useLeaving, useLocale, useNameLocale, useStore, useT, useUnits } from "../ui";
import { AskAbout } from "./Chat";
import { ExercisePicker } from "./ExercisePicker";
import { Increase } from "./Increase";

export function RoutineEdit(props: { id: string }) {
  const state = useStore();
  const t = useT();
  const u = useUnits();
  const locale = useLocale();
  const naming = useNameLocale();
  const stored = state.routines.get(props.id);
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
  leave.current = (closing) => {
    if (!dirty || (!stored && content.exercises.length === 0)) return;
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
    change(changeRoutineExercise(content, item.key, (e) => ({ ...e, sets: e.sets.map((s, i) => (i === index || also.includes(i) ? { ...s, ...patch } : s)), ...(key === "load_kg" && { estimated: undefined }) })));
  };
  return (
    <Page
      title={stored ? stored.name : t("routines.new")}
      back={stored ? `/routines/${props.id}` : "/routines"}
      actions={
        <button
          className="primary"
          disabled={!dirty}
          onClick={() => {
            // A new one is on its own page as soon as it is saved.
            if (store() && stored) goBack(`/routines/${props.id}`);
          }}
        >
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
        const eachSide = fields.duration === "s" && exercise?.unilateral === true;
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
            info={[setsText(t, work.length), fields.reps ? repsUnit(repsText(work[0]), t) : work[0] ? `${timedText(work[0], u)}${eachSide && work[0].duration_s ? ` ${t("set.eachSide")}` : ""}` : "", work[0]?.load_kg != null ? u.load(work[0].load_kg) : ""].filter(Boolean).join(" · ")}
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
                        label={`${t(`set.${fields.duration}`)}${eachSide ? ` ${t("set.eachSide")}` : ""}`}
                        placeholder={t(`set.${fields.duration}`)}
                        onChange={(v) => setNumberOf(item, i, { duration_s: storedDuration(v, fields.duration!) })}
                      />
                      <span className="x">
                        {t(`set.${fields.duration}`)}
                        {eachSide && ` ${t("set.eachSide")}`}
                      </span>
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
              {/* Rarely needed, so not while a routine is being written: last, and only once there is a load that can go up. */}
              {exercise && fields.weight && fields.reps && !assisted(exercise) && (item.increase_kg != null || (stored && item.sets.some((x) => x.load_kg))) && (
                <Increase mode={item.sets.find((s) => s.load_mode)?.load_mode ?? exercise.default_load_mode} value={item.increase_kg ?? undefined} onChange={(increase_kg) => change(changeRoutineExercise(content, item.key, (x) => ({ ...x, increase_kg })))} />
              )}
            </div>
          </Fold>
        );
      }}
      </Groups>
      <button className="big" onClick={() => setPicking(true)}>
        <Icon name="plus" size={20} />{t("workout.addExercise")}
      </button>
      {!stored && content.exercises.length === 0 && <AskAbout label={t("chat.writeRoutine")} words={t("chat.aboutNewRoutine")} />}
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
