// SPDX-License-Identifier: AGPL-3.0-or-later
// The assistant of the server (docs/assistant.md): asks for the consent, then a chat, by typing or by voice.

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { blocks, canRetry, type ChatMessage, type ChatState, type Done, type Words } from "../lib/chat";
import { uuidv7 } from "../lib/ids";
import { LOCAL_BUILD } from "../lib/local";
import type { MessageKey } from "../lib/messages";
import { other } from "../lib/other";
import { ask } from "../lib/question";
import { getState, sync } from "../lib/store";
import { canListen, joined, listen } from "../lib/voice";
import { Icon, navigate, Page, useLocale, useStore, useT } from "../ui";
import { ProposalCard } from "./Routines";

const POLL_MS = 1500;
const MAX_CHARS = 4000;
/** From here on the page says how much of the month is used. */
const NEARLY = 80;
const POSSIBLE = !LOCAL_BUILD && import.meta.env.MODE !== "demo";
const IDEAS = ["chat.idea1", "chat.idea2", "chat.idea3"] as const satisfies readonly MessageKey[];

/** The last state seen, so that a page opens as it was left, and what is written and not sent. */
let seen: ChatState | null = null;
let draft = "";
/** What was being sent when the server did not answer: sent again it keeps its id, so it cannot be there twice. */
let unsure: { id: string; text: string } | null = null;

function call(method: string, path = "", body?: unknown): Promise<ChatState> {
  return request<ChatState>(getState().token, method, `/api/v1/assistant${path}`, body).then((r) => r.body);
}

/** The state of the assistant; null until it is known. Where there is no such server it stays null. */
export function useChat(): [ChatState | null, (state: ChatState) => void, boolean] {
  const [state, setState] = useState(seen);
  const [offline, setOffline] = useState(false);
  const set = useCallback((next: ChatState) => {
    seen = next;
    setState(next);
  }, []);
  const working = state !== null && state.state !== "off" ? state.working : null;
  useEffect(() => {
    if (!POSSIBLE || other()) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () =>
      call("GET")
        .then((next) => {
          if (gone) return;
          set(next);
          setOffline(false);
          if (next.state !== "off" && next.working) timer = setTimeout(read, POLL_MS);
        })
        .catch(() => {
          if (gone) return;
          setOffline(true);
          timer = setTimeout(read, POLL_MS * 4);
        });
    if (working) timer = setTimeout(read, POLL_MS);
    else void read();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [set, working !== null]);
  return [state, set, offline];
}

export function Chat() {
  const t = useT();
  const [state, set, offline] = useChat();
  const ready = state?.state === "ready";
  const fresh = async () => {
    if (!(await ask({ text: t("chat.newConfirm"), action: t("chat.new"), danger: true }))) return;
    await call("DELETE", "/messages").then(set, () => undefined);
  };
  return (
    <Page
      title={t("chat.title")}
      back="/routines"
      narrow
      actions={ready && state.messages.length > 0 && <button className="text" disabled={state.working !== null} onClick={() => void fresh()}>{t("chat.new")}</button>}
    >
      {state === null && offline && <p className="error" role="alert">{t("routines.needsServer")}</p>}
      {state?.state === "off" && <p className="muted">{t("chat.off")}</p>}
      {state?.state === "ask" && <Consent onDone={set} />}
      {ready && <Conversation state={state} set={set} offline={offline} />}
    </Page>
  );
}

function Consent(props: { onDone: (state: ChatState) => void }) {
  const t = useT();
  const [health, setHealth] = useState(false);
  const [error, setError] = useState(false);
  const agree = () => call("PUT", "/choices", { agreed: true, health }).then(props.onDone, () => setError(true));
  return (
    <>
      <p>{t("chat.about")}</p>
      <h2>{t("chat.sentTitle")}</h2>
      <p>{t("chat.sent")}</p>
      <label className="check">
        <input type="checkbox" checked={health} onChange={(e) => setHealth(e.target.checked)} />
        {t("chat.health")}
      </label>
      <h2>{t("chat.wrongTitle")}</h2>
      <p>{t("chat.wrong")}</p>
      {error && <p className="error" role="alert">{t("routines.needsServer")}</p>}
      <button className="primary big" onClick={() => void agree()}>
        {t("chat.agree")}
      </button>
      <p className="muted">{t("chat.undo")}</p>
    </>
  );
}

function Conversation(props: { state: Exclude<ChatState, { state: "off" }>; set: (state: ChatState) => void; offline: boolean }) {
  const t = useT();
  const { state, set } = props;
  const { messages, working } = state;
  const [error, setError] = useState<MessageKey | null>(null);
  const question = useRef<HTMLDivElement>(null);
  /** They arrive after the answer and make the page longer. */
  const proposals = useStore().proposals.length;
  const lastQuestion = messages.findLastIndex((m) => m.role === "user");
  // The proposals of an answer come with the other data of the server.
  useEffect(() => {
    if (!working) void sync();
  }, [working]);
  useEffect(() => {
    // Newer browsers return a promise here, which must not become the clean-up of the effect.
    question.current?.scrollIntoView({ block: "start" });
  }, [messages.length, proposals]);

  const send = async (text: string): Promise<boolean> => {
    setError(null);
    const id = unsure?.text === text ? unsure.id : uuidv7();
    try {
      set(await call("POST", "/messages", { id, text }));
      unsure = null;
      return true;
    } catch (e) {
      const failure = e instanceof ApiFailure ? e : null;
      unsure = failure?.status === null ? { id, text } : null;
      setError(failure?.code === "limit_reached" ? "chat.limit.person" : failure?.code === "busy" ? "chat.busy" : failure?.status === null ? "chat.offline" : "chat.problem.failed");
      if (failure?.status !== null) void call("GET").then(set, () => undefined);
      return false;
    }
  };

  return (
    <>
      <div className="chat">
        {messages.length === 0 && <p className="muted">{t("chat.empty")}</p>}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={m.id} className="asked" ref={i === lastQuestion ? question : undefined}>
              <span className="sr-only">{t("chat.you")}</span>
              {m.text}
            </div>
          ) : (
            <Answer key={m.id} message={m} onRetry={i === messages.length - 1 && !working && m.problem && canRetry(m.problem) ? () => void send(messages[i - 1]!.text) : undefined} />
          ),
        )}
        <div role="status">{working && <p className="muted thinking">{t(`chat.${working}`)}</p>}</div>
      </div>
      {props.offline && <p className="error" role="alert">{t(working ? "chat.waitingServer" : "routines.needsServer")}</p>}
      {error && <p className="error" role="alert">{t(error)}</p>}
      {state.limit ? (
        <p className="composer muted">{t(`chat.limit.${state.limit}`)}</p>
      ) : (
        <Composer busy={working !== null} first={messages.length === 0} used={state.used_percent} onSend={send} />
      )}
    </>
  );
}

