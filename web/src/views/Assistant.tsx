// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { connectCommand } from "../lib/assistant";
import type { MessageKey } from "../lib/messages";
import { getState } from "../lib/store";
import { Page, useStore, useT } from "../ui";
import { useAround } from "./Groups";

/** Connects an assistant to this person's data, or to someone they coach (docs/mcp.md, "For a coach"). */
export function Assistant() {
  const t = useT();
  const me = useStore().me;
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
    <Page title={t("assistant.title")} back="/more/groups" narrow>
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
    </Page>
  );
}
