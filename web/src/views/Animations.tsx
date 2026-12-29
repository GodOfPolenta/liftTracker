// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { aheadOn, freeSpace, setAhead, spaceUsed } from "../local/media";
import { at } from "../lib/settings";
import { useT } from "../ui";

/** What the animations take on this device, for the app without a server. */
export function AnimationsCard() {
  const t = useT();
  const [ahead, setOn] = useState(aheadOn);
  const [used, setUsed] = useState<{ files: number; bytes: number } | null>(null);
  const [freed, setFreed] = useState(0);
  useEffect(() => void spaceUsed().then(setUsed, () => undefined), [freed]);
  return (
    <>
      <h2 {...at("space")}>{t("space.title")}</h2>
      <label className="check">
        <input
          type="checkbox"
          checked={ahead}
          onChange={(e) => {
            setOn(e.target.checked);
            setAhead(e.target.checked);
          }}
        />
        {t("space.ahead")}
      </label>
      <p className="muted">{t("space.help")}</p>
      {used && used.files > 0 && (
        <>
          <p>{t(used.files === 1 ? "space.usedOne" : "space.used", { n: used.files, mb: Math.max(1, Math.round(used.bytes / 1e6)) })}</p>
          <button onClick={() => void freeSpace().then(() => setFreed(freed + 1))}>{t("space.free")}</button>
        </>
      )}
    </>
  );
}
