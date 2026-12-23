// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from "react";
import { type ImportReport, importHistory } from "../lib/api";
import { day } from "../lib/format";
import { sync } from "../lib/store";
import { useLocale, useStore, useT } from "../ui";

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
        setMessage({ text: t("import.done", { n: report.new }), error: false });
        void sync();
      }
    } catch (e) {
      setPreview(null);
      setMessage({ text: t("import.error", { message: e instanceof Error ? e.message : String(e) }), error: true });
    } finally {
      setBusy(false);
    }
  };

  const unmatched = preview?.exercises.filter((e) => !e.matched) ?? [];
  return (
    <>
      <h2>{t("import.title")}</h2>
      <p className="muted">{t("import.help")}</p>
      <input
        type="file"
        accept=".csv,text/csv"
        aria-label={t("import.choose")}
        disabled={busy}
        onChange={(e) => {
          const chosen = e.target.files?.[0] ?? null;
          setFile(chosen);
          setPreview(null);
          if (chosen) void run(chosen, true);
        }}
      />
      {busy && <p className="muted">{t("import.reading")}</p>}
      {message && <p className={message.error ? "error" : "muted"}>{message.text}</p>}
      {preview && (
        <div className="panel">
          {preview.first_started_at && preview.last_started_at && (
            <p>
              {t("import.summary", {
                workouts: preview.workouts,
                sets: preview.sets,
                first: day(preview.first_started_at, locale),
                last: day(preview.last_started_at, locale),
              })}
            </p>
          )}
          <p>{preview.new > 0 ? t("import.new", { n: preview.new, present: preview.already_present }) : t("import.nothing")}</p>
          {unmatched.length > 0 && (
            <>
              <p className="muted">{t("import.unmatched", { n: unmatched.length })}</p>
              <small className="muted">{unmatched.map((e) => e.title).join(", ")}</small>
            </>
          )}
          {preview.new > 0 && file && (
            <button disabled={busy} onClick={() => void run(file, false)}>
              {t("import.confirm", { n: preview.new })}
            </button>
          )}
        </div>
      )}
    </>
  );
}
