// SPDX-License-Identifier: AGPL-3.0-or-later
// The assistant of the server (docs/assistant.md): asks for the consent, then a chat, by typing or by voice.

import { type ChangeEvent, type FormEvent, type MouseEvent, type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { gymInUse } from "../lib/gyms";
import { blocks, canRetry, type ChatMessage, type ChatState, type Choice, type Done, gymFor, lastChoice, type Told, type Words } from "../lib/chat";
import { cameraApart } from "../lib/host";
import { uuidv7 } from "../lib/ids";
import { LOCAL_BUILD } from "../lib/local";
import type { MessageKey } from "../lib/messages";
import { MAX_PICTURES, type Picture, pictureOf } from "../lib/pictures";
import { other } from "../lib/other";
import { ask } from "../lib/question";
import type { Gym } from "../lib/types";
import { activeWorkout, getState, sync } from "../lib/store";
import { canListen, joined, listen } from "../lib/voice";
import { forAssistant } from "../lib/workoutchange";
import { Icon, Lines, navigate, Page, useLocale, useStore, useT } from "../ui";
import { type GymAnswer, GymChangeCard } from "./GymChangeCard";
import { ProposalCard } from "./Routines";
import { WorkoutChangeCard } from "./WorkoutChangeCard";

const POLL_MS = 1500;
const MAX_CHARS = 4000;
/** From here on the page says how much of the month is used. */
const NEARLY = 80;
const POSSIBLE = !LOCAL_BUILD && import.meta.env.MODE !== "demo";
/** Ways to begin about the workout in progress: the person completes them. */
const BEGINNINGS = ["chat.workout.failed", "chat.workout.wrong", "chat.workout.forgot"] as const satisfies readonly MessageKey[];
const IDEAS = ["chat.idea1", "chat.idea2", "chat.idea3"] as const satisfies readonly MessageKey[];

/** The last state seen, so that a page opens as it was left, and what is written and not sent. */
let seen: ChatState | null = null;
let draft = "";
let attached: Picture[] = [];
/** The first words that a page put in the field: the next page replaces them, if nobody touched them. */
let suggested = "";
/** The field takes the focus when the chat was opened to write about something. */
let writeAtOnce = false;
/** The gym chosen here and when. After the first message the server keeps it, with the message. */
let chosenGym: Choice | null = null;
/** The pictures sent from here, by message: the server does not give them back. */
const sent = new Map<string, Picture[]>();
/** What was being sent when the server did not answer: sent again it keeps its id, so it cannot be there twice. */
let unsure: { id: string; text: string; pictures: Picture[] } | null = null;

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
    chosenGym = null;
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
      <Lines text={t("chat.sent")} />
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

/** The gyms of the person, shared ones too, and the one the chat writes for. */
function useGym(messages: ChatMessage[]): { gyms: Gym[]; own: string | null | undefined; chosen: string | null; choose: (id: string) => void } {
  const state = useStore();
  const [, redraw] = useState(0);
  const gyms = [...state.gyms.values()].filter((g) => !g.deleted_at);
  const choose = (id: string) => {
    chosenGym = { id, at: Date.now() };
    redraw((n) => n + 1);
  };
  const own = gymInUse(state)?.id;
  return { gyms, own, chosen: gymFor(gyms, lastChoice(messages, chosenGym, Date.now()), own), choose };
}

/** Pressing a button must not close the keyboard first: the page would move the button from under the finger. */
function keepKeyboard(e: MouseEvent): void {
  if ((e.target as Element).closest("button")) e.preventDefault();
}

function Conversation(props: { state: Exclude<ChatState, { state: "off" }>; set: (state: ChatState) => void; offline: boolean }) {
  const t = useT();
  const { state, set } = props;
  const { messages, working } = state;
  const [error, setError] = useState<MessageKey | null>(null);
  const question = useRef<HTMLDivElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const shot = useRef<HTMLInputElement>(null);
  const { gyms, own, chosen: gym, choose } = useGym(messages);
  const store = useStore();
  /** They arrive after the answer and make the page longer. */
  const proposals = store.proposals.length;
  const during = activeWorkout(store);
  const here = gyms.length > 1 ? gyms.find((g) => g.id === gym) : undefined;
  const lastQuestion = messages.findLastIndex((m) => m.role === "user");
  // The proposals of an answer come with the other data of the server.
  useEffect(() => {
    if (!working) void sync();
  }, [working]);
  useEffect(() => {
    // Newer browsers return a promise here, which must not become the clean-up of the effect.
    question.current?.scrollIntoView({ block: "start" });
  }, [messages.length, proposals]);

  // The buttons of a proposal stay in sight just above what is at the bottom, the field or the limit (styles.css, "decide").
  const chat = useRef<HTMLDivElement>(null);
  const limited = state.limit !== null;
  useEffect(() => {
    const bottom = chat.current?.nextElementSibling;
    if (!(bottom instanceof HTMLElement)) return;
    const page = document.documentElement;
    const measured = new ResizeObserver(() => page.style.setProperty("--field", `${bottom.offsetHeight}px`));
    // With its padding: the bar of the rest changes that alone.
    measured.observe(bottom, { box: "border-box" });
    return () => {
      measured.disconnect();
      page.style.removeProperty("--field");
    };
  }, [limited]);

  /** `again`: the message that failed, whose pictures the server still has. */
  const send = async (text: string, pictures: Picture[] = [], again?: string): Promise<boolean> => {
    setError(null);
    // A gym or a routine just changed here must be there before the question about it.
    if (getState().pending.size > 0) {
      await sync().catch(() => undefined);
      if (getState().pending.size > 0) {
        setError("chat.offline");
        return false;
      }
    }
    const before = again ? messages.find((m) => m.id === again)?.gym_id : null;
    const about = again ? (gyms.some((g) => g.id === before) ? before : null) : gym;
    const id = unsure?.text === text && unsure.pictures === pictures ? unsure.id : uuidv7();
    // It is only on this device, so it goes with every message, as it is now.
    const workout = activeWorkout();
    try {
      set(await call("POST", "/messages", { id, text, ...(workout && { workout: forAssistant(workout) }), ...(about && { gym_id: about }), ...(pictures.length > 0 && { pictures: pictures.map((p) => p.data) }) }));
      const shown = again ? sent.get(again) : pictures;
      if (shown?.length) sent.set(id, shown);
      unsure = null;
      return true;
    } catch (e) {
      const failure = e instanceof ApiFailure ? e : null;
      unsure = failure?.status === null ? { id, text, pictures } : null;
      setError(failure?.code === "limit_reached" ? "chat.limit.person" : failure?.code === "busy" ? "chat.busy" : failure?.status === null ? "chat.offline" : "chat.problem.failed");
      if (failure?.status !== null) void call("GET").then(set, () => undefined);
      return false;
    }
  };

  /** Said where it is not plain: a gym that is not the person's own, or another one than for the message before. */
  const forGym = (i: number): string | undefined => {
    const id = messages[i]!.gym_id;
    const last = messages.slice(0, i).findLast((m) => m.role === "user")?.gym_id;
    if (!id || gyms.length < 2 || (id === own && (last ?? own) === own)) return undefined;
    return gyms.find((g) => g.id === id)?.name;
  };

  return (
    <>
      <div ref={chat} className="chat" role="log" onMouseDown={keepKeyboard}>
        {messages.length === 0 && (
          <>
            <p className="muted">{t("chat.empty")}</p>
            {!state.limit && !during && (
              <div className="chips">
                <button disabled={working !== null} onClick={() => attached.length < MAX_PICTURES && (cameraApart() ? shot : files).current?.click()}>
                  {t("chat.ideaPicture")}
                </button>
                {IDEAS.map((k) => (
                  <button key={k} disabled={working !== null} onClick={() => void send(t(k))}>
                    {t(k)}
                  </button>
                ))}
                {here && (
                  <button disabled={working !== null} onClick={() => void send(t("chat.ideaGym"))}>
                    {t("chat.ideaGymNamed", { name: here.name })}
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={m.id} className="asked" ref={i === lastQuestion ? question : undefined}>
              <span className="sr-only">{t("chat.you")}</span>
              <Pictures message={m} />
              {m.text}
              {forGym(i) && <small className="muted">{t("chat.forGym", { name: forGym(i)! })}</small>}
            </div>
          ) : (
            <Answer key={m.id} message={m} askedAt={messages[i - 1]?.at ?? null} onDecided={() => void call("GET").then(set, () => undefined)} onRetry={i === messages.length - 1 && !working && m.problem && canRetry(m.problem) ? () => void send(messages[i - 1]!.text, [], messages[i - 1]!.id) : undefined} />
          ),
        )}
        {working && <p className="muted thinking">{t(`chat.${working}`)}</p>}
      </div>
      {state.limit ? (
        <p className="composer muted">{t(`chat.limit.${state.limit}`)}</p>
      ) : (
        <Composer gyms={gyms} gym={gym} onGym={choose} files={files} shot={shot} begin={during !== undefined && !messages.some((m) => m.at > during.started_at)} busy={working !== null} used={state.used_percent} problem={error ?? (props.offline ? (working ? "chat.waitingServer" : "routines.needsServer") : null)} onSend={send} />
      )}
    </>
  );
}

function Pictures(props: { message: ChatMessage }) {
  const t = useT();
  const n = props.message.pictures ?? 0;
  const here = sent.get(props.message.id);
  if (n === 0) return null;
  if (!here) return <small className="muted">{n === 1 ? t("chat.onePicture") : t("chat.pictures", { n })}</small>;
  return (
    <span className="pictures">
      {here.map((p, i) => (
        <img key={p.url} src={p.url} alt={t("chat.picture", { n: i + 1 })} />
      ))}
    </span>
  );
}

function Text(props: { words: Words[] }) {
  return props.words.map((w, i) => (w.bold ? <b key={i}>{w.text}</b> : w.text));
}

function Answer(props: { message: ChatMessage; askedAt: string | null; onDecided: () => void; onRetry?: () => void }) {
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
        d.kind === "feedback" ? <FeedbackCard key={d.id} done={d} onDecided={props.onDecided} /> : d.kind === "gym" ? <GymChangeCard key={d.id} done={d} decide={decideGym} reload={props.onDecided} /> : d.kind === "workout" ? <WorkoutChangeCard key={d.id} done={d} askedAt={props.askedAt} decide={decideWorkout} reload={props.onDecided} /> : <Left key={d.id} done={d} onDecided={props.onDecided} />
      ))}
      {problem && <p className="error">{t(`chat.problem.${problem}`)}</p>}
      {props.onRetry && <button onClick={props.onRetry}>{t("chat.retry")}</button>}
    </div>
  );
}

