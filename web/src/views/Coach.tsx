// SPDX-License-Identifier: AGPL-3.0-or-later
// What the assistant remembers and what it said (docs/api.md, "Coach notes and comments"), and the
// questions that help it. Notes and comments live on the server; the answers travel with the workout.

import { useState } from "react";
import { request } from "../lib/api";
import { answered, ENERGY, lastWorkingSet, PAIN, RIR, shouldAsk, withFeedback, withRir } from "../lib/feedback";
import { day } from "../lib/format";
import { nowIso, uuidv7 } from "../lib/ids";
import { loggedName } from "../lib/search";
import { other } from "../lib/other";
import { ask } from "../lib/question";
import { save } from "../lib/store";
import type { Workout } from "../lib/types";
import { closesOnEnter, Icon, navigate, Page, useLocale, useNameLocale, useStore, useT } from "../ui";
import { useStats } from "./Progress";

const CATEGORIES = ["goal", "limitation", "preference", "principle", "decision", "other"] as const;

interface Note {
  id: string;
  category: (typeof CATEGORIES)[number];
  basis: "person" | "coach" | "to_confirm";
  title: string;
  body: string;
  updated_by: "user" | "ai";
  updated_at: string;
}

interface Comment {
  id: string;
  target_id: string;
  body: string;
  author: "user" | "ai";
  created_at: string;
}

function NoteForm(props: { note?: Note; onSaved: () => void; onCancel: () => void }) {
  const token = useStore().token;
  const t = useT();
  const { note } = props;
  const [category, setCategory] = useState<Note["category"]>(note?.category ?? "goal");
  const [title, setTitle] = useState(note?.title ?? "");
  const [body, setBody] = useState(note?.body ?? "");
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const [id] = useState(() => note?.id ?? uuidv7());
  const send = async (gone: boolean) => {
    if (!token) return;
    setState("busy");
    const now = nowIso();
    const doc = gone ? { id, updated_at: now, deleted_at: now } : { id, category, basis: "person", title, body, updated_at: now };
    try {
      await request(token, "PUT", `/api/v1/coach/notes/${id}`, doc);
      props.onSaved();
    } catch {
      setState("failed");
    }
  };
  return (
    <section className="panel">
      <select aria-label={t("coach.category")} value={category} onChange={(e) => setCategory(e.target.value as Note["category"])}>
        {CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {t(`coach.${c}`)}
          </option>
        ))}
      </select>
      <input autoFocus={!note} aria-label={t("coach.noteTitle")} placeholder={t("coach.noteTitle")} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea aria-label={t("coach.noteBody")} placeholder={t("coach.noteBody")} maxLength={4000} rows={4} value={body} onChange={(e) => setBody(e.target.value)} />
      {state === "failed" && <p className="error">{t("coach.offline")}</p>}
      <div className="tools">
        <button className="primary" disabled={state === "busy" || !title.trim() || !body.trim()} onClick={() => void send(false)}>
          {t("coach.save")}
        </button>
        <button className="text" onClick={props.onCancel}>
          {t("common.back")}
        </button>
        {note && (
          <button
            className="text danger"
            disabled={state === "busy"}
            onClick={async () => {
              if (await ask({ text: t("coach.deleteConfirm"), action: t("coach.delete"), danger: true })) void send(true);
            }}
          >
            {t("coach.delete")}
          </button>
        )}
      </div>
    </section>
  );
}

