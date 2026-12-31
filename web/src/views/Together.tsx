// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { type Around, answerLater, askingCoaches, byLast, CHOICES, type Friend, GROUPS, markSeen, type Named, readAround, setAround, useAround } from "../lib/around";
import { capital, pastDay } from "../lib/format";
import type { MessageKey } from "../lib/messages";
import { receivedPath, useReceived } from "../lib/received";
import { getState, openOther } from "../lib/store";
import { Icon, navigate, Page, useLocale, useT } from "../ui";
import { AssistantButton } from "./Chat";
import { CoachMay } from "./CoachInvite";
import { type CopyState, hostOf } from "./Copy";
import { useStats } from "./Progress";
import { machinePicture, WorkoutIcon } from "./WorkoutIcon";

/** A person with what they did last; a tap opens their pages. */
function PersonRow(props: { who: Friend; onOpen: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { name, last } = props.who;
  const picture = last?.kind ? { name: last.name, ...machinePicture(last.kind) } : last?.exercise && { name: last.exercise.name, name_it: last.exercise.name_it ?? undefined, source_ref: last.exercise.source_ref ?? undefined };
  return (
    <button className="row" onClick={props.onOpen}>
      {last ? (
        <WorkoutIcon sets={last.sets_per_muscle} exercises={picture ? [picture] : []} />
      ) : (
        <span className="tile tall" aria-hidden="true">
          {name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="grow">
        <b>{name}</b>
        {last !== undefined && <small>{last ? `${capital(pastDay(last.started_at, locale))} · ${last.name}` : t("groups.nothingYet")}</small>}
      </span>
      <Icon name="next" size={20} />
    </button>
  );
}

/** Who shares with this person: people to coach, friends to look at, a coach to say yes to; and with whom they share. */
export function Together() {
  const t = useT();
  const locale = useLocale();
  const { around, failed } = useAround();
  const received = useReceived();
  const copy = useStats<CopyState>("/api/v1/me/copy").data;
  const there = useStats<{ friends: Friend[] }>(copy?.connected ? "/api/v1/me/copy/friends" : null);
  const [error, setError] = useState<MessageKey | null>(null);
  useEffect(() => void readAround(), []);
  const inGroup = (around?.groups.length ?? 0) > 0;
  useEffect(() => {
    if (inGroup) markSeen(getState().me?.id, [GROUPS]);
  }, [inGroup]);

  const put = async (path: string, body: unknown) => {
    setError(null);
    try {
      setAround((await request<Around>(getState().token, "PUT", `/api/v1${path}`, body)).body);
    } catch (e) {
      setError(e instanceof ApiFailure && e.status === null ? "setup.offline" : "setup.failed");
    }
  };
  const open = (who: Named & { invited?: boolean }, level: "friend" | "coach") => {
    openOther({ id: who.id, name: who.name, level, ...(level === "coach" && who.invited && { invited: true }) }).catch(() => setError("setup.failed"));
  };
  const share = (g: Named) => (g.name ? t("groups.share", { name: g.name }) : t("groups.shareMain"));
  const shareWith = (g: Named, friends: boolean) => void put(`/me/groups/${g.id}`, { friends });

  const asking = askingCoaches(around);
  const waiting = around?.coaches.filter((c) => !c.accepted && !asking.includes(c)) ?? [];
  const mine = around?.coaches.filter((c) => c.accepted) ?? [];
  const athletes = around?.athletes ?? [];
  // Whoever is both is there once, with the level that shows more.
  const friends = around?.friends.filter((f) => !athletes.some((a) => a.accepted && a.id === f.id)) ?? [];
  const groups = around?.groups ?? [];
  const sharing = groups.some((g) => g.friends);
  const alone = athletes.length === 0 && (around?.coaches.length ?? 0) === 0;

  const requestOf = (c: Named, asks: boolean) => (
    <section key={c.id} className="panel">
      <b>{t("groups.coachAsks", { name: c.name })}</b>
      <CoachMay />
      <p>{t("invite.stop", { name: c.name })}</p>
      <div className="stack">
        <button className="primary" onClick={() => void put(`/me/coaches/${c.id}`, { accepted: true })}>
          {t("groups.coachAccept")}
        </button>
        {asks && <button onClick={() => answerLater(c.id)}>{t("groups.coachLater")}</button>}
      </div>
    </section>
  );

  const choices = around?.friends_see && (
    <div role="group" className="choices" aria-labelledby="friends-see">
      <p id="friends-see">{t("groups.see")}</p>
      {CHOICES.map((c) => (
        <label key={c} className="check">
          <input type="checkbox" checked={around.friends_see![c]} onChange={(e) => void put("/me/friends-see", { [c]: e.target.checked })} />
          <span>
            {t(`groups.see.${c}`)}
            {c === "session_notes" && (
              <>
                <br />
                <small className="muted">{t("groups.see.session_notes_help")}</small>
              </>
            )}
          </span>
        </label>
      ))}
    </div>
  );

  return (
    <Page title={t("nav.people")} narrow actions={<AssistantButton />}>
      {(error || (failed && !around)) && <p className="error" role="alert">{t(error ?? "setup.offline")}</p>}
      {asking.map((c) => requestOf(c, true))}

      {received.length > 0 && (
        <section className="stack">
          <h2>{t("received.list")}</h2>
          <div className="rows">
            {received.map((r) => (
              <button key={r.id} className="row" onClick={() => navigate(receivedPath(r))}>
                <span className="grow">
                  <b>{r.name}</b>
                  <small>{t("received.byOn", { name: r.from.name, day: pastDay(r.sent_at, locale) })}</small>
                </span>
                <Icon name="next" size={20} />
              </button>
            ))}
          </div>
        </section>
      )}

      {mine.length > 0 && (
        <section className="stack">
          <h2>{t(mine.length === 1 ? "groups.myCoach" : "groups.myCoaches")}</h2>
          <div className="rows">
            {mine.map((c) => (
              <button key={c.id} className="row" onClick={() => navigate(`/people/coach/${c.id}`)}>
                <span className="tile" aria-hidden="true">
                  {c.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="grow">
                  <b>{c.name}</b>
                  <small>{t("groups.writes")}</small>
                </span>
                <Icon name="next" size={20} />
              </button>
            ))}
          </div>
        </section>
      )}

      {athletes.length > 0 && (
        <section className="stack">
          <h2>{t("groups.athletes")}</h2>
          <div className="rows">
            {byLast(athletes).map((a) =>
              a.accepted ? (
                <PersonRow key={a.id} who={a} onOpen={() => open(a, "coach")} />
              ) : (
                <div key={a.id} className="row person">
                  <span className="grow">
                    <b>{a.name}</b>
                    <small>{t("groups.waiting")}</small>
                  </span>
                </div>
              ),
            )}
          </div>
        </section>
      )}

      {sharing && (
        <section className="stack">
          <h2>{t("groups.friends")}</h2>
          {friends.length > 0 && (
            <div className="rows">
              {byLast(friends).map((f) => (
                <PersonRow key={f.id} who={f} onOpen={() => open(f, "friend")} />
              ))}
            </div>
          )}
          {around!.friends.length === 0 && <p className="muted">{t("groups.alone")}</p>}
        </section>
      )}

      {copy?.server && (
        <section className="stack">
          <h2>{t("copy.friends", { server: hostOf(copy.server) })}</h2>
          {there.failed && <p className="muted">{t("copy.unreachable")}</p>}
          <div className="rows">
            {byLast(there.data?.friends ?? []).map((f) => (
              <PersonRow key={f.id} who={f} onOpen={() => open(f, "friend")} />
            ))}
          </div>
          {copy.connected && there.data?.friends.length === 0 && <p className="muted">{t("copy.alone")}</p>}
          {!copy.connected && <p className="muted">{t("copy.off")}</p>}
          <button className="link" onClick={() => navigate("/people/copy")}>
            {t("copy.title")}
            <Icon name="next" size={20} />
          </button>
        </section>
      )}

      {around && groups.length === 0 && alone && <p>{t("groups.none")}</p>}
      {groups.length > 0 && (
        <section className="stack">
          <h2>{t("groups.sharing")}</h2>
          <p className="muted">{t("groups.friendsHelp")}</p>
          {/* One group and nothing shared yet: the one thing to do here, after what goes with it. */}
          {groups.length === 1 && !sharing ? (
            <>
              {choices}
              <button className="primary big" onClick={() => shareWith(groups[0]!, true)}>
                {share(groups[0]!)}
              </button>
            </>
          ) : (
            <>
              <div>
                {groups.map((g) => (
                  <label key={g.id} className="check">
                    <input type="checkbox" checked={g.friends} onChange={(e) => shareWith(g, e.target.checked)} />
                    {share(g)}
                  </label>
                ))}
              </div>
              {choices}
            </>
          )}
        </section>
      )}

      {waiting.map((c) => requestOf(c, false))}
      {around && (
        <section className="stack">
          <h2>{t("groups.coach")}</h2>
          <button className="big" onClick={() => navigate("/people/invite")}>
            {t("invite.title")}
          </button>
          <button className="big" onClick={() => navigate("/people/code")}>
            {t("invite.have")}
          </button>
        </section>
      )}
    </Page>
  );
}
