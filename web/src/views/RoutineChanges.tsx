// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { request } from "../lib/api";
import { dates, weekday } from "../lib/format";
import type { MessageKey } from "../lib/messages";
import { weekdaysOf } from "../lib/plan";
import { diffRoutine, setsText } from "../lib/routinediff";
import { exerciseName } from "../lib/search";
import type { RoutineContent } from "../lib/types";
import { Page, Groups, GroupTag, useLocale, useNameLocale, useStore, useT, useUnits } from "../ui";

function useNames(): (id: string) => string {
  const { exercises } = useStore();
  const naming = useNameLocale();
  return (id) => {
    const e = exercises.get(id);
    return e ? exerciseName(e, naming) : id;
  };
}

/** Days of the week in a line: "Mon, Thu". */
export function useDays(): (days: number[]) => string {
  const locale = useLocale();
  return (days) => days.map((n) => weekday(n, locale)).join(", ");
}

/** Every exercise of a routine with its sets, one line each; those done in turns under their name. */
export function RoutineSummary(props: { content: RoutineContent }) {
  const u = useUnits();
  const t = useT();
  const nameOf = useNames();
  const daysText = useDays();
  const days = weekdaysOf(props.content);
  return (
    <ul className="summary">
      {days.length > 0 && <li>{`${t("changes.days")}: ${daysText(days)}`}</li>}
      <Groups items={props.content.exercises} as="li" keyOf={(e) => e.key}>
        {(e, tag) => {
          const text = `${nameOf(e.exercise_id)}: ${setsText(e.sets.filter((s) => s.set_type !== "warmup"), u, t)}`;
          return tag ? <p key={e.key}><GroupTag tag={tag} />{text}</p> : <li key={e.key}>{text}</li>;
        }}
      </Groups>
    </ul>
  );
}

/** What a new version of a routine changes: old and new values, and nothing about the rest. */
export function RoutineChanges(props: { before: RoutineContent; after: RoutineContent }) {
  const t = useT();
  const u = useUnits();
  const nameOf = useNames();
  const daysText = useDays();
  const diff = diffRoutine(props.before, props.after, u, t);
  return (
    <div className="changes">
      {diff.changes.map((c) => (
        <div key={`${c.kind}${c.exercise_id}`}>
          <b>{nameOf(c.exercise_id)}</b>
          {c.kind !== "changed" && <span className="muted"> · {t(`changes.${c.kind}`)}</span>}
          {c.instead_of && <span className="muted"> · {t("changes.insteadOf", { name: nameOf(c.instead_of) })}</span>}
          {c.lines.map((line) => (
            <div key={line.what}>
              <span className="muted">{t(`changes.${line.what}` as MessageKey)}: </span>
              {c.kind === "changed" && (
                <>
                  <s>{line.before || t("changes.none")}</s>
                  <span aria-hidden="true"> → </span>
                </>
              )}
              {line.after || t("changes.none")}
            </div>
          ))}
        </div>
      ))}
      {diff.days && (
        <div>
          <span className="muted">{t("changes.days")}: </span>
          <s>{daysText(diff.days.before) || t("days.rotation")}</s>
          <span aria-hidden="true"> → </span>
          {daysText(diff.days.after) || t("days.rotation")}
        </div>
      )}
      {diff.notes && (
        <div>
          <span className="muted">{t("changes.notes")}: </span>
          <s>{diff.notes.before || t("changes.none")}</s>
          <span aria-hidden="true"> → </span>
          {diff.notes.after || t("changes.none")}
        </div>
      )}
      {diff.reordered && <p className="muted">{t("changes.reordered")}</p>}
      {diff.regrouped && (
        <>
          <p className="muted">{t("changes.regrouped")}</p>
          <RoutineSummary content={props.after} />
        </>
      )}
      {diff.changes.length === 0 && !diff.days && !diff.notes && !diff.reordered && !diff.regrouped && <p className="muted">{t("changes.nothing")}</p>}
      {diff.changes.length > 0 && diff.same > 0 && <p className="muted">{t(diff.same === 1 ? "changes.sameOne" : "changes.same", { n: diff.same })}</p>}
    </div>
  );
}

interface Revision {
  number: number;
  author: string;
  comment: string | null;
  created_at: string;
}

/** Earlier versions of a routine, kept by the server: a tap shows what going back would change. */
export function RoutineVersions(props: { id: string; current: number; content: RoutineContent; onRestore: (content: RoutineContent) => void }) {
  const t = useT();
  const locale = useLocale();
  const token = useStore().token!;
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Revision[] | null>(null);
  const [chosen, setChosen] = useState<{ number: number; content: RoutineContent } | null>(null);
  const [failed, setFailed] = useState(false);
  const path = `/api/v1/routines/${props.id}/revisions`;
  useEffect(() => {
    if (!open) return;
    setFailed(false);
    request<{ revisions: Revision[] }>(token, "GET", path).then(
      (r) => setList(r.body.revisions.filter((x) => x.number !== props.current).reverse()),
      () => setFailed(true),
    );
  }, [open, token, path, props.current]);
  const choose = (number: number) => {
    if (chosen?.number === number) return setChosen(null);
    setFailed(false);
    request<{ content: RoutineContent }>(token, "GET", `${path}/${number}`).then(
      (r) => setChosen({ number, content: r.body.content }),
      () => setFailed(true),
    );
  };
  return (
    <section>
      <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t("versions.title")}
      </button>
      {open && failed && <p className="error">{t("routines.needsServer")}</p>}
      {open &&
        list?.map((r) => (
          <div key={r.number} className="version">
            <button className="row" aria-expanded={chosen?.number === r.number} onClick={() => choose(r.number)}>
              <span className="grow">
                <b>{t("versions.one", { n: r.number })}</b>
                <small>
                  {new Date(r.created_at).toLocaleDateString(dates(locale), { day: "numeric", month: "long", year: "numeric" })}
                  {r.comment ? ` · ${r.comment}` : ""}
                </small>
              </span>
            </button>
            {chosen?.number === r.number && (
              <div className="panel">
                <RoutineChanges before={props.content} after={chosen.content} />
                <div className="tools">
                  <button
                    onClick={() => {
                      props.onRestore(chosen.content);
                      setChosen(null);
                      setOpen(false);
                      scrollTo(0, 0);
                    }}
                  >
                    {t("versions.restore")}
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
    </section>
  );
}

/** The routine of a friend: to look at, not to change. */
export function RoutineOnly(props: { id: string }) {
  const routine = useStore().routines.get(props.id);
  return (
    <Page title={routine?.name ?? ""} back="/routines">
      {routine && <RoutineSummary content={routine.content} />}
    </Page>
  );
}
