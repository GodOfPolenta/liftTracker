// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { ApiFailure, request } from "../lib/api";
import type { MessageKey } from "../lib/messages";
import { ask } from "../lib/question";
import { getState, openOther } from "../lib/store";
import { Icon, navigate, Page, useT } from "../ui";
import { type CopyState, hostOf } from "./Copy";
import { useStats } from "./Progress";

interface Named {
  id: string;
  name: string;
}
export interface Around {
  groups: (Named & { friends: boolean })[];
  friends: Named[];
  coaches: (Named & { accepted: boolean })[];
  athletes: (Named & { accepted: boolean })[];
}

/** The groups of this person and who is in sight through them (docs/api.md, "Groups"). */
export function useAround(): Around | null {
  return useStats<Around>("/api/v1/me/groups").data;
}

const SEEN = "lifttracker.seenCoaches";

/** Coaches still without an answer that this device has not shown yet. */
export function newCoaches(around: Around | null): Named[] {
  const seen = (localStorage.getItem(SEEN) ?? "").split(",");
  return (around?.coaches ?? []).filter((c) => !c.accepted && !seen.includes(c.id));
}

/** Who shares with this person: friends to look at, a coach to say yes to, people to coach. */
export function Groups() {
  const t = useT();
  const first = useAround();
  const copy = useStats<CopyState>("/api/v1/me/copy").data;
  const there = useStats<{ friends: Named[] }>(copy?.connected ? "/api/v1/me/copy/friends" : null);
  const [changed, setChanged] = useState<Around | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const around = changed ?? first;
  const asked = around?.coaches.map((c) => c.id).join(",");
  useEffect(() => {
    if (asked) localStorage.setItem(SEEN, asked);
  }, [asked]);

  const put = async (path: string, body: unknown) => {
    setError(null);
    try {
      setChanged((await request<Around>(getState().token, "PUT", `/api/v1${path}`, body)).body);
    } catch (e) {
      setError(e instanceof ApiFailure && e.status === null ? "setup.offline" : "setup.failed");
    }
  };
  const open = (who: Named, level: "friend" | "coach") => {
    openOther({ id: who.id, name: who.name, level }).catch(() => setError("setup.failed"));
  };
  // Whoever is both is there once, with the level that shows more.
  const friends = around?.friends.filter((f) => !around.athletes.some((a) => a.accepted && a.id === f.id)) ?? [];
  const nameOf = (g: Named) => g.name || t("groups.main");

  return (
    <Page title={t("groups.title")} back="/more" narrow>
      {error && <p className="error" role="alert">{t(error)}</p>}
      {around?.coaches.map((c) => (
        <section key={c.id} className="panel">
          <b>{t(c.accepted ? "groups.coachIs" : "groups.coachAsks", { name: c.name })}</b>
          <p>{t("groups.coachSees")}</p>
          {c.accepted ? (
            <button
              className="danger"
              onClick={async () => {
                if (await ask({ text: t("groups.coachStopConfirm", { name: c.name }), action: t("groups.coachStop"), danger: true })) await put(`/me/coaches/${c.id}`, { accepted: false });
              }}
            >
              {t("groups.coachStop")}
            </button>
          ) : (
            <button className="primary" onClick={() => void put(`/me/coaches/${c.id}`, { accepted: true })}>
              {t("groups.coachAccept")}
            </button>
          )}
        </section>
      ))}

      {around && around.athletes.length > 0 && (
        <>
          <h2>{t("groups.athletes")}</h2>
          <div className="rows">
            {around.athletes.map((a) => (
              a.accepted ? (
                <button key={a.id} className="row" onClick={() => open(a, "coach")}>
                  <span className="grow">
                    <b>{a.name}</b>
                  </span>
                  <Icon name="next" size={20} />
                </button>
              ) : (
                <div key={a.id} className="row person">
                  <span className="grow">
                    <b>{a.name}</b>
                    <small>{t("groups.waiting")}</small>
                  </span>
                </div>
              )
            ))}
          </div>
        </>
      )}

      <h2>{t("groups.friends")}</h2>
      <p className="muted">{t("groups.friendsHelp")}</p>
      {around?.groups.map((g) => (
        <label key={g.id} className="check">
          <input type="checkbox" checked={g.friends} onChange={(e) => void put(`/me/groups/${g.id}`, { friends: e.target.checked })} />
          {t("groups.share", { name: nameOf(g) })}
        </label>
      ))}
      {around?.groups.length === 0 && <p>{t("groups.none")}</p>}
      <div className="rows">
        {friends.map((f) => (
          <button key={f.id} className="row" onClick={() => open(f, "friend")}>
            <span className="grow">
              <b>{f.name}</b>
            </span>
            <Icon name="next" size={20} />
          </button>
        ))}
      </div>
      {around && around.friends.length === 0 && around.groups.some((g) => g.friends) && <p>{t("groups.alone")}</p>}
      {copy?.server && (
        <>
          <h2>{t("copy.friends", { server: hostOf(copy.server) })}</h2>
          {there.failed && <p className="muted">{t("copy.unreachable")}</p>}
          <div className="rows">
            {there.data?.friends.map((f) => (
              <button key={f.id} className="row" onClick={() => open(f, "friend")}>
                <span className="grow">
                  <b>{f.name}</b>
                </span>
                <Icon name="next" size={20} />
              </button>
            ))}
          </div>
          {copy.connected && there.data?.friends.length === 0 && <p>{t("copy.alone")}</p>}
          {!copy.connected && <p className="muted">{t("copy.off")}</p>}
          <button className="link" onClick={() => navigate("/more/copy")}>
            {t("copy.title")}
            <Icon name="next" size={20} />
          </button>
        </>
      )}
    </Page>
  );
}
