// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from "react";
import { askPhone, leaveServer, phoneWaits, recordingNow } from "../lib/phone";
import { ask } from "../lib/question";
import { at } from "../lib/settings";
import { useStore, useT } from "../ui";

/** Inside the phone app: away from the server, with one's own data. The app asks before it does anything. */
export function Leave() {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const leave = async () => {
    if (recordingNow()) return void ask({ text: t("phone.busy") });
    setBusy(true);
    setFailed(false);
    try {
      setFailed((await leaveServer()) === "failed");
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button data-setting="disconnect" className="link danger" disabled={busy} onClick={() => void leave()}>
        {t(busy ? "sync.syncing" : "phone.leave")}
      </button>
      {failed && <p className="error" role="alert">{t("phone.leaveFailed")}</p>}
    </>
  );
}

/** What is still only on this phone, after a "not now" when the server was connected, and the upload while it goes on. */
export function UploadPhone() {
  const { phoneMoving, pending, failed, sync } = useStore();
  const t = useT();
  if (!phoneMoving && !phoneWaits()) return null;
  const waiting = sync.status === "offline" ? "phone.offline" : failed.size > 0 && pending.size === 0 ? "phone.refused" : "phone.uploading";
  return (
    <>
      <h2 {...at("upload")}>{t("phone.title")}</h2>
      {phoneMoving ? (
        <p role="status" className={waiting === "phone.refused" ? "error" : "muted"}>{t(waiting, { n: waiting === "phone.refused" ? failed.size : pending.size })}</p>
      ) : (
        <>
          <p className="muted">{t("phone.help")}</p>
          <button onClick={() => askPhone(true)}>{t("phone.upload")}</button>
        </>
      )}
    </>
  );
}
