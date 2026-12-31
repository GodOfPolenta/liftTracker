// SPDX-License-Identifier: AGPL-3.0-or-later
// A copy of a gym, or the gym itself, given with a QR code (docs/api.md, "Gyms").
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { type GymContents, isMine, saveCopy } from "../lib/gyms";
import type { MessageKey } from "../lib/messages";
import { gymAddress, onlyHere } from "../lib/pairing";
import { ask } from "../lib/question";
import { getState, sync } from "../lib/store";
import { navigate, Page, useNow, useT } from "../ui";
import { type Code, QrCode } from "./Devices";
import { Contents } from "./GymEdit";

function why(e: unknown): MessageKey {
  if (!(e instanceof ApiFailure)) return "setup.failed";
  if (e.code === "wrong_code") return "gym.wrongCode";
  if (e.code === "too_many_attempts") return "setup.tooMany";
  if (e.code === "not_shared") return "gym.ownerGroup";
  if (e.code === "already_owner") return "gym.ownerAlready";
  return e.status === null ? "setup.offline" : "setup.failed";
}

/** The owner's side: makes the code and shows it. `before` sends what was changed and not saved yet.
 *  With `owner` the code passes the gym itself, once. */
export function ShareCode(props: { id: string; before: () => void; owner?: boolean }) {
  const t = useT();
  const now = useNow();
  const [made, setMade] = useState<Code | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  // The gym has passed when it comes back with another owner: then this page has nothing left to change.
  const waiting = props.owner === true && made !== null;
  const done = t("gym.ownerDone");
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => {
      void sync().then(() => {
        const { gyms, me } = getState();
        const gym = gyms.get(props.id);
        if (!gym || isMine(gym, me?.id)) return;
        clearInterval(id);
        navigate("/more/training", { replace: true });
        void ask({ text: done });
      });
    }, 5000);
    return () => clearInterval(id);
  }, [waiting, props.id, done]);
  const call = async (method: "POST" | "DELETE") => {
    if (props.owner && method === "POST" && !(await ask({ text: t("gym.ownerAsk"), action: t("gym.ownerMake"), danger: true }))) return;
    setError(null);
    try {
      props.before();
      await sync();
      const { body } = await request<Code>(getState().token, method, `/api/v1/gyms/${props.id}/${props.owner && method === "POST" ? "owner-code" : "code"}`);
      setMade(method === "POST" ? body : null);
    } catch (e) {
      setError(why(e));
    }
  };
  const left = made ? Math.ceil((Date.parse(made.expires_at) - now) / 3_600_000) : 0;
  return (
    <>
      {made && left > 0 ? (
        <section className="pairing">
          <p>{t(props.owner ? "gym.ownerHelp" : "gym.codeHelp")}</p>
          <QrCode text={gymAddress(location.origin, made.code)} label={t("gym.codeQr")} />
          <p className="muted">{t("gym.codeType")}</p>
          <p className="code">{made.code}</p>
          <p className="muted">{t(props.owner ? "gym.ownerLasts" : "gym.codeLasts", { n: left })}</p>
          {onlyHere(location.hostname) && <p className="error">{t("devices.onlyHere")}</p>}
          <button
            className="big danger"
            onClick={async () => {
              if (await ask({ text: t("gym.codeStopConfirm"), action: t("gym.codeStop"), danger: true })) void call("DELETE");
            }}
          >
            {t("gym.codeStop")}
          </button>
        </section>
      ) : (
        <button className={props.owner ? "link" : undefined} onClick={() => void call("POST")}>{t(props.owner ? "gym.owner" : "gym.code")}</button>
      )}
      {error && <p className="error" role="alert">{t(error)}</p>}
    </>
  );
}

/** The other side: what is in the gym, before taking a copy. Without a code from the address, it is typed here. */
export function TakeGym(props: { code?: string }) {
  const t = useT();
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<{ gym: GymContents; owner: boolean; code: string } | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const read = useCallback(async (code: string) => {
    setBusy(true);
    setError(null);
    try {
      setFound({ ...(await request<{ gym: GymContents; owner: boolean }>(getState().token, "POST", "/api/v1/gym-codes", { code })).body, code });
    } catch (e) {
      setError(why(e));
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    if (props.code) void read(props.code);
  }, [props.code, read]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void read(typed);
  };
  if (found) {
    const { gym, owner, code } = found;
    const take = async () => {
      if (owner) {
        setBusy(true);
        setError(null);
        try {
          const { id } = (await request<{ id: string }>(getState().token, "POST", "/api/v1/gym-codes/owner", { code })).body;
          await sync();
          navigate(`/more/gym/${id}`, { replace: true });
        } catch (e) {
          setError(why(e));
          setBusy(false);
        }
        return;
      }
      saveCopy(gym, gym.name);
      navigate("/more/training", { replace: true });
    };
    return (
      <Page narrow title={gym.name} back="/more/training">
        <p className="muted">{t(owner ? "gym.ownerTakeHelp" : "gym.takeHelp")}</p>
        <button className="primary big" disabled={busy} onClick={() => void take()}>{t(owner ? "gym.ownerTake" : "gym.take")}</button>
        {error && <p className="error" role="alert">{t(error)}</p>}
        <Contents gym={gym} />
      </Page>
    );
  }
  return (
    <Page narrow title={t("gym.have")} back="/more/training">
      {(!props.code || error) && (
        <form className="stack" onSubmit={submit}>
          <input className="code" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={t("setup.code")} placeholder="ABCD-EFGH" autoCapitalize="characters" autoComplete="off" spellCheck={false} />
          <button className="primary big" disabled={busy || typed.trim() === ""}>{t("gym.read")}</button>
        </form>
      )}
      {error && <p className="error" role="alert">{t(error)}</p>}
    </Page>
  );
}

/** Scanned where nobody is signed in: often the browser of a phone that has the app. */
export function GymForOthers(props: { code: string }) {
  const t = useT();
  return (
    <main className="setup">
      <h1>{t("app.name")}</h1>
      <h2>{t("gym.shareTitle")}</h2>
      <p>{t("gym.shareHelp")}</p>
      <p className="code">{props.code}</p>
      <p className="muted">{t("gym.shareNew")}</p>
      <button className="big" onClick={() => navigate("/", { replace: true })}>{t("gym.shareConnect")}</button>
    </main>
  );
}
