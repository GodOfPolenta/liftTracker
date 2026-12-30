// SPDX-License-Identifier: AGPL-3.0-or-later
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { ApiFailure, request } from "../lib/api";
import type { MessageKey } from "../lib/messages";
import { ask } from "../lib/question";
import { at } from "../lib/settings";
import { getState } from "../lib/store";
import { Icon, Page, useLocale, useStore, useT } from "../ui";
import { type Code, ShownCode } from "./Devices";
import { DeletePerson } from "./MyData";

interface Person {
  id: string;
  name: string;
  devices: number;
  group_ids: string[];
  /** The assistant of the server for this person; null where the server has none. */
  assistant: { enabled: boolean; used_usd: number } | null;
}
interface Group {
  id: string;
  name: string;
  coach_id: string | null;
}

function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  return request<T>(getState().token, method, `/api/v1${path}`, body).then((r) => r.body);
}

/** For the administrator: who uses this server, and who shares with whom. */
export function PeoplePage() {
  const t = useT();
  return (
    <Page title={t("people.server")} back="/more" narrow>
      <People />
    </Page>
  );
}

function People() {
  const t = useT();
  const locale = useLocale();
  const me = useStore().me?.id;
  const [people, setPeople] = useState<Person[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState<{ made: Code; name: string } | null>(null);
  const [name, setName] = useState("");
  const [into, setInto] = useState("");
  const [group, setGroup] = useState("");
  const [error, setError] = useState<MessageKey | null>(null);

  const read = useCallback(async () => {
    try {
      const [p, g] = await Promise.all([call<{ people: Person[] }>("GET", "/people"), call<{ groups: Group[] }>("GET", "/groups")]);
      setPeople(p.people);
      setGroups(g.groups);
    } catch (e) {
      setError(e instanceof ApiFailure && e.status === null ? "setup.offline" : "setup.failed");
    }
  }, []);
  useEffect(() => void read(), [read]);
  // The device just connected appears by itself.
  useEffect(() => {
    if (!shown) return;
    const id = setInterval(() => void read(), 5000);
    return () => clearInterval(id);
  }, [shown, read]);

  const run = async (what: () => Promise<unknown>) => {
    setError(null);
    try {
      await what();
      await read();
    } catch (e) {
      setError(e instanceof ApiFailure && e.code === "name_taken" ? "people.taken" : e instanceof ApiFailure && e.status === null ? "setup.offline" : "setup.failed");
    }
  };
  const submit = (e: FormEvent, what: () => Promise<unknown>) => {
    e.preventDefault();
    void run(what);
  };
  const nameOf = (g: Group) => g.name || t("groups.main");
  const toggle = (id: string) => setOpen(open === id ? null : id);

  return (
    <>
      <h2 {...at("addPerson")}>{t("people.title")}</h2>
      {error && <p className="error" role="alert">{t(error)}</p>}
      <p className="muted">{t("people.help")}</p>
      <div className="rows">
        {people.map((p) => (
          <div key={p.id}>
            <button className="row person" aria-expanded={open === p.id} onClick={() => toggle(p.id)}>
              <span className="grow">
                <b>{p.name}</b>
                <small>
                  {[
                    p.devices === 1 ? t("people.oneDevice") : t("people.devices", { n: p.devices }),
                    ...(groups.length > 1 ? groups.filter((g) => p.group_ids.includes(g.id)).map(nameOf) : []),
                  ].join(" · ")}
                </small>
              </span>
              <Icon name="next" size={20} />
            </button>
            {open === p.id && (
              <div className="person-more">
                <small className="muted">{t("people.in", { name: p.name })}</small>
                {groups.map((g) => (
                  <label key={g.id} className="check">
                    <input
                      type="checkbox"
                      checked={p.group_ids.includes(g.id)}
                      onChange={(e) => void run(() => call(e.target.checked ? "PUT" : "DELETE", `/groups/${g.id}/members/${p.id}`))}
                    />
                    {nameOf(g)}
                  </label>
                ))}
                {p.assistant && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={p.assistant.enabled}
                      onChange={(e) => void run(() => call("PUT", `/people/${p.id}/assistant`, { enabled: e.target.checked }))}
                    />
                    <span>
                      {t("people.assistant")}
                      <br />
                      <small className="muted">{t("people.assistantUsed", { n: p.assistant.used_usd.toLocaleString(locale, { style: "currency", currency: "USD" }) })}</small>
                    </span>
                  </label>
                )}
                {p.id !== me && (
                  <>
                    <button className="big" onClick={() => void run(async () => setShown({ made: await call<Code>("POST", `/people/${p.id}/pairings`), name: p.name }))}>
                      {t("people.code")}
                    </button>
                    <DeletePerson
                      name={p.name}
                      help={t("people.deleteHelp", { name: p.name })}
                      action={t("people.delete", { name: p.name })}
                      onDelete={() => run(() => call("DELETE", `/people/${p.id}`, { name: p.name }))}
                    />
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      {shown && <ShownCode key={shown.made.code} made={shown.made} name={shown.name} />}
      <form
        className="add"
        onSubmit={(e) =>
          submit(e, async () => {
            const made = await call<Code & { name: string }>("POST", "/people", { name, ...(into && { group_id: into }) });
            setShown({ made, name: made.name });
            setName("");
          })
        }
      >
        <input aria-label={t("people.name")} placeholder={t("people.name")} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <button disabled={name.trim() === ""}>
          <Icon name="plus" size={20} />
          {t("people.add")}
        </button>
      </form>
      {groups.length > 1 && (
        <label className="field">
          {t("people.into")}
          <select value={into || groups[0]!.id} onChange={(e) => setInto(e.target.value)}>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {nameOf(g)}
              </option>
            ))}
          </select>
        </label>
      )}

      <h2 {...at("groups")}>{t("people.groups")}</h2>
      <p className="muted">{t("people.groupsHelp")}</p>
      <div className="rows">
        {groups.map((g) => (
          <div key={g.id}>
            <button className="row person" aria-expanded={open === g.id} onClick={() => toggle(g.id)}>
              <span className="grow">
                <b>{nameOf(g)}</b>
                <small>{people.filter((p) => p.group_ids.includes(g.id)).map((p) => p.name).join(", ") || t("people.empty")}</small>
              </span>
              <Icon name="next" size={20} />
            </button>
            {open === g.id && (
              <div className="person-more">
                <label className="field">
                  {t("people.coach")}
                  <select value={g.coach_id ?? ""} onChange={(e) => void run(() => call("PATCH", `/groups/${g.id}`, { coach_id: e.target.value || null }))}>
                    <option value="">{t("people.noCoach")}</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  {t("people.groupName")}
                  <input
                    key={g.name}
                    maxLength={60}
                    defaultValue={nameOf(g)}
                    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                    onBlur={(e) => {
                      const next = e.target.value.trim();
                      if (next && next !== nameOf(g)) void run(() => call("PATCH", `/groups/${g.id}`, { name: next }));
                    }}
                  />
                </label>
                {groups.length > 1 && !people.some((p) => p.group_ids.includes(g.id)) && (
                  <button className="big danger" onClick={async () => {
                    if (await ask({ text: t("people.deleteGroupConfirm", { name: nameOf(g) }), action: t("people.deleteGroup"), danger: true })) void run(() => call("DELETE", `/groups/${g.id}`));
                  }}>
                    {t("people.deleteGroup")}
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      <form
        className="add"
        onSubmit={(e) =>
          submit(e, async () => {
            await call("POST", "/groups", { name: group });
            setGroup("");
          })
        }
      >
        <input aria-label={t("people.newGroup")} placeholder={t("people.newGroup")} maxLength={60} value={group} onChange={(e) => setGroup(e.target.value)} />
        <button disabled={group.trim() === ""}>
          <Icon name="plus" size={20} />
          {t("people.add")}
        </button>
      </form>
    </>
  );
}
