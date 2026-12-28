// SPDX-License-Identifier: AGPL-3.0-or-later
// A copy of a gym given with a QR code (docs/api.md, "Gyms").
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { type GymContents, saveCopy } from "../lib/gyms";
import type { MessageKey } from "../lib/messages";
import { gymAddress, onlyHere } from "../lib/pairing";
import { getState, sync } from "../lib/store";
import { navigate, Page, useNow, useT } from "../ui";
import { type Code, QrCode } from "./Devices";
import { Contents } from "./GymEdit";

function why(e: unknown): MessageKey {
  if (!(e instanceof ApiFailure)) return "setup.failed";
  if (e.code === "wrong_code") return "gym.wrongCode";
  if (e.code === "too_many_attempts") return "setup.tooMany";
  return e.status === null ? "setup.offline" : "setup.failed";
}

/** The owner's side: makes the code and shows it. `before` sends what was changed and not saved yet. */
export function ShareCode(props: { id: string; before: () => void }) {
  const t = useT();
  const now = useNow();
  const [made, setMade] = useState<Code | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const call = async (method: "POST" | "DELETE") => {
    setError(null);
    try {
      props.before();
      await sync();
      const { body } = await request<Code>(getState().token, method, `/api/v1/gyms/${props.id}/code`);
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
          <p>{t("gym.codeHelp")}</p>
          <QrCode text={gymAddress(location.origin, made.code)} label={t("gym.codeQr")} />
          <p className="muted">{t("gym.codeType")}</p>
          <p className="code">{made.code}</p>
          <p className="muted">{t("gym.codeLasts", { n: left })}</p>
          {onlyHere(location.hostname) && <p className="error">{t("devices.onlyHere")}</p>}
          <button onClick={() => void call("DELETE")}>{t("gym.codeStop")}</button>
        </section>
      ) : (
        <button onClick={() => void call("POST")}>{t("gym.code")}</button>
      )}
      {error && <p className="error" role="alert">{t(error)}</p>}
    </>
  );
}

/** The other side: what is in the gym, before taking a copy. Without a code from the address, it is typed here. */
export function TakeGym(props: { code?: string }) {
  const t = useT();
  const [typed, setTyped] = useState("");
  const [gym, setGym] = useState<GymContents | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const read = useCallback(async (code: string) => {
    setBusy(true);
    setError(null);
    try {
      setGym((await request<{ gym: GymContents }>(getState().token, "POST", "/api/v1/gym-codes", { code })).body.gym);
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
  if (gym) {
    const take = () => {
      saveCopy(gym, gym.name);
      navigate("/more/training", { replace: true });
    };
    return (
      <Page narrow title={gym.name} back="/more/training">
        <p className="muted">{t("gym.takeHelp")}</p>
        <button className="primary big" onClick={take}>{t("gym.take")}</button>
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
