// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { connectCommand } from "../lib/assistant";
import type { MessageKey } from "../lib/messages";
import { at } from "../lib/settings";
import { getState } from "../lib/store";
import { Icon, navigate, Page, useStore, useT } from "../ui";
import { ChatSettings } from "./Chat";
import { type Allowed, Permissions } from "./Connect";
import { useAround } from "../lib/around";
import { useProfile } from "./More";
import { useStats } from "./Progress";

const DEMO = import.meta.env.MODE === "demo";

/** Everything about the AI assistant: what it remembers, what it may change, and how to connect it (docs/mcp.md). */
export function Assistant() {
  const t = useT();
  return (
    <Page title={t("assistant.title")} back="/more" narrow>
      <ChatSettings />
      <div {...at("notes")} className="rows">
        <button className="row" onClick={() => navigate("/more/coach")}>
          <span className="grow">
            <b>{t("coach.notes")}</b>
            <small>{t("coach.notesHelp")}</small>
          </span>
          <Icon name="next" size={20} />
        </button>
      </div>
      {DEMO ? <WithoutAsking /> : <Ways />}
    </Page>
  );
}

/** Only for a connected assistant: what the chat of the app proposes always waits (docs/assistant.md). */
function WithoutAsking() {
  const t = useT();
  const [profile, setProfile] = useProfile();
  return (
    <label className="check">
      <input type="checkbox" checked={profile.ai_can_apply ?? false} onChange={(e) => setProfile({ ai_can_apply: e.target.checked })} />
      {t("more.aiApply")}
    </label>
  );
}

/** With a sign-in where the internet reaches the server, and with a key everywhere. */
function Ways() {
  const t = useT();
  const { data, failed } = useStats<{ url: string | null }>("/api/v1/connections");
  if (!data && !failed) return null;
  const url = data?.url;
  return (
    <>
      <h2 {...at("connectAi")}>{t("assistant.connect")}</h2>
      <p>{t("assistant.help")}</p>
      <WithoutAsking />
      {url ? (
        <>
          <section className="panel">
            <b>{t("assistant.chat")}</b>
            <p>{t("assistant.chatHelp")}</p>
            <Copyable label={t("assistant.address")} copy="assistant.copyAddress" text={url} />
            <details>
              <summary>Claude</summary>
              <p>{t("assistant.claude")}</p>
            </details>
            <details>
              <summary>ChatGPT</summary>
              <p>{t("assistant.chatgpt")}</p>
            </details>
            <details>
              <summary>{t("assistant.others")}</summary>
              <p>{t("assistant.othersHelp")}</p>
            </details>
          </section>
          <details>
            <summary>{t("assistant.byKey")}</summary>
            <Key />
          </details>
        </>
      ) : (
        <>
          <p className="muted">{t("assistant.home")}</p>
          <Key />
        </>
      )}
    </>
  );
}

export function Copyable(props: { label: string; copy: MessageKey; text: string; rows?: number; primary?: boolean }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const field = { readOnly: true, className: "command", "aria-label": props.label, value: props.text };
  return (
    <>
      {props.rows ? <textarea {...field} rows={props.rows} onFocus={(e) => e.target.select()} /> : <input {...field} onFocus={(e) => e.target.select()} />}
      {/* Browsers give the clipboard only to pages with HTTPS; the text can be selected by hand. */}
      {navigator.clipboard && <button className={props.primary ? "primary big" : undefined} onClick={() => void navigator.clipboard.writeText(props.text).then(() => setCopied(true))}>{t(copied ? "assistant.copied" : props.copy)}</button>}
      <span className="sr-only" role="status">{copied && t("assistant.copied")}</span>
    </>
  );
}

/** A key for a program: for this person's data, or for someone they coach (docs/mcp.md, "For a coach"). */
function Key() {
  const t = useT();
  const me = useStore().me;
  const people = (useAround().around?.athletes ?? []).filter((a) => a.accepted);
  const [chosen, setChosen] = useState("");
  const [allowed, setAllowed] = useState<Allowed>({ write: true, health: false });
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const person = people.find((p) => p.id === chosen);

  const connect = async () => {
    setError(null);
    try {
      const label = person ? t("assistant.labelFor", { name: person.name }) : t("assistant.label");
      setToken((await request<{ token: string }>(getState().token, "POST", "/api/v1/assistants", { label: label.slice(0, 60), ...allowed })).body.token);
    } catch (e) {
      setError(e instanceof ApiFailure && e.status === null ? "setup.offline" : "setup.failed");
    }
  };
  if (token !== null) {
    return (
      <section className="panel">
        <p>{t("assistant.secret")}</p>
        <p>{t("assistant.run")}</p>
        <Copyable label={t("assistant.command")} copy="assistant.copyCommand" text={connectCommand(location.origin, token, person)} rows={7} />
        <p>{t("assistant.limits", { address: `${location.origin}/mcp` })}</p>
        <Copyable label={t("assistant.key")} copy="assistant.copyKey" text={token} />
        {person && <p className="muted">{t("assistant.person", { header: `X-Person: ${person.id}` })}</p>}
      </section>
    );
  }
  return (
    <div className="stack">
      {people.length > 0 && (
        <label className="field">
          {t("assistant.for")}
          <select value={chosen} onChange={(e) => setChosen(e.target.value)}>
            <option value="">{me?.name}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <Permissions value={allowed} onChange={setAllowed} forOther={person !== undefined} />
      {error && <p className="error" role="alert">{t(error)}</p>}
      <button className="primary big" onClick={() => void connect()}>
        {t("assistant.create")}
      </button>
    </div>
  );
}
