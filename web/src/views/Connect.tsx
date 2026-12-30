// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { useAround } from "../lib/around";
import type { MessageKey } from "../lib/messages";
import { getState } from "../lib/store";
import { navigate, useStore, useT } from "../ui";

/** What an assistant may do besides reading the training (docs/mcp.md, "Health data"). */
export interface Allowed {
  write: boolean;
  health: boolean;
  /** One connection for everybody this person coaches (docs/mcp.md, "For a coach"). */
  coached: boolean;
}

export function Permissions(props: { value: Allowed; onChange: (value: Allowed) => void }) {
  const t = useT();
  const atOnce = useStore().profile.ai_can_apply ?? false;
  const coach = useAround().around?.athletes.some((a) => a.accepted) ?? false;
  const box = (name: keyof Allowed, label: MessageKey, help: MessageKey) => (
    <label className="check top">
      <input type="checkbox" checked={props.value[name]} onChange={(e) => props.onChange({ ...props.value, [name]: e.target.checked })} />
      <span>
        <b>{t(label)}</b>
        <small className="muted">{t(help)}</small>
      </span>
    </label>
  );
  return (
    <div>
      {box("write", "connect.write", atOnce ? "connect.writeAtOnce" : "connect.writeHelp")}
      {box("health", "connect.health", "connect.healthHelp")}
      {coach && box("coached", "connect.coached", "connect.coachedHelp")}
    </div>
  );
}

interface Asking {
  /** Null when the address is not one we know: then the address is all there is to trust. */
  name: string | null;
  host: string;
  on_this_computer: boolean;
  /** What it calls itself: anyone can write anything there. */
  says: string | null;
}

/** An assistant sent the person here to ask for access to their data (docs/mcp.md, "Connecting with a sign-in"). */
export function Connect(props: { id: string }) {
  const t = useT();
  const me = useStore().me;
  const [asking, setAsking] = useState<Asking | null>(null);
  const [allowed, setAllowed] = useState<Allowed>({ write: false, health: false, coached: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const path = `/api/v1/connections/requests/${props.id}`;
  const failed = (e: unknown) => setError(e instanceof ApiFailure && e.status === 404 ? "connect.over" : e instanceof ApiFailure && e.status === null ? "setup.offline" : "setup.failed");

  useEffect(() => {
    request<Asking>(getState().token, "GET", path).then(({ body }) => {
      setAsking(body);
      setAllowed({ write: body.name !== null || body.on_this_computer, health: false, coached: false });
    }, failed);
  }, [path]);

  const answer = async (allow: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const { redirect } = (await request<{ redirect: string }>(getState().token, "POST", path, { allow, ...allowed })).body;
      location.replace(redirect);
    } catch (e) {
      failed(e);
      setBusy(false);
    }
  };
  const unknown = asking !== null && asking.name === null && !asking.on_this_computer;
  const name = asking?.name ?? (asking?.on_this_computer ? t("connect.program") : asking?.host);
  return (
    <main className="setup">
      <h1>{t("app.name")}</h1>
      {asking && (
        <>
          <h2>{t("connect.title", { name: name ?? "" })}</h2>
          {asking.name ? (
            <p className="muted">{t("connect.from", { host: asking.host })}</p>
          ) : unknown ? (
            <div className="panel warning">
              <b className="danger">{t("connect.careful")}</b>
              <p>{t("connect.unknown", { host: asking.host })}</p>
            </div>
          ) : (
            <p className="panel">
              {t("connect.unknownHere")}
              {asking.says && ` ${t("connect.says", { name: asking.says })}`}
            </p>
          )}
          <p>{t("connect.reads", { person: me?.name ?? "" })}</p>
          <Permissions value={allowed} onChange={setAllowed} />
          <p className="muted">{t("connect.end")}</p>
          <button className={unknown ? "big" : "primary big"} disabled={busy} onClick={() => void answer(true)}>
            {t("connect.yes")}
          </button>
          <button className={unknown ? "primary big" : "big"} disabled={busy} onClick={() => void answer(false)}>
            {t("connect.no")}
          </button>
        </>
      )}
      {error && <p className="error" role="alert">{t(error)}</p>}
      {error && !asking && <button className="big" onClick={() => navigate("/", { replace: true })}>{t("connect.toApp")}</button>}
    </main>
  );
}
