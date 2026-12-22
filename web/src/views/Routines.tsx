// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { uuidv7 } from "../lib/ids";
import { exerciseName } from "../lib/search";
import { decideProposal, sync } from "../lib/store";
import type { Proposal } from "../lib/types";
import { navigate, Page, useLocale, useStore, useT } from "../ui";

function ProposalCard(props: { proposal: Proposal }) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const p = props.proposal;
  const current = p.routine_id ? state.routines.get(p.routine_id) : undefined;
  const decide = async (decision: "approve" | "reject") => {
    setBusy(true);
    setError(false);
    try {
      await decideProposal(p.id, decision);
    } catch {
      setError(true);
      setBusy(false);
    }
  };
  return (
    <section className="card proposal">
      <b>{p.name}</b>
      <small className="muted">{current ? t("routines.changes", { name: current.name }) : t("routines.newRoutine")}</small>
      {p.rationale && <p>{p.rationale}</p>}
      <ul>
        {p.content.exercises.map((e) => {
          const ex = state.exercises.get(e.exercise_id);
          return (
            <li key={e.key}>
              {ex ? exerciseName(ex, locale) : e.exercise_id}:{" "}
              {e.sets
                .map((s) => `${s.load_kg != null ? `${s.load_kg} kg × ` : ""}${[s.reps_min, s.reps_max].filter((v, i, a) => v != null && a.indexOf(v) === i).join("–")}`)
                .join(", ")}
            </li>
          );
        })}
      </ul>
      {p.validation.warnings.map((w, i) => (
        <p key={i} className="muted">
          ⚠ {w.message}
        </p>
      ))}
      {error && <p className="error">{t("routines.needsServer")}</p>}
      <div className="row-line">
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
  const routines = [...state.routines.values()].filter((r) => !r.deleted_at).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Page
      title={t("nav.routines")}
      actions={
        <button className="primary" onClick={() => navigate(`/routines/${uuidv7()}`)}>
          + {t("routines.new")}
        </button>
      }
    >
      {state.proposals.length > 0 && <h2>{t("routines.proposals")}</h2>}
      {state.proposals.map((p) => (
        <ProposalCard key={p.id} proposal={p} />
      ))}
      {routines.length === 0 && state.proposals.length === 0 && <p className="muted">{t("home.noRoutines")}</p>}
      {routines.map((r) => (
        <button key={r.id} className="card row" onClick={() => navigate(`/routines/${r.id}`)}>
          <b>{r.name}</b>
          <small className="muted">
            {t("routines.exercises", { n: r.content.exercises.length })}
            {r.revision ? ` · ${t("routine.revision", { n: r.revision })}` : ""}
          </small>
        </button>
      ))}
    </Page>
  );
}