function Text(props: { words: Words[] }) {
  return props.words.map((w, i) => (w.bold ? <b key={i}>{w.text}</b> : w.text));
}

function Answer(props: { message: ChatMessage; onRetry?: () => void }) {
  const t = useT();
  const { text, done = [], problem } = props.message;
  return (
    <div className="answer">
      <span className="sr-only">{t("chat.it")}</span>
      {blocks(text).map((b, i) =>
        b.list ? (
          <ul key={i}>
            {b.items.map((item, j) => (
              <li key={j}>
                <Text words={item} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            <Text words={b.words} />
          </p>
        ),
      )}
      {done.map((d) => (
        <Left key={d.id} done={d} />
      ))}
      {problem && <p className="error">{t(`chat.problem.${problem}`)}</p>}
      {props.onRetry && <button onClick={props.onRetry}>{t("chat.retry")}</button>}
    </div>
  );
}

/** A proposal still to decide is decided here, where its reasons are; then it becomes a line. */
function Left(props: { done: Done }) {
  const t = useT();
  const { done } = props;
  const state = useStore();
  const [decided, setDecided] = useState<Done["status"]>(null);
  const proposal = state.proposals.find((p) => p.id === done.id);
  if (done.kind === "note") {
    return (
      <button className="row note-saved" onClick={() => navigate("/more/coach")}>
        <span className="grow">
          <small>{t("chat.noteSaved")}</small>
          <b>{done.name}</b>
        </span>
        <Icon name="next" size={20} />
      </button>
    );
  }
  if (proposal && decided === null) return <ProposalCard proposal={proposal} onDecided={(d) => setDecided(d === "approve" ? "approved" : "rejected")} />;
  const status = decided ?? done.status ?? "superseded";
  return (
    <p className="muted">
      <b>{done.name}</b> · {t(`chat.proposal.${status}`)}
    </p>
  );
}

function Composer(props: { busy: boolean; first: boolean; used: number; onSend: (text: string) => Promise<boolean> }) {
  const t = useT();
  const locale = useLocale();
  const [text, setText] = useState(draft);
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceProblem, setVoiceProblem] = useState<MessageKey | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const write = (next: string) => {
    draft = next.slice(0, MAX_CHARS);
    setText(draft);
  };
  // As tall as what is written, up to a third of the page (styles.css).
  useEffect(() => {
    const f = field.current;
    if (!f) return;
    f.style.height = "auto";
    f.style.height = `${f.scrollHeight}px`;
  }, [text]);
  useEffect(() => () => stop.current?.(), []);

  const speak = () => {
    if (listening) {
      stop.current?.();
      return;
    }
    const before = text;
    setVoiceProblem(null);
    stop.current = listen(
      locale === "it" ? "it-IT" : "en-US",
      (words) => write(joined(before, words)),
      (why) => {
        stop.current = null;
        setListening(false);
        if (why === "missing" || why === "denied") setVoiceProblem(`chat.voice.${why}`);
      },
    );
    setListening(stop.current !== null);
  };
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const now = text.trim();
    if (now === "" || props.busy || sending || listening) return;
    setSending(true);
    if (await props.onSend(now)) write("");
    setSending(false);
  };
  return (
    <form className="composer" onSubmit={(e) => void submit(e)}>
      {props.first && text === "" && (
        <div className="chips">
          {IDEAS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                write(t(k));
                field.current?.focus();
              }}
            >
              {t(k)}
            </button>
          ))}
        </div>
      )}
      {voiceProblem && <p className="error" role="alert">{t(voiceProblem)}</p>}
      {listening && <p role="status">{t("chat.listening")}</p>}
      <textarea
        ref={field}
        rows={1}
        maxLength={MAX_CHARS}
        aria-label={t("chat.write")}
        placeholder={t("chat.write")}
        value={text}
        readOnly={listening}
        onChange={(e) => write(e.target.value)}
        onKeyDown={(e) => {
          // With a real keyboard Enter sends; on a phone it is a new line, and the button sends.
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || !matchMedia("(hover: hover)").matches) return;
          e.preventDefault();
          void submit();
        }}
      />
      <div className="composer-tools">
        <small className="muted grow">{props.used >= NEARLY && t("chat.used", { n: props.used })}</small>
        {canListen() && (
          <button type="button" className="speak" onClick={speak}>
            {!listening && <Icon name="microphone" />}
            {t(listening ? "chat.stop" : "chat.speak")}
          </button>
        )}
        <button className="primary" disabled={text.trim() === "" || props.busy || sending || listening}>
          {t("chat.send")}
        </button>
      </div>
    </form>
  );
}

