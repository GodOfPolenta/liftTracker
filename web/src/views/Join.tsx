// SPDX-License-Identifier: AGPL-3.0-or-later
// Opening an invitation: what it gives, one yes for all of it, then the app (docs/api.md, "Invitations"; ADR 0044).
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { readAround } from "../lib/around";
import { chooseGym, type GymContents, gymInUse, isMine, saveCopy } from "../lib/gyms";
import { host } from "../lib/host";
import { nowIso } from "../lib/ids";
import { forget, isSecret, type Join, type Kept, keepNew, kept, markInstalling, type Offer, packJoin, unpackJoin } from "../lib/invitation";
import { LOCAL_BUILD } from "../lib/local";
import type { MessageKey } from "../lib/messages";
import { ANDROID_APP, appLink, joinLink, platformOf } from "../lib/pairing";
import { ask } from "../lib/question";
import { claimCode, getState, save, sync } from "../lib/store";
import { navigate, Page, useStore, useT } from "../ui";
import { Contents } from "./GymEdit";

const WHY: Record<string, MessageKey> = { too_many_today: "join.today", wrong_code: "setup.wrongCode", too_many_attempts: "setup.tooMany" };

function why(e: unknown): MessageKey {
  if (!(e instanceof ApiFailure)) return "setup.failed";
  return e.status === null ? "join.offline" : (WHY[e.code] ?? "setup.failed");
}

const isOver = (e: unknown) => e instanceof ApiFailure && e.code === "not_valid";
const post = <R,>(token: string | null, path: string, body: unknown): Promise<R> => request<R>(token, "POST", `/api/v1${path}`, body).then((r) => r.body);

function Frame(props: { title: string; error?: MessageKey | null; children?: ReactNode }) {
  const t = useT();
  return (
    <main className="setup read">
      <h1>{t("app.name")}</h1>
      <h2>{props.title}</h2>
      {props.children}
      {props.error && <p className="error" role="alert">{t(props.error)}</p>}
    </main>
  );
}

const platform = () => platformOf(navigator.userAgent, navigator.maxTouchPoints);

type Step = "reading" | "offer" | "elsewhere" | "phone" | "in" | "over" | Came;
/** A profile, and what connects its first device. */
interface Came {
  code: string;
  name: string;
  store: string | null;
}