export function CoachPage() {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const { data, failed } = useStats<{ notes: Note[] }>(`/api/v1/coach/notes?v=${version}`);
  const { data: said } = useStats<{ comments: Comment[] }>("/api/v1/coach/comments");
  const close = () => setEditing(null);
  const saved = () => {
    close();
    setVersion(version + 1);
  };
  const comments = (said?.comments ?? []).filter((c) => {
    const w = state.workouts.get(c.target_id);
    return w && !w.deleted_at;
  }).slice(0, 10);
  return (
    <Page title={t("coach.title")} back="/more/assistant" narrow>
      <p className="muted">{t("coach.help")}</p>
      {failed && <p className="error">{t("coach.offline")}</p>}
      {data?.notes.length === 0 && <p>{t("coach.empty")}</p>}
      {CATEGORIES.map((category) => {
        const notes = data?.notes.filter((n) => n.category === category) ?? [];
        if (notes.length === 0) return null;
        return (
          <section key={category}>
            <h2>{t(`coach.${category}`)}</h2>
            {notes.map((n) =>
              editing === n.id ? (
                <NoteForm key={n.id} note={n} onSaved={saved} onCancel={close} />
              ) : (
                <div key={n.id} className="rows">
                  <button className="row note" onClick={() => setEditing(n.id)}>
                    <span className="grow">
                      <b>{n.title}</b>
                      <span className="pre">{n.body}</span>
                      <small>
                        {n.basis === "to_confirm" ? `${t("coach.toConfirm")} · ` : ""}
                        {t(n.updated_by === "ai" ? "coach.byAssistant" : "coach.byYou", { date: day(n.updated_at, locale) })}
                      </small>
                    </span>
                    <Icon name="next" size={20} />
                  </button>
                </div>
              ),
            )}
          </section>
        );
      })}
      {editing === "new" ? (
        <NoteForm onSaved={saved} onCancel={close} />
      ) : (
        data && (
          <button className="link" onClick={() => setEditing("new")}>
            <Icon name="plus" size={20} />
            {t("coach.add")}
          </button>
        )
      )}
      {comments.length > 0 && <h2>{t("coach.comments")}</h2>}
      <div className="rows">
        {comments.map((c) => {
          const w = state.workouts.get(c.target_id)!;
          return (
            <button key={c.id} className="row note" onClick={() => navigate(`/history/${w.id}`)}>
              <span className="grow">
                <b>{w.name}</b>
                <span className="pre">{c.body}</span>
                <small>{day(w.started_at, locale, w.time_zone)}</small>
              </span>
              <Icon name="next" size={20} />
            </button>
          );
        })}
      </div>
    </Page>
  );
}

/** What the coach or the assistant wrote about this workout; a coach can add to it. */
export function WorkoutComments(props: { id: string }) {
  const t = useT();
  const token = useStore().token;
  const [version, setVersion] = useState(0);
  const [text, setText] = useState("");
  const [failed, setFailed] = useState(false);
  const { data } = useStats<{ comments: Comment[] }>(other()?.level === "friend" ? null : `/api/v1/coach/comments?target_id=${props.id}&v=${version}`);
  const writes = other()?.level === "coach";
  const comments = data?.comments ?? [];
  if (comments.length === 0 && !writes) return null;
  const send = async () => {
    const id = crypto.randomUUID?.() ?? uuidv7();
    const doc = { id, target_type: "workout", target_id: props.id, body: text.trim(), updated_at: nowIso() };
    setFailed(false);
    try {
      await request(token, "PUT", `/api/v1/coach/comments/${id}`, doc);
      setText("");
      setVersion(version + 1);
    } catch {
      setFailed(true);
    }
  };
  return (
    <section className="panel">
      <b>{t(writes ? "coach.comments" : "coach.said")}</b>
      {comments.map((c) => (
        <p key={c.id} className="pre">
          {c.body}
        </p>
      ))}
      {writes && (
        <>
          <textarea aria-label={t("coach.write")} placeholder={t("coach.write")} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />
          {failed && <p className="error">{t("setup.failed")}</p>}
          <button disabled={text.trim() === ""} onClick={() => void send()}>
            {t("coach.send")}
          </button>
        </>
      )}
    </section>
  );
}

/** How it went, in the summary and for the coach: only what the person answered. */
export function FeedbackShown(props: { workout: Workout }) {
  const t = useT();
  const { exercises } = useStore();
  const naming = useNameLocale();
  const f = props.workout.feedback;
  const felt = [
    f?.energy != null && `${t("feedback.energy")} ${f.energy}/5`,
    f?.pain != null && (f.pain === 0 ? t("feedback.noPain") : `${t("feedback.pain")} ${f.pain}/10${f.pain_where ? ` (${f.pain_where})` : ""}`),
  ].filter(Boolean);
  const left = props.workout.exercises.flatMap((e) => {
    const rir = lastWorkingSet(e)?.rir;
    return rir == null ? [] : `${loggedName(e.exercise, exercises, naming)} ${rir}${rir >= RIR.at(-1)! ? "+" : ""}`;
  });
  return (
    <>
      {felt.length > 0 && <p className="muted">{felt.join(" · ")}</p>}
      {left.length > 0 && <p className="muted">{`${t("feedback.rirShort")}: ${left.join(" · ")}`}</p>}
    </>
  );
}

