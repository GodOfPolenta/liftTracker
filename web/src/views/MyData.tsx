// SPDX-License-Identifier: AGPL-3.0-or-later
import { type FormEvent, type MouseEvent, useEffect, useState } from "react";
import { ApiFailure, exportData, request } from "../lib/api";
import { host } from "../lib/host";
import type { MessageKey } from "../lib/messages";
import { platformOf } from "../lib/pairing";
import { at } from "../lib/settings";
import { signOut } from "../lib/store";
import { useStore, useT } from "../ui";

/** On an iPhone the app on the Home Screen cannot download: the share sheet has "Save to Files". False when it was closed without choosing. */
export async function share(e: MouseEvent, data: Blob, name: string): Promise<boolean> {
  const files = [new File([data], name, { type: data.type || "application/zip" })];
  if (platformOf(navigator.userAgent, navigator.maxTouchPoints) !== "ios" || !navigator.canShare?.({ files })) return true;
  e.preventDefault();
  return navigator.share({ files }).then(
    () => true,
    () => false,
  );
}

const failure = (e: unknown): MessageKey => (e instanceof ApiFailure && e.status === null ? "setup.offline" : "setup.failed");

/** There is no way back from it: the button works only once the name has been written. */
export function DeletePerson(props: { name: string; help: string; action: string; onDelete: () => Promise<void> }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (typed.trim() !== props.name || busy) return;
    setBusy(true);
    void props.onDelete().finally(() => setBusy(false));
  };
  if (!open) {
    return (
      <button className="link danger" onClick={() => setOpen(true)}>
        {props.action}
      </button>
    );
  }
  return (
    <form className="panel" onSubmit={submit}>
      <p>{props.help}</p>
      <label className="field">
        {t("leave.type", { name: props.name })}
        <input autoFocus autoComplete="off" autoCapitalize="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
      </label>
      <div className="actions">
        <button type="button" onClick={() => setOpen(false)}>
          {t("common.back")}
        </button>
        <button className="danger" disabled={typed.trim() !== props.name || busy}>
          {t("coach.delete")}
        </button>
      </div>
    </form>
  );
}

/** Taking one's data away, and leaving. */
export function MyData(props: { role?: string }) {
  const { token, me } = useStore();
  const t = useT();
  const [file, setFile] = useState<{ name: string; url: string; data: Blob } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  useEffect(() => () => void (file && URL.revokeObjectURL(file.url)), [file]);

  const prepare = async () => {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const data = await exportData(token);
      setFile({ name: `lifttracker-${new Date().toISOString().slice(0, 10)}.zip`, url: URL.createObjectURL(data), data });
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  };
  const leave = async () => {
    setError(null);
    try {
      await request(token, "DELETE", "/api/v1/me", { name: me?.name });
      await signOut();
    } catch (e) {
      setError(failure(e));
    }
  };

  return (
    <>
      <h2 {...at("download")}>{t("data.title")}</h2>
      <p className="muted">{t("data.help")}</p>
      {host() ? (
        // The page inside the app cannot save files.
        <p className="muted">{t("data.browser")}</p>
      ) : file ? (
        <a className="button" href={file.url} download={file.name} onClick={(e) => void share(e, file.data, file.name)}>
          {t("data.save", { mb: Math.max(0.1, file.data.size / 1e6).toFixed(1) })}
        </a>
      ) : (
        <button disabled={busy} onClick={() => void prepare()}>
          {t(busy ? "data.preparing" : "data.prepare")}
        </button>
      )}
      {error && <p className="error" role="alert">{t(error)}</p>}
      {me && props.role === "member" && (
        <div {...at("leave")}>
          <DeletePerson name={me.name} help={t("leave.help")} action={t("leave.action")} onDelete={leave} />
        </div>
      )}
    </>
  );
}
