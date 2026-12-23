// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { kg } from "../lib/format";
import { uuidv7 } from "../lib/ids";
import { exerciseName } from "../lib/search";
import { decideProposal, sync } from "../lib/store";
import type { Proposal } from "../lib/types";
import { plannedMuscles } from "../lib/plan";
import { exerciseCount, Icon, navigate, Page, useLocale, useStore, useT } from "../ui";
import { WorkoutIcon } from "./WorkoutIcon";

function ProposalCard(props: { proposal: Proposal }) {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const p = props.proposal;
  const current = p.routine_id ? state.routines.get(p.routine_id) : undefined;
  const decide = async (decision: "approve" | "reject") => {
    const newer = current?.revision != null && p.base_revision !== null && current.revision > p.base_revision;
    if (decision === "approve" && newer && !confirm(t("routines.approveOver"))) return;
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
    <section className="panel">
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
                .map((s) => `${s.load_kg != null ? `${kg(s.load_kg, locale)} kg × ` : ""}${[s.reps_min, s.reps_max].filter((v, i, a) => v != null && a.indexOf(v) === i).join("–")}`)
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
  const routines = [...state.routines.values()].filter((r) => !r.deleted_at).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Page
      title={t("nav.routines")}
      actions={
        <button className="ghost" aria-label={t("routines.new")} onClick={() => navigate(`/routines/${uuidv7()}`)}>
          <Icon name="plus" size={26} />
        </button>
      }
    >
      {state.proposals.length > 0 && <h2>{t("routines.proposals")}</h2>}
      {state.proposals.map((p) => (
        <ProposalCard key={p.id} proposal={p} />
      ))}
      {routines.length === 0 && state.proposals.length === 0 && <p className="muted">{t("home.noRoutines")}</p>}
      <div className="rows many">
        {routines.map((r) => (
          <button key={r.id} className="row" onClick={() => navigate(`/routines/${r.id}`)}>
            <WorkoutIcon
              sets={plannedMuscles(r, state.exercises)}
              exercises={r.content.exercises.flatMap((e) => {
                const x = state.exercises.get(e.exercise_id);
                return x ? [{ name: x.name_en, name_it: x.name_it, source_ref: x.source_ref }] : [];
              })}
            />
            <span className="grow">
              <b>{r.name}</b>
              <small>
                {exerciseCount(t, r)}
                {r.revision ? ` · ${t("routine.revision", { n: r.revision })}` : ""}
              </small>
            </span>
            <Icon name="next" size={20} />
          </button>
        ))}
      </div>
    </Page>
  );
}