/** Returns the gym that has the change now, which the chat then writes for. */
async function decideGym(id: string, answer: GymAnswer): Promise<string | null> {
  const next = await call("PUT", `/gym-changes/${id}`, answer);
  const made = next.state === "off" ? undefined : next.messages.flatMap((m) => m.done ?? []).find((d) => d.kind === "gym" && d.id === id);
  const gym = (made?.kind === "gym" && made.gym_id) || null;
  if (answer.approve && gym) chosenGym = { id: gym, at: Date.now() };
  return gym;
}

async function decideWorkout(id: string, approve: boolean): Promise<void> {
  await call("PUT", `/workout-changes/${id}`, { approve });
}

/** A proposal still to decide is decided here, where its reasons are; then it becomes a line. */
function Left(props: { done: Done; onDecided: () => void }) {
  const t = useT();
  const { done } = props;
  const state = useStore();
  const [decided, setDecided] = useState<Done["status"]>(null);
  const row = useRef<HTMLButtonElement>(null);
  const proposal = state.proposals.find((p) => p.id === done.id);
  // The button that was pressed is gone: the focus goes to what took its place.
  useEffect(() => {
    if (decided !== null) row.current?.focus({ preventScroll: true });
  }, [decided]);
  const decide = (decision: "approve" | "reject") => {
    setDecided(decision === "approve" ? "approved" : "rejected");
    props.onDecided();
  };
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
  if (proposal && decided === null) return <ProposalCard proposal={proposal} onDecided={decide} />;
  const status = decided ?? done.status ?? "superseded";
  // Sent to a friend, or not: it was never one of this person's routines.
  if (done.send_to) {
    return (
      <div className="row note-saved">
        <span className="grow">
          <small>{t(status === "approved" ? "share.sent" : "proposal.notSent", { name: done.send_to })}</small>
          <b>{done.name}</b>
        </span>
      </div>
    );
  }
  return (
    <button ref={row} className="row note-saved" onClick={() => navigate(status === "approved" && done.routine_id ? `/routines/${done.routine_id}` : "/routines")}>
      <span className="grow">
        <small>{t(`chat.proposal.${status}`)}</small>
        <b>{done.name}</b>
      </span>
      <Icon name="next" size={20} />
    </button>
  );
}