/** For who has no profile on this device. */
export function JoinNew(props: { secret: string }) {
  const { secret } = props;
  const t = useT();
  const [step, setStep] = useState<Step>("reading");
  const [offer, setOffer] = useState<Offer | null>(null);
  const [name, setName] = useState("");
  const [group, setGroup] = useState(true);
  /** Has chosen a new profile here: the name is what is left to write. */
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);

  /** Asks for the profile, or for a new code when this page has already made it: then `again` is what to show if it is no longer there. */
  const enter = useCallback(
    async (who: Kept, group: boolean, again?: "offer" | "over") => {
      try {
        const { code, user, iphone_app } = await post<{ code: string; user: { name: string }; iphone_app: string | null }>(null, "/invitations/accept", { secret: who.secret, key: who.key, name: who.name, group, again: again !== undefined });
        setStep({ code, name: user.name, store: platform() === "ios" ? iphone_app : platform() === "android" ? ANDROID_APP : null });
      } catch (e) {
        if (e instanceof ApiFailure && e.code === "already_in") return setStep("in");
        // Refused for sure: nobody came in. Without an answer somebody may have.
        if (e instanceof ApiFailure && e.status !== null && e.status < 500) forget();
        if (isOver(e)) return setStep("over");
        if (e instanceof ApiFailure && e.code === "unknown_key" && again) return setStep(again);
        throw e;
      }
    },
    [],
  );
  const read = useCallback(async () => {
    setError(null);
    setStep("reading");
    const before = kept(secret);
    try {
      const found = await post<Offer>(null, "/invitations/read", { secret }).catch((e: unknown) => {
        // One for a single person is over as soon as it is used, but its page still goes on.
        if (isOver(e) && before) return null;
        throw e;
      });
      setOffer(found);
      if (before) await enter(before, false, found ? "offer" : "over");
      else setStep("offer");
    } catch (e) {
      if (isOver(e)) setStep("over");
      else setError(why(e));
    }
  }, [secret, enter]);
  useEffect(() => void read(), [read]);

  if (step === "reading") {
    return error ? (
      <Frame title={t("join.title")} error={error}>
        <button className="primary big" onClick={() => void read()}>{t("setup.retry")}</button>
      </Frame>
    ) : null;
  }
  const away = () => setStep("phone");
  if (step === "phone") return <Phone from={offer?.from ?? null} onBack={offer ? () => setStep("offer") : undefined} />;
  if (step === "over") {
    return (
      <Frame title={t("join.over")}>
        <p>{t("join.overHelp")}</p>
        <p>{t("join.overHave")}</p>
        <button className="big" onClick={away}>{t("join.phone")}</button>
      </Frame>
    );
  }
  const another = async () => {
    if (!(await ask({ text: t("join.notMeAsk"), action: t("join.goOn"), danger: true }))) return;
    forget();
    void read();
  };
  if (step === "in") {
    return (
      <Frame title={t("join.in")}>
        <p>{t("join.inHelp")}</p>
        <button className="big" onClick={away}>{t("join.phone")}</button>
        <button className="big" onClick={() => void another()}>{t("join.another")}</button>
      </Frame>
    );
  }
  if (typeof step === "object") return <Enter {...step} secret={secret} onAnother={() => void another()} />;
  if (!offer) return null;
  const from = offer.from ?? t("join.someone");
  if (step === "elsewhere") return <Elsewhere secret={secret} offer={offer} onBack={() => setStep("offer")} onMove={() => { setMoving(true); setStep("offer"); }} />;
  const accept = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await enter(keepNew(secret, name.trim()), group);
      scrollTo(0, 0);
    } catch (e) {
      setError(why(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title={t("join.from", { from })} error={error}>
      <p>{t("join.what")}</p>
      <form onSubmit={(e) => void accept(e)}>
        <section className="panel">
          <ul>
            <li>{t("join.profile")}</li>
            {offer.gym && <li>{t("join.gym", { gym: offer.gym })}</li>}
          </ul>
          {offer.group && <GroupTick group={offer.group} checked={group} onChange={setGroup} />}
        </section>
        <p>{t("join.where", { host: location.host })}</p>
        <label className="field">
          {t(offer.many ? "join.fullName" : "setup.name")}
          <input autoFocus={moving} autoComplete="name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="primary big" disabled={busy || name.trim() === ""}>{t("join.accept")}</button>
      </form>
      {!moving && <button className="big" onClick={() => setStep("elsewhere")}>{t("join.already")}</button>}
      <button className="big" onClick={away}>{t("join.phone")}</button>
    </Frame>
  );
}

function GroupTick(props: { group: NonNullable<Offer["group"]>; checked: boolean; onChange: (yes: boolean) => void }) {
  const t = useT();
  const { name, coach } = props.group;
  return (
    <label className="check top">
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      <span>
        {t("join.group", { name: name || t("groups.main") })}
        <small className="muted">{t("join.groupHelp")}{coach && ` ${t("join.groupCoach")}`}</small>
      </span>
    </label>
  );
}

/** Accepted: the app, or this browser. The code is an ordinary one, asked for again each time the page opens. */
function Enter(props: Came & { secret: string; onAnother: () => void }) {
  const t = useT();
  const { code, store } = props;
  // Someone with the same name was already here, or it is long: the first word is enough to greet.
  const name = props.name.split(" ")[0]!;
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [installing, setInstalling] = useState(() => kept(props.secret)?.installing === true);
  const installed = () => {
    markInstalling(props.secret);
    setInstalling(true);
  };
  const on = platform();
  const app = store !== null && !host();
  const here = async () => {
    setBusy(true);
    setError(null);
    try {
      await claimCode(code);
      navigate("/", { replace: true });
    } catch (e) {
      setError(why(e));
      setBusy(false);
    }
  };
  return (
    <Frame title={t(app ? "join.steps" : "join.done", { name })} error={error}>
      {app && (
        <>
          <section className="panel">
            <b>{t("join.install")}</b>
            <p>{t("join.installHelp")}</p>
            <a className={installing ? "button big" : "button big primary"} href={store} target="_blank" rel="noreferrer" onClick={installed}>{t("join.installApp")}</a>
          </section>
          <section className="panel">
            <b>{t("join.return")}</b>
            <p>{t("join.returnHelp")}</p>
            <button className={installing ? "primary big" : "big"} onClick={() => location.assign(appLink(on, location.origin, code))}>{t("join.openApp")}</button>
          </section>
        </>
      )}
      <button className={app ? "big" : "primary big"} disabled={busy} onClick={() => void here()}>{t(app ? "join.here" : "join.go")}</button>
      {app && (
        <section className="stack">
          <p className="muted">{t("join.byHand")}</p>
          <p className="address">{location.origin}</p>
          <p className="code">{code}</p>
        </section>
      )}
      {!app && on === "ios" && !host() && <p className="muted">{t("pair.iosHome", { code })}</p>}
      <button className="big" onClick={props.onAnother}>{t("join.notMe", { name })}</button>
    </Frame>
  );
}

/** Already uses the app with another server or with none: a copy of the gym there, or from now on here. */
function Elsewhere(props: { secret: string; offer: Offer; onBack: () => void; onMove: () => void }) {
  const t = useT();
  const { secret, offer } = props;
  const [data, setData] = useState<string | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const on = platform();
  const wanted = offer.gym !== null && on !== "other";
  useEffect(() => {
    // Made before the tap: a phone opens the app only right after it.
    if (wanted) {
      post<{ gym: GymContents }>(null, "/invitations/gym", { secret })
        .then(({ gym }) => packJoin({ secret, server: location.origin, gym }))
        .then(setData, (e: unknown) => setError(why(e)));
    }
  }, [wanted, secret]);
  return (
    <Frame title={t("join.elsewhere")} error={error}>
      {offer.gym && (
        <section className="panel">
          <b>{t("join.copy")}</b>
          <p>{t("join.copyHelp", { gym: offer.gym })}</p>
          {wanted ? (
            <button className="primary big" disabled={!data} onClick={() => location.assign(joinLink(on, data!))}>{t("join.copyOpen")}</button>
          ) : (
            <p>{t("join.copyPhone")}</p>
          )}
        </section>
      )}
      <section className="panel">
        <b>{t("join.move")}</b>
        <p>{t("join.moveHelp", { host: location.host })}</p>
        <p>{t("join.moveOld")}</p>
        <button className="big" onClick={props.onMove}>{t("join.moveGo")}</button>
      </section>
      <button className="big" onClick={props.onBack}>{t("join.back")}</button>
    </Frame>
  );
}

/** A profile there is, but not on this phone. It is never found by name: anybody could write it. */
function Phone(props: { from: string | null; onBack?: () => void }) {
  const t = useT();
  const [code, setCode] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // The page that already asks whether to connect the app or this browser.
    navigate(`/pair/${encodeURIComponent(code.trim())}`);
  };
  return (
    <Frame title={t("join.find")}>
      <p>{t("join.findHelp")}</p>
      <section className="panel">
        <b>{t("join.oldPhone")}</b>
        <p>{t("join.oldPhoneHelp")}</p>
      </section>
      <section className="panel">
        <b>{t("join.noPhone")}</b>
        <p>{props.from ? t("join.askFrom", { from: props.from }) : t("join.askSomeone")}</p>
      </section>
      <form onSubmit={submit}>
        <input className="code" value={code} onChange={(e) => setCode(e.target.value)} aria-label={t("setup.code")} placeholder="ABCD-EFGH" autoCapitalize="characters" autoComplete="off" spellCheck={false} />
        <button className="primary big" disabled={code.trim() === ""}>{t("join.next")}</button>
      </form>
      {props.onBack && <button className="big" onClick={props.onBack}>{t("join.back")}</button>}
    </Frame>
  );
}

