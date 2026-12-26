// SPDX-License-Identifier: AGPL-3.0-or-later
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { host } from "../lib/host";
import { day } from "../lib/format";
import type { MessageKey } from "../lib/messages";
import { appLink, onlyHere, pairAddress, platformOf } from "../lib/pairing";
import { qrCode, qrPath } from "../lib/qr";
import { ask } from "../lib/question";
import { getState, signOut } from "../lib/store";
import { DeletePerson } from "./MyData";
import { Icon, Page, useLocale, useNow, useStore, useT } from "../ui";

interface Device {
  id: string;
  label: string;
  actor: "user" | "ai";
  last_used_at: string | null;
  current: boolean;
}
interface Person {
  id: string;
  name: string;
  devices: number;
}
interface Code {
  code: string;
  expires_at: string;
}

function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  return request<T>(getState().token ?? "", method, `/api/v1${path}`, body).then((r) => r.body);
}

function QrCode(props: { text: string }) {
  const t = useT();
  const [path, size] = useMemo(() => {
    const modules = qrCode(props.text);
    return [qrPath(modules), modules.length + 8] as const;
  }, [props.text]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t("devices.qr")} shapeRendering="crispEdges">
      <path d={path} />
    </svg>
  );
}

/** A code to scan or to type on the device to connect, until it is over. */
function ShownCode(props: { made: Code; name?: string }) {
  const t = useT();
  const { code, expires_at } = props.made;
  const left = Math.ceil((Date.parse(expires_at) - useNow()) / 60_000);
  const here = platformOf(navigator.userAgent, navigator.maxTouchPoints) === "android" && !host() && !props.name;
  if (left <= 0) return <p className="muted">{t("devices.over")}</p>;
  return (
    <section className="pairing">
      <p>{props.name ? t("devices.scanPerson", { name: props.name }) : t("devices.scan")}</p>
      <QrCode text={pairAddress(location.origin, code)} />
      <p className="muted">{t("devices.orType", { address: location.origin })}</p>
      <p className="code">{code}</p>
      <p className="muted">{left > 60 ? t("devices.hours", { n: Math.ceil(left / 60) }) : t("devices.minutes", { n: left })}</p>
      {onlyHere(location.hostname) && <p className="error">{t("devices.onlyHere")}</p>}
      {here && <button onClick={() => location.assign(appLink(location.origin, code))}>{t("pair.openApp")}</button>}
    </section>
  );
}

export function Devices() {
  const t = useT();
  const locale = useLocale();
  const state = useStore();
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [people, setPeople] = useState<Person[] | null>(null);
  /** The code on show, and for whom: a person's name, or nobody for this person's own devices. */
  const [shown, setShown] = useState<{ made: Code; name?: string } | null>(null);
  const [name, setName] = useState("");
  /** The person whose actions are on show. */
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);

  const read = useCallback(async () => {
    try {
      setDevices((await call<{ devices: Device[] }>("GET", "/devices")).devices);
      const me = await call<{ role?: string }>("GET", "/me");
      if (me.role === "admin") setPeople((await call<{ people: Person[] }>("GET", "/people")).people);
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
  const disconnect = async (d: Device) => {
    if (d.current) {
      if (await ask({ text: t("more.signOutConfirm"), action: t("more.signOut"), danger: true })) {
        await run(() => call("DELETE", `/devices/${d.id}`));
        await signOut();
      }
    } else if (await ask({ text: t("devices.disconnectConfirm", { name: d.label }), action: t("devices.disconnect"), danger: true })) {
      await run(() => call("DELETE", `/devices/${d.id}`));
    }
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const made = await call<Code & { name: string }>("POST", "/people", { name });
      setShown({ made, name: made.name });
      setName("");
    });
  };

  return (
    <Page title={t("devices.title")} back="/more" narrow>
      {error && <p className="error" role="alert">{t(error)}</p>}
      <button className="primary big" onClick={() => void run(async () => setShown({ made: await call<Code>("POST", "/pairings") }))}>
        {t("devices.connect")}
      </button>
      {shown && !shown.name && <ShownCode made={shown.made} />}
      <div className="rows">
        {(devices ?? []).map((d) => (
          <div key={d.id} className="row person">
            <span className="grow">
              <b>{d.label}</b>
              <small>
                {d.current ? t("devices.this") : d.last_used_at ? t("devices.used", { day: day(d.last_used_at, locale) }) : t("devices.never")}
                {d.actor === "ai" && ` · ${t("devices.assistant")}`}
              </small>
            </span>
            <button className="text danger" onClick={() => void disconnect(d)}>
              {t("devices.disconnect")}
            </button>
          </div>
        ))}
      </div>
      {people && (
        <>
          <h2>{t("people.title")}</h2>
          <p className="muted">{t("people.help")}</p>
          <div className="rows">
            {people
              .filter((p) => p.id !== state.me?.id)
              .map((p) => (
                <div key={p.id}>
                  <button className="row person" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>
                    <span className="grow">
                      <b>{p.name}</b>
                      <small>{p.devices === 1 ? t("people.oneDevice") : t("people.devices", { n: p.devices })}</small>
                    </span>
                    <Icon name="next" size={20} />
                  </button>
                  {open === p.id && (
                    <div className="person-more">
                      <button onClick={() => void run(async () => setShown({ made: await call<Code>("POST", `/people/${p.id}/pairings`), name: p.name }))}>
                        {t("people.code")}
                      </button>
                      <DeletePerson
                        name={p.name}
                        help={t("people.deleteHelp", { name: p.name })}
                        action={t("people.delete", { name: p.name })}
                        onDelete={() => run(() => call("DELETE", `/people/${p.id}`, { name: p.name }))}
                      />
                    </div>
                  )}
                </div>
              ))}
          </div>
          {shown?.name && <ShownCode key={shown.made.code} made={shown.made} name={shown.name} />}
          <form className="add" onSubmit={add}>
            <input aria-label={t("people.name")} placeholder={t("people.name")} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            <button disabled={name.trim() === ""}>
              <Icon name="plus" size={20} />
              {t("people.add")}
            </button>
          </form>
        </>
      )}
    </Page>
  );
}
