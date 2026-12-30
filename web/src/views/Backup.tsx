// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef, useState } from "react";
import { type Backup, makeBackup, parseBackup } from "../lib/backup";
import { dayKey } from "../lib/calendar";
import { type SaveResult, saveWithHost } from "../lib/host";
import { nowIso } from "../lib/ids";
import { LOCAL_BUILD } from "../lib/local";
import type { MessageKey } from "../lib/messages";
import { ask } from "../lib/question";
import { at } from "../lib/settings";
import { backupMade, getState, restoreBackup, signOut, sync } from "../lib/store";
import { Lines, useStore, useT } from "../ui";
import { share } from "./MyData";

/** Chooses a backup file and hands over what is in it. */
export function BackupPicker(props: { onChosen: (backup: Backup) => Promise<void> }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const read = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const backup = parseBackup(await file.text());
      if (backup) await props.onChosen(backup);
      else setError("backup.wrong");
    } catch {
      setError("setup.failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" disabled={busy} onClick={() => input.current?.click()}>
        {t(busy ? "backup.loading" : "backup.load")}
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void read(file);
        }}
      />
      {error && <p className="error" role="alert">{t(error)}</p>}
    </>
  );
}

/** Saving everything to a file, and loading it back: how the data move between a device and a server, both ways. */
export function BackupCard() {
  const state = useStore();
  const t = useT();
  const [file, setFile] = useState<{ url: string; data: Blob; at: number } | null>(null);
  const [result, setResult] = useState<SaveResult | null>(null);
  const [taken, setTaken] = useState<number | null>(null);
  useEffect(() => () => void (file && URL.revokeObjectURL(file.url)), [file]);
  const { workouts, routines, gyms, exercises, measurements, profile, reopened } = state;
  // Any change makes the file prepared before an old one.
  useEffect(() => setFile(null), [workouts, routines, gyms, exercises, measurements, profile, reopened]);
  const [preparing, setPreparing] = useState(false);
  const [behind, setBehind] = useState(false);
  const name = `lifttracker-${dayKey(new Date())}.json`;
  const prepare = async () => {
    // The file holds what is on this device: with a server, first take what is only there.
    if (!LOCAL_BUILD) {
      setPreparing(true);
      await sync();
      setPreparing(false);
      setBehind(getState().sync.status !== "idle");
    }
    const s = getState();
    const at = Date.now();
    const json = JSON.stringify(makeBackup(s, s.me?.name ?? "", nowIso()));
    const byApp = saveWithHost(name, json);
    if (byApp) {
      setResult(null);
      return void byApp.then((r) => {
        if (r === "saved") backupMade(at);
        setResult(r);
      });
    }
    const data = new Blob([json], { type: "application/json" });
    setFile({ url: URL.createObjectURL(data), data, at });
  };
  return (
    <>
      <h2 {...at("backup")}>{t("backup.title")}</h2>
      <Lines text={t(LOCAL_BUILD ? "backup.help" : "backup.helpServer")} muted />
      <div className="stack">
        {file ? (
            <a
              className="button primary"
              href={file.url}
              download={name}
              onClick={(e) => {
                void share(e, file.data, name).then((saved) => saved && backupMade(file.at));
              }}
            >
              {t("data.save", { mb: Math.max(0.1, file.data.size / 1e6).toFixed(1) })}
            </a>
          ) : (
            <button disabled={preparing} onClick={() => void prepare()}>{t(preparing ? "sync.syncing" : "backup.make")}</button>
          )}
        <BackupPicker onChosen={async (backup) => setTaken(await restoreBackup(backup))} />
      </div>
      {behind && <p className="error" role="alert">{t("backup.behind")}</p>}
      {result === "saved" && <p role="status">{t("backup.saved")}</p>}
      {result === "failed" && <p className="error" role="alert">{t("backup.failed")}</p>}
      {taken !== null && <p role="status">{t(taken === 0 ? "backup.nothingNew" : taken === 1 ? "backup.takenOne" : "backup.taken", { n: taken })}</p>}
      {LOCAL_BUILD && (
        <button
          {...at("erase")}
          tabIndex={0}
          className="link danger"
          onClick={async () => {
            if (await ask({ text: t("backup.eraseConfirm"), action: t("backup.erase"), danger: true })) void signOut();
          }}
        >
          {t("backup.erase")}
        </button>
      )}
    </>
  );
}
