// SPDX-License-Identifier: AGPL-3.0-or-later
// Giving a routine to someone else: to friends through the server, to anyone with a QR code or a link (docs/shared-routine.md).
import { useEffect, useMemo, useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { type Friend, readAround, useAround } from "../lib/around";
import { gymInUse } from "../lib/gyms";
import { host } from "../lib/host";
import type { MessageKey } from "../lib/messages";
import { loadsFor } from "../lib/plates";
import { codeOf, type Code, hasNotes, MAX_MESSAGE, pack, type Packed, toSend, toShare } from "../lib/shared";
import { getState, type State } from "../lib/store";
import type { Exercise, Gym, Proposal, Routine } from "../lib/types";
import { Page, navigate, useStore, useT } from "../ui";
import { Copyable } from "./Assistant";
import type { CopyState } from "./Copy";
import { QrCode } from "./Devices";
import { useStats } from "./Progress";

type Outcome = "sent" | "too_many" | "not_shared" | "offline" | "failed";
export const OUTCOMES: Record<Outcome, MessageKey> = { sent: "share.sent", too_many: "share.tooMany", not_shared: "share.notShared", offline: "share.offline", failed: "share.failed" };

export async function sendTo(friend: string, doc: unknown): Promise<Outcome> {
  try {
    await request(getState().token, "POST", `/api/v1/friends/${friend}/routines`, doc);
    return "sent";
  } catch (e) {
    const code = e instanceof ApiFailure ? e.code : "";
    return code === "too_many" || code === "not_shared" ? code : code === "offline" || code === "unreachable" ? "offline" : "failed";
  }
}

const invitation = (gym: Gym | undefined) => (gym ? { name: gym.name, loadsFor: (e: Exercise | undefined) => loadsFor(gym, e) } : null);

/** What the assistant wrote for a friend, as it is sent. */
export function forFriend(p: Proposal, { exercises, gyms }: Pick<State, "exercises" | "gyms">) {
  return toSend(toShare(p, exercises, true, true), { message: p.send_to?.message?.trim() ?? "", gym: invitation(gyms.get(p.send_to?.gym_id ?? "")), exercises });
}

/** Whether the notes go along, chosen once for every way of sharing the routine. */
let choice: { id: string; notes: boolean } | null = null;

function useNotes(routine: Routine): { any: boolean; notes: boolean; set: (notes: boolean) => void } {
  const { around } = useAround();
  const [mine, setMine] = useState(choice?.id === routine.id ? choice.notes : null);
  const any = hasNotes(routine.content);
  return {
    any,
    notes: any && (mine ?? around?.friends_see?.routine_notes ?? true),
    set: (notes) => {
      choice = { id: routine.id, notes };
      setMine(notes);
    },
  };
}

function usePacked(routine: Routine, notes: boolean): Packed | null {
  const { exercises, me } = useStore();
  const [packed, setPacked] = useState<Packed | null>(null);
  useEffect(() => {
    let current = true;
    void pack(toShare(routine, exercises, notes), me?.name || null).then((p) => current && setPacked(p));
    return () => void (current = false);
  }, [routine, exercises, notes, me?.name]);
  return packed;
}

/** The link goes to the app the person chooses; where the phone or the browser cannot ask, it is there to copy. */
export function LinkButton(props: { link: string | null; label: MessageKey; text: string; help: MessageKey; primary?: boolean }) {
  const t = useT();
  const [shown, setShown] = useState(false);
  const { link, text } = props;
  const send = async () => {
    const app = host();
    if (app?.shareText) return app.shareText(`${text}\n${link}`);
    if (!navigator.share) return setShown(true);
    try {
      await navigator.share({ text, url: link! });
    } catch (e) {
      // Closed by the person: nothing to say.
      if ((e as Error).name !== "AbortError") setShown(true);
    }
  };
  return (
    <>
      <button className={props.primary ? "primary big" : "big"} disabled={!link} onClick={() => void send()}>
        {t(props.label)}
      </button>
      {shown && link && (
        <section className="panel">
          <p>{t(props.help)}</p>
          <Copyable label={t(props.label)} copy="share.linkCopy" text={link} primary />
        </section>
      )}
    </>
  );
}

function Send(props: { routine: Routine; notes: boolean; friends: Friend[]; failed: boolean }) {
  const state = useStore();
  const t = useT();
  const { routine, friends } = props;
  // A routine that comes from a friend goes back to them more often than to others.
  const back = friends.filter((f) => f.name === routine.received?.from);
  const [chosen, setChosen] = useState<string[] | null>(null);
  const to = chosen ?? (back.length === 1 ? [back[0]!.id] : []);
  const gym = gymInUse(state);
  const [invite, setInvite] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ name: string; outcome: Outcome }[]>([]);
  const send = async () => {
    setBusy(true);
    setDone([]);
    const doc = toSend(toShare(routine, state.exercises, props.notes), {
      message: message.trim(),
      gym: invite ? invitation(gym) : null,
      exercises: state.exercises,
    });
    const results = await Promise.all(
      friends
        .filter((f) => to.includes(f.id))
        .map(async (f) => ({ id: f.id, name: f.name, outcome: await sendTo(f.id, doc) })),
    );
    setDone(results);
    // Those who did not get it stay chosen, to try again.
    setChosen(results.filter((r) => r.outcome !== "sent").map((r) => r.id));
    if (results.every((r) => r.outcome === "sent")) setMessage("");
    setBusy(false);
  };
  return (
    <section className="stack">
      <h2>{t("share.friends")}</h2>
      <div role="group" aria-label={t("share.friends")}>
        {friends.map((f) => (
          <label key={f.id} className="check">
            <input
              type="checkbox"
              checked={to.includes(f.id)}
              onChange={(e) => {
                setDone([]);
                setChosen(e.target.checked ? [...to, f.id] : to.filter((x) => x !== f.id));
              }}
            />
            {f.name}
          </label>
        ))}
      </div>
      {props.failed && <p className="muted">{t("share.serverDown")}</p>}
      {gym && (
        <label className="check top">
          <input type="checkbox" checked={invite} onChange={(e) => setInvite(e.target.checked)} />
          <span>
            {t("share.gym", { name: gym.name })}
            <small className="muted">{t("share.gymHelp")}</small>
          </span>
        </label>
      )}
      <textarea rows={2} maxLength={MAX_MESSAGE} aria-label={t("share.message")} placeholder={t("share.message")} value={message} onChange={(e) => setMessage(e.target.value)} />
      <button className="primary big" disabled={busy || to.length === 0} onClick={() => void send()}>
        {t(busy ? "share.sending" : "share.send")}
      </button>
      <div role="status">
        {done.map((d) => (
          <p key={d.name} className={d.outcome === "sent" ? "sent" : "error"}>
            {t(OUTCOMES[d.outcome], { name: d.name })}
          </p>
        ))}
      </div>
    </section>
  );
}

