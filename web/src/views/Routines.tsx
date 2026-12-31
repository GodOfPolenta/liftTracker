// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { uuidv7 } from "../lib/ids";
import { ApiFailure, request } from "../lib/api";
import { LOCAL_BUILD } from "../lib/local";
import { decideProposal, getState, leaveOther, sync } from "../lib/store";
import { finished, lastOf, weekdaysOf } from "../lib/plan";
import { other } from "../lib/other";
import type { MessageKey } from "../lib/messages";
import { gymInUse } from "../lib/gyms";
import { exerciseName } from "../lib/search";
import type { Proposal, RoutineContent } from "../lib/types";
import { Icon, navigate, Page, useNameLocale, useStore, useT } from "../ui";
import { RoutineChanges, useDays } from "./RoutineChanges";
import { ask } from "../lib/question";
import { AssistantButton, ChatEntry } from "./Chat";
import { useWhen } from "./Home";
import { RoutineList } from "./RoutineList";
import { ReadyEntry } from "./TakeRoutine";
import { RoutineRow } from "./RoutineRow";
import { forFriend, OUTCOMES, sendTo } from "./ShareRoutine";

/** What the check found, in the words of the app; what only helps an assistant write better is not for people. */
const WARNINGS: Record<string, MessageKey> = { equipment_missing: "warn.equipment", equipment_unknown: "warn.unknown", same_station: "warn.station", load_mode_unusual: "warn.dumbbells" };

function useWarnings(p: Proposal): string[] {
  const state = useStore();
  const { exercises, gyms } = state;
  const naming = useNameLocale();
  const t = useT();
  const texts = p.validation.warnings.flatMap((w) => {
    const text = WARNINGS[w.code];
    const known = exercises.get(p.content.exercises.find((e) => e.key === w.exercise_key)?.exercise_id ?? "");
    return text ? [t(text, { gym: gyms.get(p.send_to?.gym_id ?? "")?.name ?? gymInUse(state)?.name ?? "", name: known ? exerciseName(known, naming) : "" })] : [];
  });
  return [...new Set(texts)];
}

/** All of a routine, as the workout will follow it: nothing of it is approved, or sent, without being seen. */
function Whole(props: { content: RoutineContent }) {
  const { exercises } = useStore();
  const t = useT();
  const daysText = useDays();
  const days = weekdaysOf(props.content);
  const notes = props.content.notes?.trim();
  return (
    <>
      {days.length > 0 && <p>{`${t("changes.days")}: ${daysText(days)}`}</p>}
      {notes && <p className="written">{t("proposal.notes", { notes })}</p>}
      <RoutineList content={{ ...props.content, notes: "" }} exercises={exercises} />
    </>
  );
}

/** What a proposal changes, and the two buttons that decide on it. */
export function ProposalCard(props: { proposal: Proposal; onDecided?: (decision: "approve" | "reject") => void }) {
  const state = useStore();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [unsent, setUnsent] = useState<string | null>(null);
  const p = props.proposal;
  const warnings = useWarnings(p);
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
    <section className="panel offer">
      <b>{p.name}</b>
      <small className="muted">{p.send_to ? t("proposal.forFriend", { name: p.send_to.name }) : current ? t("routines.changes", { name: current.name }) : t(p.content.once ? "routines.newOnce" : "routines.newRoutine")}</small>
      {p.rationale && <p>{p.rationale}</p>}
      {invited && <p>{t("proposal.gym", { gym: invited })}</p>}
      {p.send_to?.message && <p>{t("proposal.message", { message: p.send_to.message })}</p>}
      {/* Before the exercises: the buttons are in sight from the start. */}
      {warnings.map((text) => (
        <p key={text}>
          ⚠ {text}
        </p>
      ))}
      {!p.send_to && !p.content.once && <p className="muted">{current ? t("proposal.replaces", { name: current.name }) : t("proposal.adds")}</p>}
      {p.send_to && <p className="muted">{t("proposal.loads", { name: p.send_to.name })}</p>}
      {current ? (
        <>
          {p.name !== current.name && (
            <p>
              <span className="muted">{t("changes.name")}: </span>
              <s>{current.name}</s>
              <span aria-hidden="true"> → </span>
              {p.name}
            </p>
          )}
          <RoutineChanges before={current.content} after={{ weekdays: current.content.weekdays, ...p.content }} />
          <details>
            <summary>{t("changes.whole")}</summary>
            <Whole content={p.content} />
          </details>
        </>
      ) : (
        <Whole content={p.content} />
      )}
      <div className="tools decide">
        {unsent && <p className="error" role="alert">{unsent}</p>}
        {error && <p className="error" role="alert">{t("routines.needsServer")}</p>}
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
  /** The friend a routine has just gone to: its card is no longer there to say so. */
  const [sent, setSent] = useState<string | null>(null);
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
        <ProposalCard key={p.id} proposal={p} onDecided={(d) => setSent(d === "approve" ? (p.send_to?.name ?? null) : null)} />
      ))}
      <div role="status">{sent && <p className="sent">{t("share.sent", { name: sent })}</p>}</div>
      {routines.length === 0 && state.proposals.length === 0 && <p className="muted">{t(other() ? "other.noRoutines" : "home.noRoutines")}</p>}
      {routines.length === 0 && other()?.level !== "friend" && (
        <button className="primary big" onClick={() => navigate(`/routines/${uuidv7()}`)}>
          {t(other() ? "routines.new" : "home.createFirst")}
        </button>
      )}
      {routines.length === 0 && state.proposals.length === 0 && !other() && <ReadyEntry />}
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
      {LOCAL_BUILD && (
        <button className="link" onClick={() => navigate("/ownai")}>
          {t("ownai.title")}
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
      <button className="big danger" onClick={() => void stop()}>
        {t("athlete.stop")}
      </button>
    </>
  );
}
