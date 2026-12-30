// SPDX-License-Identifier: AGPL-3.0-or-later
// A change to a gym that the assistant wrote (docs/assistant.md, "Equipment of a gym"): approved or dropped here.

import { useEffect, useRef, useState } from "react";
import { ApiFailure } from "../lib/api";
import type { GymDone } from "../lib/chat";
import { itemText } from "../lib/gyms";
import type { MessageKey } from "../lib/messages";
import { isKettlebell } from "../lib/plates";
import { sync } from "../lib/store";
import type { Equipment } from "../lib/types";
import { Icon, navigate, useStore, useT, useUnits } from "../ui";

export interface GymAnswer {
  approve: boolean;
  /** Which state of the gym the card showed. */
  seen?: string;
  copy_name?: string;
}

/** As in the page of a gym, so that a long list can be checked against the room. */
function groups(items: Equipment[]): { title: MessageKey; items: Equipment[] }[] {
  const titles: Record<string, MessageKey> = { barbell: "gym.bars", plate: "gym.plates", dumbbell_handle: "gym.dumbbells", fixed_weight: "gym.dumbbells", adjustable_dumbbell: "gym.dumbbells", other: "gym.accessories" };
  const titleOf = (e: Equipment): MessageKey => (isKettlebell(e) ? "gym.kettlebells" : (titles[e.kind] ?? "gym.other"));
  const all = ["gym.bars", "gym.plates", "gym.dumbbells", "gym.kettlebells", "gym.accessories", "gym.other"] as const;
  return all.map((title) => ({ title, items: items.filter((e) => titleOf(e) === title) })).filter((g) => g.items.length > 0);
}

export function GymChangeCard(props: { done: GymDone; decide: (id: string, answer: GymAnswer) => Promise<string | null>; reload: () => void }) {
  const t = useT();
  const u = useUnits();
  const { gyms, profile } = useStore();
  const { done } = props;
  const { change } = done;
  const [decided, setDecided] = useState<{ status: "approved" | "dismissed"; gym: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const row = useRef<HTMLButtonElement>(null);
  // The button that was pressed is gone: the focus goes to what took its place.
  useEffect(() => {
    if (decided) row.current?.focus({ preventScroll: true });
  }, [decided]);
  const status = decided?.status ?? done.status ?? "dismissed";
  if (status !== "pending" || !change) {
    const gym = decided?.gym ?? done.gym_id;
    return (
      <button ref={row} className="row note-saved" onClick={() => navigate(gym && gyms.has(gym) ? `/more/gym/${gym}` : "/more/training")}>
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
      const gym = await props.decide(done.id, { approve, ...(approve && { seen: change.seen }), ...(change.copy && { copy_name: t("gym.copyName", { name: change.name }) }) });
      setDecided({ status: approve ? "approved" : "dismissed", gym });
      if (approve) void sync();
    } catch (e) {
      const failure = e instanceof ApiFailure ? e : null;
      setError(failure?.code === "gym_changed" ? "chat.gymChange.stale" : failure?.status === null ? "routines.needsServer" : "chat.gymChange.failed");
      if (failure?.status === 409) props.reload();
      setBusy(false);
    }
  };
  const inUse = profile.default_gym_id ? gyms.get(profile.default_gym_id) : undefined;
  const text = (e: Parameters<typeof itemText>[0]) => itemText(e, u.marked, t("gym.endless"));
  return (
    <section className="panel">
      <b>{change.new ? change.name : change.gym}</b>
      <small className="muted">{t(change.new ? "chat.gymChange.new" : "chat.gymChange.title")}{change.new && change.add.length > 1 && ` · ${t("chat.gymChange.items", { n: change.add.length })}`}</small>
      <div className="changes">
        {!change.new && change.name !== change.gym && <p>{t("chat.gymChange.name", { name: change.name })}</p>}
        {change.add.length > 0 && (
          <div>
            {(change.new ? groups(change.add) : [{ title: "chat.gymChange.add" as const, items: change.add }]).map(({ title, items }) => (
              <div key={title}>
                <b>{t(title)}</b>
                <ul className="plain">{items.map((e) => <li key={e.id}>{text(e)}</li>)}</ul>
              </div>
            ))}
          </div>
        )}
        {change.change.length > 0 && (
          <div>
            <b>{t("chat.gymChange.change")}</b>
            <ul className="plain">
              {change.change.map(({ before, after }) => (
                <li key={after.id}>
                  <span className="sr-only">{t("chat.gymChange.before")}</span>
                  <s>{text(before)}</s>
                  <span aria-hidden="true"> → </span>
                  <span className="sr-only">{t("chat.gymChange.now")}</span>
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
      {change.new && inUse && <p>{t("chat.gymChange.stays", { name: inUse.name })}</p>}
      <small className="muted">{t("chat.gymChange.wrong")}</small>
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
