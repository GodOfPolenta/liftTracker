// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRef, useState } from "react";
import { ApiFailure, type ImportReport, importHistory } from "../lib/api";
import { day } from "../lib/format";
import { at } from "../lib/settings";
import { sync } from "../lib/store";
import { setsText, useLocale, useStore, useT } from "../ui";

/** One-off import of a history exported by another app: preview first, then confirm. */
export function ImportHistory() {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  const run = async (chosen: File, dryRun: boolean) => {
    if (!state.token) return;
    setBusy(true);
    setMessage(null);
    try {
      const report = await importHistory(state.token, chosen, zone, dryRun);
      if (dryRun) {
        setPreview(report);
      } else {
        setPreview(null);
        setFile(null);
        setMessage({ text: report.new === 1 ? t("import.doneOne") : t("import.done", { n: report.new }), error: false });
        void sync();
      }
    } catch (e) {
      setPreview(null);
      const offline = e instanceof ApiFailure && e.status === null;
      setMessage({ text: t(offline ? "setup.offline" : "import.error"), error: true });
    } finally {
      setBusy(false);
    }
  };

  const unmatched = preview?.exercises.filter((e) => !e.matched) ?? [];
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <h2 id="import" {...at("import")}>{t("import.title")}</h2>
      <p className="muted">{t("import.help")}</p>
      <button disabled={busy} onClick={() => input.current?.click()}>
        {t(busy ? "import.reading" : "import.choose")}
      </button>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        hidden
        onChange={(e) => {
          const chosen = e.target.files?.[0] ?? null;
          e.target.value = "";
          setFile(chosen);
          setPreview(null);
          if (chosen) void run(chosen, true);
        }}
      />
      {message && <p className={message.error ? "error" : "muted"} role={message.error ? "alert" : "status"}>{message.text}</p>}
      {preview && (
        <div className="panel">
          {preview.first_started_at && preview.last_started_at && (
            <p>
              {t("import.summary", {
                workouts: preview.workouts === 1 ? t("history.countOne") : t("history.count", { n: preview.workouts }),
                sets: setsText(t, preview.sets),
                first: day(preview.first_started_at, locale),
                last: day(preview.last_started_at, locale),
              })}
            </p>
          )}
          <p>{preview.new > 0 ? t("import.new", { n: preview.new, present: preview.already_present }) : t("import.nothing")}</p>
          {unmatched.length > 0 && (
            <>
              <p className="muted">{unmatched.length === 1 ? t("import.unmatchedOne") : t("import.unmatched", { n: unmatched.length })}</p>
              <small className="muted">{unmatched.map((e) => e.title).join(", ")}</small>
            </>
          )}
          {preview.new > 0 && file && (
            <button className="primary" disabled={busy} onClick={() => void run(file, false)}>
              {preview.new === 1 ? t("import.confirmOne") : t("import.confirm", { n: preview.new })}
            </button>
          )}
        </div>
      )}
    </>
  );
}
