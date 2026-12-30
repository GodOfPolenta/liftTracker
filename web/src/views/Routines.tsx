// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { uuidv7 } from "../lib/ids";
import { decideProposal, sync } from "../lib/store";
import { finished, lastOf } from "../lib/plan";
import { other } from "../lib/other";
import type { Proposal } from "../lib/types";
import { Icon, navigate, Page, useStore, useT } from "../ui";
import { RoutineChanges, RoutineSummary } from "./RoutineChanges";
import { ask } from "../lib/question";
import { AssistantButton, ChatEntry } from "./Chat";
import { useWhen } from "./Home";
import { RoutineRow } from "./RoutineRow";

/** What a proposal changes, and the two buttons that decide on it. */
export function ProposalCard(props: { proposal: Proposal; onDecided?: (decision: "approve" | "reject") => void }) {
  const state = useStore();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const p = props.proposal;
  const current = p.routine_id ? state.routines.get(p.routine_id) : undefined;
  const decide = async (decision: "approve" | "reject") => {
    const newer = current?.revision != null && p.base_revision !== null && current.revision > p.base_revision;
    if (decision === "approve" && newer && !(await ask({ text: t("routines.approveOver"), action: t("routines.approve"), danger: true }))) return;
    setBusy(true);
    setError(false);
    try {
      await decideProposal(p.id, decision);
      props.onDecided?.(decision);
    } catch {
      setError(true);
      setBusy(false);
    }
  };
  return (
    <section className="panel">
      <b>{p.name}</b>
      <small className="muted">{current ? t("routines.changes", { name: current.name }) : t(p.content.once ? "routines.newOnce" : "routines.newRoutine")}</small>
      {p.rationale && <p>{p.rationale}</p>}
      {current ? (
        <>
          <RoutineChanges before={current.content} after={{ weekdays: current.content.weekdays, ...p.content }} />
          <details>
            <summary>{t("changes.whole")}</summary>
            <RoutineSummary content={p.content} />
          </details>
        </>
      ) : (
        <RoutineSummary content={p.content} />
      )}
      {p.validation.warnings.map((w, i) => (
        <p key={i} className="muted">
          ⚠ {w.message}
        </p>
      ))}
      {error && <p className="error">{t("routines.needsServer")}</p>}
      <div className="tools">
        <button className="primary" disabled={busy} onClick={() => void decide("approve")}>
          {t("routines.approve")}
        </button>
        <button disabled={busy} onClick={() => void decide("reject")}>
          {t("routines.reject")}
        </button>
      </div>
    </section>
  );
}

export function Routines() {
  const state = useStore();
  const t = useT();
  useEffect(() => {
    // Proposals are written on the server by the assistant: look for new ones when this page opens.
    void sync();
  }, []);
  const when = useWhen();
  const done = finished(state.workouts.values());
  const routines = [...state.routines.values()].filter((r) => !r.deleted_at).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Page
      title={t("nav.routines")}
      actions={
        <>
          <AssistantButton />
          {other()?.level !== "friend" && (
            <button className="ghost" aria-label={t("routines.new")} onClick={() => navigate(`/routines/${uuidv7()}`)}>
              <Icon name="plus" size={26} />
            </button>
          )}
        </>
      }
    >
      {state.proposals.length > 0 && <h2>{t("routines.proposals")}</h2>}
      {state.proposals.map((p) => (
        <ProposalCard key={p.id} proposal={p} />
      ))}
      {routines.length === 0 && state.proposals.length === 0 && <p className="muted">{t(other() ? "other.noRoutines" : "home.noRoutines")}</p>}
      {routines.length === 0 && other()?.level !== "friend" && (
        <button className="primary big" onClick={() => navigate(`/routines/${uuidv7()}`)}>
          {t(other() ? "routines.new" : "home.createFirst")}
        </button>
      )}
      {routines.length === 0 && <ChatEntry />}
      <div className="rows many">
        {routines.map((r) => (
          <RoutineRow key={r.id} routine={r} note={when(lastOf(r, done))} />
        ))}
      </div>
      {!other() && (
        <button className="link" onClick={() => navigate("/routine")}>
          {t("paste.title")}
          <Icon name="next" size={20} />
        </button>
      )}
    </Page>
  );
}