/** Feedback on the app: the person reads it, and sends it or not. */
function FeedbackCard(props: { done: Told; onDecided: () => void }) {
  const t = useT();
  const { done } = props;
  const [decided, setDecided] = useState<Told["status"]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (decided !== undefined) row.current?.focus({ preventScroll: true });
  }, [decided]);
  const decide = async (send: boolean) => {
    setBusy(true);
    setError(false);
    try {
      await call("PUT", `/feedback/${done.id}`, { send });
      setDecided(send ? "sent" : "dismissed");
      props.onDecided();
    } catch (e) {
      // Decided already, when only the answer to the first tap was lost: the server knows how.
      if (e instanceof ApiFailure && e.status !== null) props.onDecided();
      else setError(true);
      setBusy(false);
    }
  };
  const status = decided ?? done.status ?? "dismissed";
  if (status !== "draft") {
    return (
      <div ref={row} tabIndex={-1} className="row note-saved">
        <span className="grow">
          <small>{t(status === "dismissed" ? "chat.feedback.dismissed" : "chat.feedback.sent")}</small>
          <span className="said">{done.name}</span>
        </span>
      </div>
    );
  }
  return (
    <section className="panel">
      <b>{t("chat.feedback.title")}</b>
      <p className="said">{done.name}</p>
      <small className="muted">{t("chat.feedback.who")}</small>
      {error && <p className="error" role="alert">{t("routines.needsServer")}</p>}
      <div className="tools">
        <button className="primary" disabled={busy} onClick={() => void decide(true)}>
          {t("chat.feedback.send")}
        </button>
        <button disabled={busy} onClick={() => void decide(false)}>
          {t("chat.feedback.drop")}
        </button>
      </div>
    </section>
  );
}

