// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { uuidv7 } from "../lib/ids";
import { ApiFailure, request } from "../lib/api";
import { decideProposal, getState, leaveOther, sync } from "../lib/store";
import { finished, lastOf } from "../lib/plan";
import { other } from "../lib/other";
import type { Proposal } from "../lib/types";
import { Icon, navigate, Page, useStore, useT } from "../ui";
import { RoutineChanges, RoutineSummary } from "./RoutineChanges";
import { ask } from "../lib/question";
import { AssistantButton, ChatEntry } from "./Chat";
import { useWhen } from "./Home";
import { RoutineRow } from "./RoutineRow";
import { forFriend, OUTCOMES, sendTo } from "./ShareRoutine";

/** What a proposal changes, and the two buttons that decide on it. */
export function ProposalCard(props: { proposal: Proposal; onDecided?: (decision: "approve" | "reject") => void }) {
  const state = useStore();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [unsent, setUnsent] = useState<string | null>(null);
  const p = props.proposal;
  const invited = p.send_to?.gym_id ? state.gyms.get(p.send_to.gym_id)?.name : undefined;
  const current = p.routine_id ? state.routines.get(p.routine_id) : undefined;
  const decide = async (decision: "approve" | "reject") => {
    const newer = current?.revision != null && p.base_revision !== null && current.revision > p.base_revision;
    const { send_to: friend } = p;
    if (decision === "approve" && newer && !(await ask({ text: t("routines.approveOver"), action: t("routines.approve"), danger: true }))) return;
    setBusy(true);
    setError(false);
    setUnsent(null);
    if (friend && decision === "approve") {
      const outcome = await sendTo(friend.id, forFriend(p, state));
      if (outcome !== "sent") {
        setUnsent(t(OUTCOMES[outcome], { name: friend.name }));
        setBusy(false);
        return;
      }
    }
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
      <small className="muted">{p.send_to ? t("proposal.forFriend", { name: p.send_to.name }) : current ? t("routines.changes", { name: current.name }) : t(p.content.once ? "routines.newOnce" : "routines.newRoutine")}</small>
      {p.rationale && <p>{p.rationale}</p>}
      {invited && <p>{t("proposal.gym", { gym: invited })}</p>}
      {p.send_to?.message && <p>{t("proposal.message", { message: p.send_to.message })}</p>}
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
      {p.send_to && <p className="muted">{t("proposal.loads", { name: p.send_to.name })}</p>}
      {unsent && <p className="error" role="alert">{unsent}</p>}
      {error && <p className="error">{t("routines.needsServer")}</p>}
      <div className="tools">
        <button className="primary" disabled={busy} onClick={() => void decide("approve")}>
          {p.send_to ? t("proposal.send", { name: p.send_to.name }) : t("routines.approve")}
        </button>
        <button disabled={busy} onClick={() => void decide("reject")}>
          {t(p.send_to ? "proposal.drop" : "routines.reject")}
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
      {other()?.invited && <StopCoaching />}
    </Page>
  );
}

/** The end of a coaching that began with an invitation, from the coach's side. */
function StopCoaching() {
  const t = useT();
  const [failed, setFailed] = useState(false);
  const { id, name } = other()!;
  const stop = async () => {
    if (!(await ask({ text: t("athlete.stopConfirm", { name }), action: t("athlete.stop"), danger: true }))) return;
    setFailed(false);
    try {
      // In one's own name, not in the place of the person.
      await request(getState().token, "DELETE", `/api/v1/me/athletes/${id}`, undefined, { "X-Person": "" });
    } catch (e) {
      // Not found: the person has ended it first.
      if (!(e instanceof ApiFailure && e.status === 404)) {
        setFailed(true);
        return;
      }
    }
    await leaveOther();
  };
  return (
    <>
      {failed && <p className="error" role="alert">{t("setup.failed")}</p>}
      <button className="small danger" onClick={() => void stop()}>
        {t("athlete.stop")}
      </button>
    </>
  );
}