export function ShareRoutine(props: { routine: Routine }) {
  const t = useT();
  const { routine } = props;
  const { around, copies } = useAround();
  const copy = useStats<CopyState>(copies ? "/api/v1/me/copy" : null).data;
  const there = useStats<{ friends: Friend[] }>(copy?.connected ? "/api/v1/me/copy/friends" : null);
  useEffect(() => void readAround(), []);
  const friends = [...(around?.friends ?? []), ...(there.data?.friends ?? [])];
  const { any, notes, set } = useNotes(routine);
  const packed = usePacked(routine, notes);
  return (
    <Page narrow title={t("share.of", { name: routine.name })} back={`/routines/${routine.id}`}>
      <p className="muted">{t("share.help")}</p>
      {any && (
        <label className="check">
          <input type="checkbox" checked={notes} onChange={(e) => set(e.target.checked)} />
          {t("share.notes")}
        </label>
      )}
      {(friends.length > 0 || there.failed) && <Send routine={routine} notes={notes} friends={friends} failed={there.failed} />}
      <section className="stack">
        <h2>{t("share.anyone")}</h2>
        <p className="muted">{t("share.anyoneHelp")}</p>
        <button className="big" disabled={!packed} onClick={() => navigate(`/routines/${routine.id}/qr`)}>
          {t("share.qr")}
        </button>
        <LinkButton link={packed?.link ?? null} label="share.link" text={t("share.linkText", { name: routine.name })} help="share.linkCopyHelp" />
      </section>
    </Page>
  );
}

export function RoutineQr(props: { routine: Routine }) {
  const { routine } = props;
  const { exercises, me } = useStore();
  const t = useT();
  const { notes } = useNotes(routine);
  const packed = usePacked(routine, notes);
  const bare = usePacked(routine, false);
  const code = useMemo<Code | null | undefined>(() => (packed && bare ? codeOf(packed, notes ? bare : null) : undefined), [packed, bare, notes]);
  const own = routine.content.exercises.some((e) => exercises.get(e.exercise_id)?.source === "custom");
  return (
    <Page narrow title={t("share.qrOf", { name: routine.name })} back={`/routines/${routine.id}/share`}>
      {code === null && <p>{t("share.qrTooLong")}</p>}
      {code && (
        <>
          <section className="pairing large">
            <p>{t("share.scan")}</p>
            <QrCode text={code.before} digits={code.digits} level={code.level} label={t("share.qrOf", { name: routine.name })} />
          </section>
          {code.withoutNotes && <p>{t("share.qrWithoutNotes")}</p>}
          <p className="muted">
            {t(notes && !code.withoutNotes ? "share.holdsNotes" : "share.holds")} {own && `${t("share.holdsOwn")} `}
            {me?.name && t("share.holdsName", { name: me.name })}
          </p>
          <p className="muted">{t("share.lasts")}</p>
        </>
      )}
      <LinkButton link={packed?.link ?? null} label="share.link" text={t("share.linkText", { name: routine.name })} help="share.linkCopyHelp" />
    </Page>
  );
}