function Composer(props: { /** Offers ways to begin about the workout in progress. */ begin: boolean; gyms: Gym[]; gym: string | null; onGym: (id: string) => void; files: RefObject<HTMLInputElement | null>; shot: RefObject<HTMLInputElement | null>; busy: boolean; used: number; problem: MessageKey | null; onSend: (text: string, pictures: Picture[]) => Promise<boolean> }) {
  const t = useT();
  const locale = useLocale();
  const [text, setText] = useState(draft);
  const [pictures, setPictures] = useState(attached);
  const [opening, setOpening] = useState(false);
  const [pictureProblem, setPictureProblem] = useState<MessageKey | null>(null);
  const { files, shot } = props;
  /** The camera or the gallery, where they are two choices. */
  const [apart] = useState(cameraApart);
  const [choosing, setChoosing] = useState(false);
  const camera = useRef<HTMLButtonElement>(null);
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceProblem, setVoiceProblem] = useState<MessageKey | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const stoppedAt = useRef(0);
  const field = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const write = (next: string) => {
    draft = next.slice(0, MAX_CHARS);
    setText(draft);
  };
  const attach = (next: Picture[]) => {
    attached = next;
    setPictures(next);
  };
  const add = async (chosen: File[]) => {
    setChoosing(false);
    const room = MAX_PICTURES - pictures.length;
    setPictureProblem(chosen.length > room ? "chat.picture.many" : null);
    setOpening(true);
    const opened = await Promise.allSettled(chosen.slice(0, room).map(pictureOf));
    if (opened.some((o) => o.status === "rejected")) setPictureProblem("chat.picture.bad");
    attach([...attached, ...opened.flatMap((o) => (o.status === "fulfilled" ? [o.value] : []))]);
    setOpening(false);
  };
  const take = (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = [...(e.target.files ?? [])];
    e.target.value = "";
    if (chosen.length > 0) void add(chosen);
  };
  const pick = (from: RefObject<HTMLInputElement | null>) => {
    setChoosing(false);
    // The button pressed is going away.
    if (document.activeElement !== field.current) camera.current?.focus({ preventScroll: true });
    from.current?.click();
  };
  // As tall as what is written, up to about five lines (styles.css).
  useEffect(() => {
    const f = field.current;
    const around = form.current;
    if (!f || !around) return;
    // The page must not get shorter while the field is measured, or it moves at every letter.
    around.style.minHeight = `${around.offsetHeight}px`;
    f.style.height = "auto";
    f.style.height = `${f.scrollHeight}px`;
    around.style.minHeight = "";
  }, [text]);
  useEffect(() => () => stop.current?.(), []);
  useEffect(() => {
    if (!writeAtOnce) return;
    writeAtOnce = false;
    field.current?.focus({ preventScroll: true });
    field.current?.setSelectionRange(draft.length, draft.length);
  }, []);
  // Whoever is at the end of the chat stays there when the keyboard comes or the field grows.
  useEffect(() => {
    const page = document.documentElement;
    let atEnd = false;
    const look = () => {
      atEnd = page.scrollHeight - innerHeight - scrollY < 24;
    };
    const stay = () => {
      if (atEnd) scrollTo(0, page.scrollHeight);
    };
    look();
    addEventListener("scroll", look, { passive: true });
    // Where the keyboard lies over the page, only the part in sight changes (lib/keyboard.ts).
    const part = window.visualViewport ?? window;
    part.addEventListener("resize", stay);
    const grown = new ResizeObserver(stay);
    if (form.current) grown.observe(form.current);
    // An answer makes the page longer without moving it: whoever reads its beginning is not at the end.
    const longer = new ResizeObserver(look);
    const chat = form.current?.parentElement?.querySelector(".chat");
    if (chat) longer.observe(chat);
    return () => {
      removeEventListener("scroll", look);
      part.removeEventListener("resize", stay);
      grown.disconnect();
      longer.disconnect();
    };
  }, []);

  const speak = () => {
    if (listening) {
      stop.current?.();
      return;
    }
    const before = text;
    setVoiceProblem(null);
    setChoosing(false);
    stop.current = listen(
      locale === "it" ? "it-IT" : "en-US",
      (words) => write(joined(before, words)),
      (why) => {
        if (stop.current) stoppedAt.current = Date.now();
        stop.current = null;
        setListening(false);
        if (why === "missing" || why === "denied") setVoiceProblem(`chat.voice.${why}`);
      },
    );
    setListening(stop.current !== null);
  };
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    // "Send" stands where "Stop" was: the second tap of a double tap sends nothing.
    if (Date.now() - stoppedAt.current < 700) return;
    const now = text.trim();
    if ((now === "" && pictures.length === 0) || props.busy || sending || listening || opening) return;
    setChoosing(false);
    setSending(true);
    if (await props.onSend(now, pictures)) {
      write("");
      attach([]);
      setPictureProblem(null);
      // On a phone the keyboard leaves its room to the answer.
      if (!matchMedia("(hover: hover)").matches) field.current?.blur();
    }
    setSending(false);
  };
  return (
    <form
      ref={form}
      className="composer"
      onSubmit={(e) => void submit(e)}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !choosing) return;
        setChoosing(false);
        camera.current?.focus({ preventScroll: true });
      }}
    >
      {props.problem && <p className="error" role="alert">{t(props.problem)}</p>}
      {voiceProblem && <p className="error" role="alert">{t(voiceProblem)}</p>}
      {pictureProblem && <p className="error" role="alert">{t(pictureProblem, { n: MAX_PICTURES })}</p>}
      {listening && <p role="status">{t("chat.listening")}</p>}
      {props.used >= NEARLY && <small className="muted">{t("chat.used", { n: props.used })}</small>}
      {(pictures.length > 0 || opening) && (
        <div className="pictures">
          {pictures.map((p, i) => (
            <span key={p.url}>
              <img src={p.url} alt={t("chat.picture", { n: i + 1 })} />
              <button type="button" className="ghost" aria-label={t("chat.picture.remove", { n: i + 1 })} onClick={() => {
                  attach(pictures.filter((q) => q !== p));
                  setPictureProblem(null);
                  // This button is going away: the focus goes to the one that adds, once it is on again.
                  setTimeout(() => camera.current?.focus({ preventScroll: true }));
                }}
              >
                <Icon name="close" size={18} />
              </button>
            </span>
          ))}
          {opening && <small className="muted" role="status">{t("chat.picture.opening")}</small>}
        </div>
      )}
      <input ref={files} type="file" accept="image/*" multiple hidden onChange={take} />
      <input ref={shot} type="file" accept="image/*" capture="environment" hidden onChange={take} />
      {props.gyms.length > 1 && (
        <label className="for-gym">
          {t("chat.gym")}
          <select value={props.gym ?? ""} onChange={(e) => props.onGym(e.target.value)}>
            {props.gym === null && <option value="">{t("chat.gym.none")}</option>}
            {props.gyms.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {choosing && !listening && pictures.length < MAX_PICTURES && (
        <div className="chips" onMouseDown={keepKeyboard}>
          <button type="button" onClick={() => pick(shot)}>
            <Icon name="camera" size={20} /> {t("chat.picture.camera")}
          </button>
          <button type="button" onClick={() => pick(files)}>
            <Icon name="pictures" size={20} /> {t("chat.picture.gallery")}
          </button>
        </div>
      )}
      {props.begin && text === "" && pictures.length === 0 && !choosing && !listening && (
        <div className="chips" onMouseDown={keepKeyboard}>
          {BEGINNINGS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                write(`${t(k)}: `);
                field.current?.focus({ preventScroll: true });
              }}
            >
              {t(k)}
            </button>
          ))}
        </div>
      )}
      <div className="composer-line" onMouseDown={keepKeyboard}>
        {!listening && (
          <button ref={camera} type="button" className="ghost" aria-label={t("chat.picture.add")} aria-expanded={apart ? choosing : undefined} disabled={opening || pictures.length >= MAX_PICTURES} onClick={() => (apart ? setChoosing(!choosing) : files.current?.click())}>
            <Icon name="camera" />
          </button>
        )}
        <div className="field">
          <textarea
            ref={field}
            rows={1}
            maxLength={MAX_CHARS}
            aria-label={t("chat.write")}
            placeholder={t("chat.write")}
            value={text}
            readOnly={listening}
            onChange={(e) => {
              write(e.target.value);
              setChoosing(false);
            }}
            onKeyDown={(e) => {
              // With a real keyboard Enter sends; on a phone it is a new line, and the button sends.
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || !matchMedia("(hover: hover)").matches) return;
              e.preventDefault();
              void submit();
            }}
          />
          {!listening && canListen() && (
            <button type="button" className="ghost" aria-label={t("chat.speak")} onClick={speak}>
              <Icon name="microphone" />
            </button>
          )}
        </div>
        {listening ? (
          <button type="button" className="primary" onClick={speak}>
            {t("chat.stop")}
          </button>
        ) : (
          <button className="primary" disabled={(text.trim() === "" && pictures.length === 0) || props.busy || sending || opening}>
            {t("chat.send")}
          </button>
        )}
      </div>
    </form>
  );
}