/** Opened by who is signed in: with the address of the page, or with what that page gives the app. */
export function JoinSigned(props: { data: string }) {
  const { data } = props;
  const t = useT();
  const [join, setJoin] = useState<Join | "same" | null | undefined>(isSecret(data) ? "same" : undefined);
  useEffect(() => {
    if (!isSecret(data)) void unpackJoin(data).then((found) => setJoin(found));
  }, [data]);
  if (join === undefined) return null;
  if (join === null) return <Over text={t("join.broken")} />;
  if (join === "same") return LOCAL_BUILD ? <Over text={t("join.broken")} /> : <JoinHere secret={data} />;
  // The app is connected to the very server that invites: nothing to copy.
  if (join.server === location.origin) return <JoinHere secret={join.secret} />;
  return <TakeCopy gym={join.gym} />;
}

function Over(props: { text: string }) {
  const t = useT();
  return (
    <Page title={t("join.over")} back="/" narrow>
      <p>{props.text}</p>
      <button className="primary big" onClick={() => navigate("/", { replace: true })}>{t("pair.goOn")}</button>
    </Page>
  );
}

/** The gym comes as a copy: the workouts stay where they are. */
function TakeCopy(props: { gym: GymContents }) {
  const t = useT();
  const { gym } = props;
  const { gyms, me } = useStore();
  // Taken before: the same gym again would only be one more in the list.
  const mine = [...gyms.values()].find((g) => !g.deleted_at && isMine(g, me?.id) && g.name === gym.name);
  const take = () => {
    saveCopy(gym, gym.name);
    navigate("/more/training", { replace: true });
  };
  const update = () => {
    save("gym", { ...mine!, stations: gym.stations, equipment: gym.equipment, notes: gym.notes ?? null, updated_at: nowIso() });
    chooseGym(mine!.id);
    navigate("/more/training", { replace: true });
  };
  return (
    <Page title={gym.name} back="/" narrow>
      <p>{t(mine ? "join.copyAgain" : "join.copyHere")}</p>
      {mine && <button className="primary big" onClick={update}>{t("join.copyUpdate")}</button>}
      <button className={mine ? "big" : "primary big"} onClick={take}>{t(mine ? "join.copyNew" : "gym.take")}</button>
      <button className="big" onClick={() => navigate("/", { replace: true })}>{t("invite.refuse")}</button>
      <Contents gym={gym} />
    </Page>
  );
}

