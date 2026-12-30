// SPDX-License-Identifier: AGPL-3.0-or-later
// Becoming the coach of someone who accepts an invitation (docs/api.md, "Groups"; ADR 0038).
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { type Around, answerLater, justAccepted, readAround, setAround, useAround } from "../lib/around";
import { wholeDay } from "../lib/format";
import { host } from "../lib/host";
import type { MessageKey } from "../lib/messages";
import { coachAddress, coachLink, invitationOf, type Invitation, onlyHere, platformOf } from "../lib/pairing";
import { ask } from "../lib/question";
import { getState, openOther } from "../lib/store";
import { goBack, navigate, Page, useLocale, useT } from "../ui";
import { type Code, QrCode } from "./Devices";
import { LinkButton } from "./ShareRoutine";

const INVITATIONS = "/api/v1/me/coach-invitations";

function why(e: unknown): MessageKey {
  if (!(e instanceof ApiFailure)) return "setup.failed";
  if (e.code === "wrong_code") return "invite.wrongCode";
  if (e.code === "own_invitation") return "invite.own";
  if (e.code === "too_many_attempts") return "setup.tooMany";
  return e.status === null ? "setup.offline" : "setup.failed";
}

/** What a coach sees and does: the same words before the yes and after it. */
export function CoachMay() {
  const t = useT();
  const list = (keys: MessageKey[]) => (
    <ul>
      {keys.map((k) => (
        <li key={k}>{t(k)}</li>
      ))}
    </ul>
  );
  return (
    <>
      <section className="stack may">
        <h2>{t("coachSees.title")}</h2>
        {list(["coachSees.workouts", "coachSees.health", "coachSees.profile", "coachSees.notes"])}
        <p className="muted">{t("coachSees.more")}</p>
      </section>
      <section className="stack may">
        <h2>{t("coachDoes.title")}</h2>
        {list(["coachDoes.routines", "coachDoes.comments", "coachDoes.notes", "coachDoes.proposals", "coachDoes.assistant"])}
      </section>
    </>
  );
}

/** The coach's side: every time the page opens there is a new invitation, because the last one may be on its way to someone. */
export function InvitePage() {
  const t = useT();
  const locale = useLocale();
  const [made, setMade] = useState<Code | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [accepted, setAccepted] = useState<Around["athletes"][number] | null>(null);
  const before = useRef<Around | null>(null);
  const asked = useRef(false);
  const start = useCallback(async () => {
    setAccepted(null);
    setMade(null);
    setError(null);
    try {
      const { token } = getState();
      before.current = (await request<Around>(token, "GET", "/api/v1/me/groups")).body;
      setMade((await request<Code>(token, "POST", INVITATIONS)).body);
    } catch (e) {
      setError(why(e));
    }
  }, []);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void start();
  }, [start]);
  const code = made?.code;
  const waiting = code !== undefined && accepted === null;
  useEffect(() => {
    if (!waiting) return;
    const look = async () => {
      if (document.visibilityState !== "visible") return;
      const now = await request<Around>(getState().token, "GET", "/api/v1/me/groups").catch(() => null);
      const who = now && before.current && justAccepted(before.current, now.body);
      if (!who) return;
      setAround(now.body);
      setAccepted(who);
    };
    const id = setInterval(() => void look(), 5000);
    return () => clearInterval(id);
  }, [waiting, code]);

  if (accepted) {
    const { id, name } = accepted;
    return (
      <Page title={t("invite.title")} back="/people" narrow>
        <section className="panel" role="status">
          <b>{t("invite.accepted", { name })}</b>
          <p>{t("invite.acceptedHelp")}</p>
          <button className="primary" onClick={() => void openOther({ id, name, level: "coach", invited: true }).catch(() => setError("setup.failed"))}>
            {t("invite.openRoutines", { name })}
          </button>
        </section>
        {error && <p className="error" role="alert">{t(error)}</p>}
        <p className="muted">{t("invite.notThem")}</p>
        <button className="big" onClick={() => void start()}>
          {t("invite.another")}
        </button>
      </Page>
    );
  }
  const cancel = async () => {
    if (!(await ask({ text: t("invite.cancelConfirm"), action: t("invite.cancel"), danger: true }))) return;
    try {
      await request(getState().token, "DELETE", `${INVITATIONS}/${code}`);
      goBack("/people");
    } catch (e) {
      setError(why(e));
    }
  };
  const link = code ? coachAddress(location.origin, code) : null;
  return (
    <Page title={t("invite.title")} back="/people" narrow>
      <p>{t("invite.help")}</p>
      {error && <p className="error" role="alert">{t(error)}</p>}
      {error && !made && <button onClick={() => void start()}>{t("setup.retry")}</button>}
      {made && link && (
        <>
          <section className="pairing">
            <QrCode text={link} label={t("invite.qr")} />
            <p className="muted">{t("invite.type")}</p>
            <p className="code">{made.code}</p>
          </section>
          {onlyHere(location.hostname) && <p className="error">{t("devices.onlyHere")}</p>}
          <LinkButton primary link={link} label="invite.link" text={t("invite.linkText")} help="invite.linkHelp" />
          <p className="muted">{t("invite.lasts", { day: wholeDay(made.expires_at, locale), server: location.host })}</p>
          <button className="big danger" onClick={() => void cancel()}>
            {t("invite.cancel")}
          </button>
        </>
      )}
    </Page>
  );
}