/** Opens the chat on a subject, with the first words in the field: the person completes and sends them. Null without an assistant. */
export function useAskAssistant(): ((words: string, gym?: string) => void) | null {
  const [state] = useChat();
  if (state === null || state.state === "off" || other()) return null;
  return (words, gym) => {
    if (draft === "" || draft === suggested) draft = suggested = words;
    else if (!draft.includes(words.trim())) draft = `${draft.trimEnd()}\n${words}`.slice(0, MAX_CHARS);
    writeAtOnce = true;
    if (gym) chosenGym = { id: gym, at: Date.now() };
    navigate("/assistant");
  };
}

export function AskAbout(props: { words: string; label?: string; gym?: string }) {
  const t = useT();
  const open = useAskAssistant();
  if (!open) return null;
  return (
    <button className="banner" onClick={() => open(props.words, props.gym)}>
      {props.label ?? t("chat.open")}
      <Icon name="next" size={20} />
    </button>
  );
}

/** Whether this person has the assistant. Asked once: the whole chat is not read again at every page. */
function useHasChat(): boolean {
  const [state, setState] = useState(seen);
  useEffect(() => {
    if (!POSSIBLE || other() || (seen && seen.state !== "off")) return;
    let gone = false;
    call("GET").then(
      (next) => {
        seen = next;
        if (!gone) setState(next);
      },
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, []);
  return state !== null && state.state !== "off" && !other();
}

/** The same button at the top of the main pages and of the workout in progress, which goes with every message. */
export function AssistantButton() {
  const t = useT();
  if (!useHasChat()) return null;
  return (
    <button className="ask" aria-label={t("chat.title")} onClick={() => navigate("/assistant")}>
      <Icon name="chat" size={20} />
      <span>{t("chat.title")}</span>
    </button>
  );
}

/** Opens the chat from the page of the routines when there is none yet. */
export function ChatEntry() {
  const t = useT();
  if (!useHasChat()) return null;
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
          <button className="big danger" onClick={() => void leave()}>
            {t("chat.leave")}
          </button>
        </>
      )}
      {error && <p className="error" role="alert">{t("routines.needsServer")}</p>}
    </>
  );
}