function JoinHere(props: { secret: string }) {
  const { secret } = props;
  const t = useT();
  const state = useStore();
  const [offer, setOffer] = useState<(Offer & { has_gym: boolean; has_group: boolean }) | null>(null);
  const [over, setOver] = useState(false);
  const [group, setGroup] = useState(true);
  const [use, setUse] = useState(true);
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const read = useCallback(async () => {
    setError(null);
    try {
      setOffer(await post(getState().token, "/me/invitations", { secret }));
    } catch (e) {
      if (isOver(e)) setOver(true);
      else setError(why(e));
    }
  }, [secret]);
  useEffect(() => void read(), [read]);
  if (over) return <Over text={t("join.overHere")} />;
  if (!offer) {
    return (
      <Page title={t("join.title")} back="/" narrow>
        {error && (
          <>
            <p className="error" role="alert">{t(error)}</p>
            <button className="primary big" onClick={() => void read()}>{t("setup.retry")}</button>
          </>
        )}
      </Page>
    );
  }
  const title = t("join.from", { from: offer.from ?? t("join.someone") });
  const newGym = offer.gym !== null && !offer.has_gym;
  const newGroup = offer.group !== null && !offer.has_group;
  const go = () => navigate("/", { replace: true });
  if (!newGym && !newGroup) {
    return (
      <Page title={title} back="/" narrow>
        <p>{t("join.nothing", { name: state.me?.name ?? "" })}</p>
        <button className="primary big" onClick={go}>{t("pair.goOn")}</button>
      </Page>
    );
  }
  const now = gymInUse(state);
  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      const { gym_id } = await post<{ gym_id: string | null }>(getState().token, "/me/invitations/accept", { secret, group: newGroup && group });
      await sync();
      if (newGym && gym_id && (use || !now)) chooseGym(gym_id);
      void readAround();
      navigate(newGym ? "/more/training" : "/people", { replace: true });
    } catch (e) {
      if (isOver(e)) setOver(true);
      else setError(why(e));
      setBusy(false);
    }
  };
  return (
    <Page title={title} back="/" narrow>
      <p>{t("join.have", { name: state.me?.name ?? "" })}</p>
      {newGym && <p>{t("join.addGym", { gym: offer.gym! })}</p>}
      {newGym && now && (
        <label className="check top">
          <input type="checkbox" checked={use} onChange={(e) => setUse(e.target.checked)} />
          <span>
            {t("join.use")}
            <small className="muted">{t("join.useHelp", { gym: now.name })}</small>
          </span>
        </label>
      )}
      {newGroup && <GroupTick group={offer.group!} checked={group} onChange={setGroup} />}
      {error && <p className="error" role="alert">{t(error)}</p>}
      <button className="primary big" disabled={busy || (!newGym && !group)} onClick={() => void accept()}>{t("join.accept")}</button>
      <button className="big" disabled={busy} onClick={go}>{t("invite.refuse")}</button>
    </Page>
  );
}
