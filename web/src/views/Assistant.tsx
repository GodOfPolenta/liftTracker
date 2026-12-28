// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { connectCommand } from "../lib/assistant";
import type { MessageKey } from "../lib/messages";
import { getState } from "../lib/store";
import { Icon, navigate, Page, useStore, useT } from "../ui";
import { ChatSettings } from "./Chat";
import { useAround } from "./Groups";
import { useProfile } from "./More";

const DEMO = import.meta.env.MODE === "demo";

/** Everything about the AI assistant: what it remembers, what it may change, and how to connect it. It connects to this person's data, or to someone they coach (docs/mcp.md, "For a coach"). */
export function Assistant() {
  const t = useT();
  const me = useStore().me;
  const [profile, setProfile] = useProfile();
  const people = (useAround()?.athletes ?? []).filter((a) => a.accepted);
  const [chosen, setChosen] = useState("");
  const [command, setCommand] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const person = people.find((p) => p.id === chosen);

  const connect = async () => {
    setError(null);
    try {
      const label = person ? t("assistant.labelFor", { name: person.name }) : t("assistant.label");
      const { token } = (await request<{ token: string }>(getState().token, "POST", "/api/v1/assistants", { label: label.slice(0, 60) })).body;
      setCommand(connectCommand(location.origin, token, person));
      setCopied(false);
    } catch (e) {
      setError(e instanceof ApiFailure && e.status === null ? "setup.offline" : "setup.failed");
    }
  };
  return (
    <Page title={t("assistant.title")} back="/more" narrow>
      <ChatSettings />
      <div className="rows">
        <button className="row" onClick={() => navigate("/more/coach")}>
          <span className="grow">
            <b>{t("coach.notes")}</b>
            <small>{t("coach.notesHelp")}</small>
          </span>
          <Icon name="next" size={20} />
        </button>
      </div>
      <label className="check">
        <input type="checkbox" checked={profile.ai_can_apply ?? false} onChange={(e) => setProfile({ ai_can_apply: e.target.checked })} />
        {t("more.aiApply")}
      </label>
      {!DEMO && (
      <>
      <h2>{t("assistant.connect")}</h2>
      <p>{t("assistant.help")}</p>
      {people.length > 0 && (
        <label className="field">
          {t("assistant.for")}
          <select
            value={chosen}
            onChange={(e) => {
              setChosen(e.target.value);
              setCommand(null);
            }}
          >
            <option value="">{me?.name}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && <p className="error" role="alert">{t(error)}</p>}
      {command === null ? (
        <button className="primary big" onClick={() => void connect()}>
          {t("assistant.create")}
        </button>
      ) : (
        <section className="panel">
          <p>{t("assistant.run")}</p>
          <textarea readOnly rows={7} className="command" aria-label={t("assistant.command")} value={command} onFocus={(e) => e.target.select()} />
          {/* Browsers give the clipboard only to pages with HTTPS; the text can be selected by hand. */}
          {navigator.clipboard && <button onClick={() => void navigator.clipboard.writeText(command).then(() => setCopied(true))}>{t(copied ? "assistant.copied" : "assistant.copy")}</button>}
          <p className="muted">{t("assistant.secret")}</p>
        </section>
      )}
      <p className="muted">{t("assistant.limits")}</p>
      </>
      )}
    </Page>
  );
}