/** One question answered with a tap; tapping the chosen answer again takes it back. */
function Scale(props: { label: string; ends?: string; values: readonly number[]; value: number | null | undefined; more?: boolean; onChange: (v: number | null) => void }) {
  return (
    <div className="scale-question" role="group" aria-label={props.label}>
      <span>
        <b>{props.label}</b>
        {props.ends && <small className="muted"> {props.ends}</small>}
      </span>
      <div className="chips compact">
        {props.values.map((v) => (
          <button key={v} aria-pressed={props.value === v} onClick={() => props.onChange(props.value === v ? null : v)}>
            {v}
            {props.more && v === props.values.at(-1) ? "+" : ""}
          </button>
        ))}
      </div>
    </div>
  );
}

/** How it went: opens by itself after a workout, otherwise waits behind one line. */
export function WorkoutFeedbackCard(props: { workout: Workout }) {
  const state = useStore();
  const t = useT();
  const naming = useNameLocale();
  const w = props.workout;
  const [open, setOpen] = useState(() => shouldAsk(w));
  const [all, setAll] = useState(false);
  const [painYes, setPainYes] = useState(false);
  if (!w.ended_at) return null;
  const put = (next: Workout) => save("workout", next);
  const pain = w.feedback?.pain;
  const hurts = painYes || (pain ?? 0) > 0;
  /** "Yes" alone is not an answer yet: it only opens the scale. */
  const setPain = (value: number | null, yes = false) => {
    setPainYes(yes);
    put(withFeedback(w, value ? { pain: value } : { pain: value, pain_where: null }));
  };
  if (!open) {
    return (
      <>
        {/* While the questions are open the notes are in their field. */}
        {w.notes && <p>{w.notes}</p>}
        <FeedbackShown workout={w} />
        <button className="banner" onClick={() => setOpen(true)}>
          {t(answered(w) ? "feedback.edit" : "feedback.title")}
          <Icon name="next" size={20} />
        </button>
      </>
    );
  }
  const asked = w.exercises.filter((e) => lastWorkingSet(e)?.reps != null);
  const shown = all ? asked : asked.slice(0, 2);
  return (
    <section className="panel">
      <b>{t("feedback.title")}</b>
      <small className="muted">{t("feedback.help")}</small>
      {shown.length > 0 && <span>{t("feedback.rir")}</span>}
      {shown.map((e) => (
        <Scale
          key={e.id}
          more
          label={loggedName(e.exercise, state.exercises, naming)}
          values={RIR}
          value={lastWorkingSet(e)!.rir}
          onChange={(v) => put(withRir(w, e.id, v))}
        />
      ))}
      {shown.length < asked.length && (
        <button className="link" onClick={() => setAll(true)}>
          <Icon name="plus" size={20} />
          {t("feedback.others", { n: asked.length - shown.length })}
        </button>
      )}
      <Scale label={t("feedback.energy")} ends={t("feedback.energyEnds")} values={ENERGY} value={w.feedback?.energy} onChange={(v) => put(withFeedback(w, { energy: v }))} />
      <div className="scale-question" role="group" aria-label={t("feedback.painAsk")}>
        <b>{t("feedback.painAsk")}</b>
        <div className="chips compact">
          <button aria-pressed={pain === 0} onClick={() => setPain(pain === 0 ? null : 0)}>
            {t("feedback.painNo")}
          </button>
          <button aria-pressed={hurts} onClick={() => setPain(null, !hurts)}>
            {t("feedback.painYes")}
          </button>
        </div>
      </div>
      {hurts && <Scale label={t("feedback.painHow")} ends={t("feedback.painEnds")} values={PAIN} value={pain} onChange={(v) => setPain(v, true)} />}
      {(pain ?? 0) > 0 && (
        <input
          aria-label={t("feedback.where")}
          placeholder={t("feedback.where")}
          maxLength={200}
          {...closesOnEnter}
          value={w.feedback?.pain_where ?? ""}
          onChange={(e) => put(withFeedback(w, { pain_where: e.target.value }))}
        />
      )}
      <textarea
        aria-label={t("workout.notes")}
        placeholder={t("feedback.notes")}
        value={w.notes ?? ""}
        onChange={(e) => put({ ...w, notes: e.target.value || null, updated_at: nowIso() })}
      />
      <button onClick={() => { setOpen(false); setPainYes(false); }}>{t("common.close")}</button>
    </section>
  );
}
