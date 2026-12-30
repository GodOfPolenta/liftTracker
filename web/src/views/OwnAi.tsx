// SPDX-License-Identifier: AGPL-3.0-or-later
// Routines from the person's own AI, by copy and paste (docs/shared-routine.md, "With one's own AI"): the text to take there, the
// answer to bring back, and the routines to read before any is saved.
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { host } from "../lib/host";
import { askAgain, MAX_REQUEST, readAnswer, textFor } from "../lib/ownai";
import type { MessageKey } from "../lib/messages";
import { withOwn } from "../lib/shared";
import { getState } from "../lib/store";
import { unitsOf } from "../lib/units";
import { navigate, Page, useLocale, useStore, useT } from "../ui";
import { Copyable } from "./Assistant";
import { RoutineList } from "./RoutineList";
import { fit, keepIt } from "./TakeRoutine";

/** Kept while the person goes to the AI and back: a phone may close the page meanwhile. */
const KEY = "ownai";
interface Draft {
  request: string;
  personal: boolean;
  answer: string;
}
const NONE: Draft = { request: "", personal: false, answer: "" };

function stored(): Draft {
  try {
    return { ...NONE, ...(JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as Partial<Draft>) };
  } catch {
    return NONE;
  }
}
let draft = stored();
function remember(change: Partial<Draft>): void {
  draft = { ...draft, ...change };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // No room, or not allowed: it stays until the page is closed.
  }
}

const read = (text: string) => {
  const { exercises, profile } = getState();
  return readAnswer(text, exercises, unitsOf(profile, "en"));
};

/** An answer of an AI pasted where a link was expected. */
export function takeAnswer(pasted: string): boolean {
  if (read(pasted) === null) return false;
  remember({ answer: pasted });
  navigate("/ownai/answer", { replace: true });
  return true;
}

/** `paste`: the person comes back with a new answer, and the page opens where it goes. */
export function OwnAi(props: { paste: boolean }) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const [request, setRequest] = useState(draft.request);
  const [personal, setPersonal] = useState(draft.personal);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<"cut" | "none" | null>(null);
  const third = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (props.paste || problem) third.current?.scrollIntoView();
  }, [props.paste, problem]);
  const text = useMemo(() => textFor(state, { request, personal, locale }), [state, request, personal, locale]);
  const app = host();
  const share = app?.shareText ? () => app.shareText!(text) : null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found = read(typed);
    if (found && (found.routines.length > 0 || found.unknown.length > 0)) {
      remember({ answer: typed });
      navigate("/ownai/answer");
      return;
    }
    setProblem(found ? "cut" : "none");
    // The next answer takes its place, and does not end up in the middle of this one.
    setTyped("");
  };
  return (
    <Page narrow title={t("ownai.title")} back="/routines">
      <p>{t("ownai.about")}</p>
      <h2>{t("ownai.step1")}</h2>
      <textarea
        rows={4}
        maxLength={MAX_REQUEST}
        value={request}
        aria-label={t("ownai.request")}
        placeholder={t("ownai.example")}
        onChange={(e) => {
          remember({ request: e.target.value });
          setRequest(e.target.value);
        }}
      />
      <p className="muted">{t("ownai.sent")}</p>
      <label className="check top">
        <input
          type="checkbox"
          checked={personal}
          onChange={(e) => {
            remember({ personal: e.target.checked });
            setPersonal(e.target.checked);
          }}
        />
        <span>
          {t("ownai.personal")}
          <small className="muted">{t("ownai.personalHelp")}</small>
        </span>
      </label>
      <h2>{t("ownai.step2")}</h2>
      <p>{t("ownai.copyHelp")}</p>
      <CopyText key={text} text={text} label="ownai.text" copy="ownai.copy" see="ownai.see" primary />
      {share && (
        <button className="big" onClick={share}>
          {t("ownai.share")}
        </button>
      )}
      <h2 ref={third} className="landing">{t("ownai.step3")}</h2>
      {problem ? (
        <section className="panel" role="alert">
          <p className="error">{t(problem === "cut" ? "ownai.cut" : "ownai.none")}</p>
          <p>{t("ownai.tellIt")}</p>
          <CopyText text={askAgain(problem)} label="ownai.message" copy="ownai.copyMessage" see="ownai.seeMessage" />
        </section>
      ) : (
        <p>{t("ownai.pasteHelp")}</p>
      )}
      <form className="stack" onSubmit={submit}>
        <textarea
          rows={4}
          value={typed}
          aria-label={t("ownai.answer")}
          placeholder={t("ownai.answer")}
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => setTyped(e.target.value)}
        />
        <button className="primary big" disabled={typed.trim() === ""}>
          {t("ownai.read")}
        </button>
      </form>
    </Page>
  );
}

/** The text is long and not written for the person: it opens with a tap, or stands there where it has to be copied by hand. */
function CopyText(props: { text: string; label: MessageKey; copy: MessageKey; see: MessageKey; primary?: boolean }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  if (!navigator.clipboard) return <Copyable label={t(props.label)} copy={props.copy} text={props.text} rows={4} />;
  // Once copied, the next thing to do is elsewhere: this is no longer the main button.
  return (
    <>
      <button className={props.primary && !copied ? "primary big" : "big"} onClick={() => void navigator.clipboard.writeText(props.text).then(() => setCopied(true))}>
        {t(copied ? "assistant.copied" : props.copy)}
      </button>
      <span className="sr-only" role="status">{copied && t("assistant.copied")}</span>
      <details>
        <summary>{t(props.see)}</summary>
        <textarea readOnly className="command" rows={12} aria-label={t(props.label)} value={props.text} />
      </details>
    </>
  );
}

export function OwnAiAnswer() {
  const state = useStore();
  const t = useT();
  const found = useMemo(() => read(draft.answer), []);
  const [out, setOut] = useState<ReadonlySet<number>>(new Set());
  const mine = useMemo(() => (found ? found.routines.map((shared) => ({ shared, ...fit(shared, state) })) : []), [found, state]);
  const again = () => navigate("/ownai/paste", { replace: true });
  if (!found) {
    return (
      <Page narrow title={t("ownai.title")} back="/ownai">
        <p>{t("ownai.gone")}</p>
        <button className="primary big" onClick={again}>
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
    remember(NONE);
    navigate(ids.length === 1 ? `/routines/${ids[0]}` : "/routines", { replace: true });
  };
  return (
    <Page narrow title={t("ownai.review")} back="/ownai">
      {mine.length > 0 && <p>{t("ownai.check")}</p>}
      {(found.unknown.length > 0 || found.faulty) && (
        <section className="panel">
          {found.unknown.length > 0 && <p className="error">{t(found.unknown.length === 1 ? "ownai.unknownOne" : "ownai.unknown", { names: found.unknown.join(", ") })}</p>}
          {found.faulty && <p className="error">{t("ownai.partly")}</p>}
          <p>{t("ownai.tellNames")}</p>
          <CopyText text={askAgain(found.unknown.length > 0 ? { unknown: found.unknown } : "cut")} label="ownai.message" copy="ownai.copyMessage" see="ownai.seeMessage" />
          <button className="big" onClick={again}>
            {t("ownai.again")}
          </button>
        </section>
      )}
      {mine.map((r, i) => (
        <section key={i} className="stack offered">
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
      {found.unknown.length === 0 && !found.faulty && (
        <button className="small" onClick={again}>
          {t("ownai.other")}
        </button>
      )}
    </Page>
  );
}
