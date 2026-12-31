// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { host, settingsSubjects } from "../lib/host";
import { day } from "../lib/format";
import type { MessageKey } from "../lib/messages";
import { appLink, garminLine, onlyHere, pairAddress, platformOf } from "../lib/pairing";
import { type Level, qrCode, qrPath } from "../lib/qr";
import { ask } from "../lib/question";
import { at } from "../lib/settings";
import { getState, signOut } from "../lib/store";
import { garminThroughServer } from "../lib/watch-link";
import { Copyable } from "./Assistant";
import { Icon, Page, useLocale, useNow, useT } from "../ui";

interface Device {
  id: string;
  label: string;
  actor: "user" | "ai" | "watch";
  last_used_at: string | null;
  current: boolean;
}
export interface Code {
  code: string;
  expires_at: string;
}

function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  return request<T>(getState().token ?? "", method, `/api/v1${path}`, body).then((r) => r.body);
}

export function QrCode(props: { text: string; label: string; digits?: string; level?: Level }) {
  const [path, size] = useMemo(() => {
    const modules = qrCode(props.text, props.digits, props.level);
    return [qrPath(modules), modules.length + 8] as const;
  }, [props.text, props.digits, props.level]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={props.label} shapeRendering="crispEdges">
      <path d={path} />
    </svg>
  );
}

/** A code to scan or to type on the device to connect, until it is over. */
export function ShownCode(props: { made: Code; name?: string }) {
  const t = useT();
  const { code, expires_at } = props.made;
  const left = Math.ceil((Date.parse(expires_at) - useNow()) / 60_000);
  const platform = platformOf(navigator.userAgent, navigator.maxTouchPoints);
  const here = platform !== "other" && !host() && !props.name;
  if (left <= 0) return <p className="muted">{t("devices.over")}</p>;
  return (
    <section className="pairing">
      <p>{props.name ? t("devices.scanPerson", { name: props.name }) : t("devices.scan")}</p>
      <QrCode text={pairAddress(location.origin, code)} label={t("devices.qr")} />
      <p className="muted">{t("devices.orType", { address: location.origin })}</p>
      <p className="code">{code}</p>
      {props.name && (
        <>
          <p className="muted">{t("devices.sendLink")}</p>
          <Copyable label={t("devices.link")} copy="devices.copyLink" text={pairAddress(location.origin, code)} />
        </>
      )}
      <p className="muted">{left > 60 ? t("devices.hours", { n: Math.ceil(left / 60) }) : t("devices.minutes", { n: left })}</p>
      {onlyHere(location.hostname) && <p className="error">{t("devices.onlyHere")}</p>}
      {here && <button onClick={() => location.assign(appLink(platform, location.origin, code))}>{t("pair.openApp")}</button>}
    </section>
  );
}

/** What to do to connect a Garmin watch, with the line to paste (docs/garmin.md, "Connecting"). */
function GarminSteps(props: { made: Code; done: boolean }) {
  const t = useT();
  const { code, expires_at } = props.made;
  const left = Math.ceil((Date.parse(expires_at) - useNow()) / 60_000);
  if (props.done) {
    return (
      <p className="panel" role="status">
        <b>{t("garmin.done")}</b>
      </p>
    );
  }
  if (left <= 0) return <p className="muted">{t("devices.over")}</p>;
  return (
    <section className="panel">
      <b>{t("garmin.steps")}</b>
      <ol>
        <li>{t("garmin.copyHere")}</li>
        <li>{t("garmin.onWatch")}</li>
        <li>{t("garmin.paste")}</li>
      </ol>
      <Copyable label={t("garmin.line")} copy="garmin.copy" text={garminLine(location.origin, code)} primary />
      <p className="muted">{t("devices.minutes", { n: left })}</p>
    </section>
  );
}

export function Devices() {
  const t = useT();
  const locale = useLocale();
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [shown, setShown] = useState<Code | null>(null);
  const [garmin, setGarmin] = useState<Code | "insecure" | null>(null);
  /** The ones there before a watch was being connected. */
  const [known, setKnown] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<MessageKey | null>(null);

  const read = useCallback(async () => {
    try {
      setDevices((await call<{ devices: Device[] }>("GET", "/devices")).devices);
    } catch (e) {
      setError(e instanceof ApiFailure && e.status === null ? "setup.offline" : "setup.failed");
    }
  }, []);
  useEffect(() => void read(), [read]);
  // The device just connected appears by itself.
  useEffect(() => {
    if (!shown && !garmin) return;
    const id = setInterval(() => void read(), 5000);
    return () => clearInterval(id);
  }, [shown, garmin, read]);

  const run = async (what: () => Promise<unknown>) => {
    setError(null);
    try {
      await what();
      await read();
    } catch (e) {
      setError(e instanceof ApiFailure && e.status === null ? "setup.offline" : "setup.failed");
    }
  };
  /** A code works in one place: asking for a new one takes the other away. */
  const connect = (show: (made: Code) => void) =>
    run(async () => {
      const made = await call<Code>("POST", "/pairings");
      setShown(null);
      setGarmin(null);
      setKnown(new Set(devices?.map((d) => d.id)));
      show(made);
    });
  const disconnect = async (d: Device) => {
    if (d.current) {
      if (await ask({ text: t("more.signOutConfirm"), action: t("more.signOut"), danger: true })) {
        await run(() => call("DELETE", `/devices/${d.id}`));
        await signOut();
      }
    } else if (await ask({ text: t(d.actor === "ai" ? "devices.assistantConfirm" : d.actor === "watch" ? "garmin.disconnectConfirm" : "devices.disconnectConfirm", { name: d.label }), action: t("devices.disconnect"), danger: true })) {
      await run(() => call("DELETE", `/devices/${d.id}`));
    }
  };
  return (
    <Page title={t("devices.title")} back="/more" narrow>
      {error && <p className="error" role="alert">{t(error)}</p>}
      <button {...at("connectDevice")} tabIndex={0} className={garmin ? "big" : "primary big"} onClick={() => void connect(setShown)}>
        {t("devices.connect")}
      </button>
      {shown && <ShownCode key={shown.code} made={shown} />}
      {garminThroughServer() && (
        <button {...at("garmin")} tabIndex={0} onClick={() => (location.protocol === "https:" ? void connect(setGarmin) : setGarmin("insecure"))}>
          {t("garmin.title")}
        </button>
      )}
      {garmin === "insecure" ? <p className="error">{t("garmin.https")}</p> : garmin && <GarminSteps key={garmin.code} made={garmin} done={(devices ?? []).some((d) => d.actor === "watch" && !known.has(d.id))} />}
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
            <button className="danger" onClick={() => void disconnect(d)}>
              {t("devices.disconnect")}
            </button>
          </div>
        ))}
      </div>
      {host()?.serverOpen && settingsSubjects().size > 0 && (
        <div {...at("address")} className="rows">
          <button className="row" onClick={() => host()?.serverOpen?.()}>
            <span className="grow">
              <b>{t("devices.address")}</b>
              <small>{location.host}</small>
            </span>
            <Icon name="next" size={20} />
          </button>
        </div>
      )}
    </Page>
  );
}