/** The other side: who invites and what they will see, then yes or no. Without an invitation in the address, it is typed here. */
export function TakeInvite(props: { data?: string }) {
  const t = useT();
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<{ code: string; name: string } | null>(null);
  const [elsewhere, setElsewhere] = useState<string | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const { around } = useAround();
  const read = useCallback(async ({ code, server }: Invitation) => {
    setBusy(true);
    setError(null);
    try {
      const { coach } = (await request<{ coach: { id: string; name: string } }>(getState().token, "POST", "/api/v1/coach-invitations", { code })).body;
      setFound({ code, name: coach.name });
    } catch (e) {
      // One server may have two addresses, so another address alone says nothing.
      const failure = e instanceof ApiFailure ? e.code : "";
      if (server && (failure === "needs_server" || (failure === "wrong_code" && server !== location.origin))) setElsewhere(new URL(server).host);
      else setError(why(e));
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    if (props.data) void read(invitationOf(props.data));
  }, [props.data, read]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void read(invitationOf(typed));
  };
  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      setAround((await request<Around>(getState().token, "POST", "/api/v1/coach-invitations/accept", { code: found!.code })).body);
      navigate("/people", { replace: true });
    } catch (e) {
      setError(why(e));
      setBusy(false);
    }
  };
  if (elsewhere) {
    const local = getState().me === null || !location.host;
    return (
      <Page title={t("invite.elsewhere")} back={local ? "/" : "/people"} narrow>
        <p>{local ? t("invite.elsewhereLocal", { server: elsewhere }) : t("invite.elsewhereHelp", { server: elsewhere, mine: location.host })}</p>
        <p>{t("invite.elsewhereAsk")}</p>
      </Page>
    );
  }
  if (found) {
    const { name } = found;
    const already = around?.coaches.filter((c) => c.accepted && c.name !== name).map((c) => c.name) ?? [];
    return (
      <Page title={t("invite.asks", { name })} back="/people" narrow>
        <p>{t("invite.read")}</p>
        <CoachMay />
        {already.length > 0 && <p>{t("invite.already", { names: already.join(", ") })}</p>}
        <p>{t("invite.stop", { name })}</p>
        {error && <p className="error" role="alert">{t(error)}</p>}
        <button className="primary big" disabled={busy} onClick={() => void accept()}>
          {t("invite.accept", { name })}
        </button>
        <button className="big" disabled={busy} onClick={() => navigate("/people", { replace: true })}>
          {t("invite.refuse")}
        </button>
      </Page>
    );
  }
  return (
    <Page title={t("invite.have")} back="/people" narrow>
      {(!props.data || error) && (
        <form className="stack" onSubmit={submit}>
          <p>{t("invite.typeHere")}</p>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={t("invite.codeOrLink")} placeholder={t("invite.codeOrLink")} autoCapitalize="none" autoComplete="off" spellCheck={false} />
          <button className="primary big" disabled={busy || typed.trim() === ""}>
            {t("gym.read")}
          </button>
        </form>
      )}
      {error && <p className="error" role="alert">{t(error)}</p>}
    </Page>
  );
}

/** One's own coach: what they see, and the way to end it. */
export function MyCoach(props: { id: string }) {
  const t = useT();
  const locale = useLocale();
  const { around } = useAround();
  const [error, setError] = useState<MessageKey | null>(null);
  useEffect(() => void readAround(), []);
  const coach = around?.coaches.find((c) => c.id === props.id && c.accepted);
  useEffect(() => {
    if (around && !coach) navigate("/people", { replace: true });
  }, [around, coach]);
  if (!coach) return null;
  const { id, name } = coach;
  const stop = async () => {
    if (!(await ask({ text: t("coachOf.stopConfirm", { name }), action: t("coachOf.stop", { name }), danger: true }))) return;
    setError(null);
    try {
      const { body } = await request<Around>(getState().token, "PUT", `/api/v1/me/coaches/${id}`, { accepted: false });
      // The coach of a group is asked about again: not at once, by who has just said no.
      answerLater(id);
      setAround(body);
    } catch (e) {
      setError(why(e));
    }
  };
  return (
    <Page title={name} back="/people" narrow>
      <p>{coach.accepted_at ? t("coachOf.since", { day: wholeDay(coach.accepted_at, locale, true) }) : t("groups.coachIs", { name })}</p>
      <CoachMay />
      <p>{t("coachOf.stopHelp", { name })}</p>
      {error && <p className="error" role="alert">{t(error)}</p>}
      <button className="big danger" onClick={() => void stop()}>
        {t("coachOf.stop", { name })}
      </button>
    </Page>
  );
}

/** The link opened where nobody is signed in: often the browser of a phone that has the app. */
export function InviteForOthers(props: { data: string; onHere: () => void }) {
  const t = useT();
  const { code } = invitationOf(props.data);
  const platform = platformOf(navigator.userAgent, navigator.maxTouchPoints);
  const phone = platform !== "other" && !host();
  return (
    <main className="setup">
      <h1>{t("app.name")}</h1>
      <h2>{t("invite.invited")}</h2>
      <p>{t(phone ? "invite.invitedApp" : "invite.invitedHelp")}</p>
      {phone && (
        <>
          <button className="primary big" onClick={() => location.assign(coachLink(platform, location.origin, code))}>
            {t("open.app")}
          </button>
          {code && (
            <>
              <p className="muted">{t("invite.byHand")}</p>
              <p className="code">{code}</p>
            </>
          )}
        </>
      )}
      <button className={phone ? "big" : "primary big"} onClick={props.onHere}>
        {t("invite.here")}
      </button>
      <p className="muted">{t("invite.profile", { server: location.host })}</p>
    </main>
  );
}
