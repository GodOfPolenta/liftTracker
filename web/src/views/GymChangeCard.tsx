// SPDX-License-Identifier: AGPL-3.0-or-later
// A change to a gym that the assistant wrote (docs/assistant.md, "Equipment of a gym"): approved or dropped here.

import { useEffect, useRef, useState } from "react";
import { ApiFailure } from "../lib/api";
import type { GymDone } from "../lib/chat";
import { itemText } from "../lib/gyms";
import { sync } from "../lib/store";
import { Icon, navigate, useStore, useT, useUnits } from "../ui";

export interface GymAnswer {
  approve: boolean;
  /** What the card said: that it goes in a copy of one's own, because the gym is someone else's. */
  copy: boolean;
  copy_name?: string;
}

export function GymChangeCard(props: { done: GymDone; decide: (id: string, answer: GymAnswer) => Promise<string | null>; reload: () => void }) {
  const t = useT();
  const u = useUnits();
  const { gyms } = useStore();
  const { done } = props;
  const { change } = done;
  const [decided, setDecided] = useState<{ status: "approved" | "dismissed"; gym: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"routines.needsServer" | "chat.gymChange.stale" | null>(null);
  const row = useRef<HTMLButtonElement>(null);
  // The button that was pressed is gone: the focus goes to what took its place.
  useEffect(() => {
    if (decided) row.current?.focus({ preventScroll: true });
  }, [decided]);
  const status = decided?.status ?? done.status ?? "dismissed";
  if (status !== "pending" || !change) {
    const gym = decided?.gym ?? done.gym_id;
    return (
      <button ref={row} className="row note-saved" onClick={() => navigate(status === "approved" && gym ? `/more/gym/${gym}` : "/more/training")}>
        <span className="grow">
          <small>{t(status === "approved" ? "chat.gymChange.approved" : "chat.gymChange.dismissed")}</small>
          <b>{(status === "approved" && gym && gyms.get(gym)?.name) || done.name}</b>
        </span>
        <Icon name="next" size={20} />
      </button>
    );
  }
  const decide = async (approve: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const gym = await props.decide(done.id, { approve, copy: change.copy, ...(change.copy && { copy_name: t("gym.copyName", { name: change.name }) }) });
      setDecided({ status: approve ? "approved" : "dismissed", gym });
      if (approve) void sync();
    } catch (e) {
      const answered = e instanceof ApiFailure && e.status !== null;
      setError(answered ? "chat.gymChange.stale" : "routines.needsServer");
      if (answered) props.reload();
      setBusy(false);
    }
  };
  const text = (e: Parameters<typeof itemText>[0]) => itemText(e, u.load);
  return (
    <section className="panel">
      <b>{change.new ? change.name : change.gym}</b>
      <small className="muted">{t(change.new ? "chat.gymChange.new" : "chat.gymChange.title")}</small>
      <div className="changes">
        {!change.new && change.name !== change.gym && <p>{t("chat.gymChange.name", { name: change.name })}</p>}
        {change.add.length > 0 && (
          <div>
            {!change.new && <b>{t("chat.gymChange.add")}</b>}
            <ul className="plain">{change.add.map((e) => <li key={e.id}>{text(e)}</li>)}</ul>
          </div>
        )}
        {change.change.length > 0 && (
          <div>
            <b>{t("chat.gymChange.change")}</b>
            <ul className="plain">
              {change.change.map(({ before, after }) => (
                <li key={after.id}>
                  <s>{text(before)}</s>
                  <span aria-hidden="true"> → </span>
                  {text(after)}
                </li>
              ))}
            </ul>
          </div>
        )}
        {change.remove.length > 0 && (
          <div>
            <b>{t("chat.gymChange.remove")}</b>
            <ul className="plain">{change.remove.map((e) => <li key={e.id}>{text(e)}</li>)}</ul>
          </div>
        )}
      </div>
      {!change.new && change.name === change.gym && change.add.length + change.change.length + change.remove.length === 0 && <p className="muted">{t("chat.gymChange.nothing")}</p>}
      {change.copy && <p>{t("chat.gymChange.copy")}</p>}
      {error && <p className="error" role="alert">{t(error)}</p>}
      <div className="tools">
        <button className="primary" disabled={busy} onClick={() => void decide(true)}>
          {t(change.copy ? "chat.gymChange.approveCopy" : "routines.approve")}
        </button>
        <button disabled={busy} onClick={() => void decide(false)}>
          {t("routines.reject")}
        </button>
      </div>
    </section>
  );
}
