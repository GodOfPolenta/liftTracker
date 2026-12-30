// SPDX-License-Identifier: AGPL-3.0-or-later
// Routines from the person's own AI, by copy and paste (docs/shared-routine.md, "With one's own AI"): the text to take there, the
// answer to bring back, and the routines to read before any is saved.
import { type FormEvent, useMemo, useState } from "react";
import { host } from "../lib/host";
import { askAgain, MAX_REQUEST, readAnswer, textFor } from "../lib/ownai";
import { withOwn } from "../lib/shared";
import { getState } from "../lib/store";
import { unitsOf } from "../lib/units";
import { navigate, Page, useLocale, useStore, useT } from "../ui";
import { Copyable } from "./Assistant";
import { RoutineList } from "./RoutineList";
import { fit, keepIt } from "./TakeRoutine";

/** Kept while the person goes to the AI and back, and between the two pages. */
let request = "";
let answer = "";

const read = (text: string) => {
  const { exercises, profile } = getState();
  return readAnswer(text, exercises, unitsOf(profile, "en"));
};

/** An answer of an AI pasted where a link was expected. */
export function takeAnswer(pasted: string): boolean {
  if (read(pasted) === null) return false;
  answer = pasted;
  navigate("/ownai/answer", { replace: true });
  return true;
}

export function OwnAi() {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const [asked, setAsked] = useState(request);
  const [personal, setPersonal] = useState(false);
  const [typed, setTyped] = useState(answer);
  const [problem, setProblem] = useState<"cut" | "none" | null>(null);
  const text = useMemo(() => textFor(state, { request: asked, personal, locale }), [state, asked, personal, locale]);
  const app = host();
  const share = app?.shareText ? () => app.shareText!(text) : null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    answer = typed;
    const found = read(typed);
    if (found === null || found === "cut") setProblem(found ?? "none");
    else navigate("/ownai/answer");
  };
  return (
    <Page narrow title={t("ownai.title")} back="/routines">
      <p>{t("ownai.about")}</p>
      <h2>{t("ownai.step1")}</h2>
      <textarea
        rows={4}
        maxLength={MAX_REQUEST}
        value={asked}
        aria-label={t("ownai.request")}
        placeholder={t("ownai.example")}
        onChange={(e) => {
          request = e.target.value;
          setAsked(request);
        }}
      />
      <p className="muted">{t("ownai.sent")}</p>
      <label className="check top">
        <input type="checkbox" checked={personal} onChange={(e) => setPersonal(e.target.checked)} />
        <span>
          {t("ownai.personal")}
          <small className="muted">{t("ownai.personalHelp")}</small>
        </span>
      </label>
      <h2>{t("ownai.step2")}</h2>
      <p>{t("ownai.copyHelp")}</p>
      <CopyText key={text} text={text} />
      {share && (
        <button className="big" onClick={share}>
          {t("ownai.share")}
        </button>
      )}
      <h2>{t("ownai.step3")}</h2>
      <p>{t("ownai.pasteHelp")}</p>
      <form className="stack" onSubmit={submit}>
        <textarea
          rows={4}
          value={typed}
          aria-label={t("ownai.answer")}
          placeholder={t("ownai.answer")}
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => {
            setTyped(e.target.value);
            setProblem(null);
          }}
        />
        <button className="primary big" disabled={typed.trim() === ""}>
          {t("ownai.read")}
        </button>
      </form>
      {problem && (
        <section className="panel" role="alert">
          <p className="error">{t(problem === "cut" ? "ownai.cut" : "ownai.none")}</p>
          <p>{t("ownai.tellIt")}</p>
          <Copyable label={t("ownai.message")} copy="ownai.copyMessage" text={askAgain(problem)} rows={3} />
        </section>
      )}
    </Page>
  );
}

/** The text is long and not written for the person: it opens with a tap, or stands there where it has to be copied by hand. */
function CopyText(props: { text: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  if (!navigator.clipboard) return <Copyable label={t("ownai.text")} copy="ownai.copy" text={props.text} rows={4} />;
  return (
    <>
      <button className="primary big" onClick={() => void navigator.clipboard.writeText(props.text).then(() => setCopied(true))}>
        {t(copied ? "assistant.copied" : "ownai.copy")}
      </button>
      <span className="sr-only" role="status">{copied && t("assistant.copied")}</span>
      <details>
        <summary>{t("ownai.see")}</summary>
        <textarea readOnly className="command" rows={12} aria-label={t("ownai.text")} value={props.text} />
      </details>
    </>
  );
}

export function OwnAiAnswer() {
  const state = useStore();
  const t = useT();
  const found = useMemo(() => read(answer), []);
  const [out, setOut] = useState<ReadonlySet<number>>(new Set());
  const mine = useMemo(() => (found && found !== "cut" ? found.routines.map((shared) => ({ shared, ...fit(shared, state) })) : []), [found, state]);
  if (!found || found === "cut") {
    return (
      <Page narrow title={t("ownai.title")} back="/ownai">
        <p>{t("ownai.gone")}</p>
        <button className="primary big" onClick={() => navigate("/ownai", { replace: true })}>
          {t("ownai.again")}
        </button>
      </Page>
    );
  }
  const chosen = mine.filter((_, i) => !out.has(i));
  const items = mine.flatMap((r) => r.content.exercises);
  const missing = new Set(mine.flatMap((r) => r.missing)).size;
  const add = () => {
    const ids = chosen.map((r) => keepIt(r.shared, r.content, { once: false, received: false }));
    answer = "";
    request = "";
    navigate(ids.length === 1 ? `/routines/${ids[0]}` : "/routines", { replace: true });
  };
  return (
    <Page narrow title={t("ownai.review")} back="/ownai">
      {mine.length > 0 && <p>{t("ownai.check")}</p>}
      {found.unknown.length > 0 && (
        <section className="panel">
          <p className="error">{t(found.unknown.length === 1 ? "ownai.unknownOne" : "ownai.unknown", { names: found.unknown.join(", ") })}</p>
          <p>{t("ownai.tellNames")}</p>
          <Copyable label={t("ownai.message")} copy="ownai.copyMessage" text={askAgain({ unknown: found.unknown })} rows={3} />
        </section>
      )}
      {mine.map((r, i) => (
        <section key={r.shared.name} className="stack">
          {mine.length === 1 ? (
            <h2>{r.shared.name}</h2>
          ) : (
            <h2>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!out.has(i)}
                  onChange={(e) => {
                    const next = new Set(out);
                    if (e.target.checked) next.delete(i);
                    else next.add(i);
                    setOut(next);
                  }}
                />
                {r.shared.name}
              </label>
            </h2>
          )}
          <RoutineList content={r.content} exercises={withOwn(r.shared, state.exercises)} missing={r.missing} />
        </section>
      ))}
      <p className="muted">
        {items.some((e) => !e.estimated && e.sets.some((s) => s.load_kg != null)) && `${t("received.loads")} `}
        {items.some((e) => e.estimated) && `${t("received.estimated")} `}
        {missing > 0 && t(missing === 1 ? "received.missingOne" : "received.missing", { n: missing })}
      </p>
      {mine.length > 0 && (
        <div className="stays">
          <button className="primary big" disabled={chosen.length === 0} onClick={add}>
            {chosen.length > 1 ? t("ownai.addAll", { n: chosen.length }) : t("received.add")}
          </button>
        </div>
      )}
      <button className="small" onClick={() => navigate("/ownai", { replace: true })}>
        {t("ownai.other")}
      </button>
    </Page>
  );
}
