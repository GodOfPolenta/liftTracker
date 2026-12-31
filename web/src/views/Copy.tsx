// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { dates } from "../lib/format";
import type { MessageKey } from "../lib/messages";
import { ask } from "../lib/question";
import { getState } from "../lib/store";
import { Page, useLocale, useT } from "../ui";
import { useStats } from "./Progress";

export interface CopyState {
  server: string | null;
  connected: { name: string; copied_at: string | null; problem: "unreachable" | "disconnected" | "sends_copies" | null } | null;
}

/** The address as people say it. */
export const hostOf = (server: string) => server.replace(/^https?:\/\//, "");

const ERRORS: Record<string, MessageKey> = {
  wrong_code: "setup.wrongCode",
  too_many_attempts: "setup.tooMany",
  unreachable: "copy.unreachable",
};
const PROBLEMS = { unreachable: "copy.retrying", disconnected: "copy.disconnected", sends_copies: "copy.loop" } as const;

/** Copies of this person's workouts and routines on another server (docs/api.md, "Copy to another server"). */
export function Copy() {
  const t = useT();
  const locale = useLocale();
  const first = useStats<CopyState>("/api/v1/me/copy").data;
  const [changed, setChanged] = useState<CopyState | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const state = changed ?? first;

  const call = async (method: "PUT" | "DELETE", body?: unknown) => {
    setError(null);
    setBusy(true);
    try {
      setChanged((await request<CopyState>(getState().token, method, "/api/v1/me/copy", body)).body);
      setCode("");
    } catch (e) {
      setError(e instanceof ApiFailure ? (e.status === null ? "setup.offline" : (ERRORS[e.code] ?? "setup.failed")) : "setup.failed");
    }
    setBusy(false);
  };
  const server = state?.server ? hostOf(state.server) : "";
  const on = state?.connected;
  const over = on?.problem === "disconnected" || on?.problem === "sends_copies";

  return (
    <Page title={t("copy.title")} back="/people" narrow>
      {state && !state.server && <p>{t("copy.none")}</p>}
      {state?.server && (
        <>
          <p>{t("copy.help", { server })}</p>
          <p className="muted">{t("copy.what")}</p>
          <p className="muted">{t("copy.see", { server })}</p>
          {error && <p className="error" role="alert">{t(error)}</p>}
          {on && (
            <section className="panel">
              <b>{t("copy.on", { name: on.name, server })}</b>
              {on.copied_at && <p className="muted">{t("copy.last", { when: new Date(on.copied_at).toLocaleString(dates(locale), { dateStyle: "medium", timeStyle: "short" }) })}</p>}
              {on.problem && <p className="error">{t(PROBLEMS[on.problem])}</p>}
              {!on.copied_at && !on.problem && <p className="muted">{t("copy.starting")}</p>}
              <button
                className="danger"
                disabled={busy}
                onClick={async () => {
                  if (await ask({ text: t("copy.stopConfirm", { server }), action: t("copy.stop"), danger: true })) await call("DELETE");
                }}
              >
                {t("copy.stop")}
              </button>
            </section>
          )}
          {(!on || over) && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                void call("PUT", { code, label: t("copy.label") });
              }}
            >
              <ol>
                <li>{t("copy.step1", { server })}</li>
                <li>{t("copy.step2")}</li>
                <li>{t("copy.step3")}</li>
              </ol>
              <input className="code" aria-label={t("copy.code")} placeholder="ABCD-EFGH" value={code} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(e) => setCode(e.target.value)} />
              <button className="primary big" disabled={busy || !code.trim()}>
                {t("copy.start")}
              </button>
            </form>
          )}
        </>
      )}
    </Page>
  );
}