/** Opens the chat from the routines, where there is one. */
export function ChatEntry() {
  const t = useT();
  const [state] = useChat();
  if (state === null || state.state === "off") return null;
  return (
    <button className="banner" onClick={() => navigate("/assistant")}>
      {t("chat.open")}
      <Icon name="next" size={20} />
    </button>
  );
}

/** In the settings: the way to the chat, what it may read, and how to stop it. */
export function ChatSettings() {
  const t = useT();
  const [state, set] = useChat();
  const [error, setError] = useState(false);
  if (state === null || state.state === "off") return null;
  const choose = (agreed: boolean, health: boolean) => {
    setError(false);
    void call("PUT", "/choices", { agreed, health }).then(set, () => setError(true));
  };
  const leave = async () => {
    if (await ask({ text: t("chat.leaveConfirm"), action: t("chat.leave"), danger: true })) choose(false, false);
  };
  return (
    <>
      <div className="rows">
        <button className="row" onClick={() => navigate("/assistant")}>
          <span className="grow">
            <b>{t("chat.settings")}</b>
            <small>{t("chat.settingsHelp")}</small>
          </span>
          <Icon name="next" size={20} />
        </button>
      </div>
      {state.state === "ready" && (
        <>
          <label className="check">
            <input type="checkbox" checked={state.health} onChange={(e) => choose(true, e.target.checked)} />
            {t("chat.health")}
          </label>
          <button className="link danger" onClick={() => void leave()}>
            {t("chat.leave")}
          </button>
        </>
      )}
      {error && <p className="error" role="alert">{t("routines.needsServer")}</p>}
    </>
  );
}
