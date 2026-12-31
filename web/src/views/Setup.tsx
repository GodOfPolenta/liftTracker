// SPDX-License-Identifier: AGPL-3.0-or-later
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { ApiFailure } from "../lib/api";
import { host } from "../lib/host";
import { LOCAL_BUILD } from "../lib/local";
import type { MessageKey } from "../lib/messages";
import { appLink, isToken, platformOf } from "../lib/pairing";
import { addKept, claimCode, createFirst, followHost, type SetupState, setupState, signIn, startLocal } from "../lib/store";
import { ask } from "../lib/question";
import { keptCopy } from "../local/copy";
import { openServer } from "../local/hand";
import { Icon, navigate, useLocale, useStore, useT } from "../ui";
import { BackupPicker } from "./Backup";

const WHY: Record<string, MessageKey> = {
  wrong_code: "setup.wrongCode",
  wrong_setup_code: "setup.wrongSetupCode",
  too_many_attempts: "setup.tooMany",
  already_set_up: "setup.already",
  unauthorized: "setup.wrong",
  offline: "setup.offline",
};

/** Runs what connects this device, one press at a time, and keeps what went wrong. */
function useConnect() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const run = async (connect: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await connect();
      return true;
    } catch (e) {
      setError((e instanceof ApiFailure && WHY[e.code]) || "setup.failed");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function Frame(props: { title: string; help?: string; error: MessageKey | null; children: ReactNode }) {
  const t = useT();
  return (
    <main className="setup">
      <h1>{t("app.name")}</h1>
      <h2>{props.title}</h2>
      {props.help && <p className="muted">{props.help}</p>}
      {props.children}
      {props.error && <p className="error" role="alert">{t(props.error)}</p>}
    </main>
  );
}

/** The first page of the app without a server (docs/local-mode.md, "First start"). */
export function Begin() {
  const t = useT();
  const locale = useLocale();
  const [name, setName] = useState("");
  const { busy, error, run } = useConnect();
  const installed = matchMedia("(display-mode: standalone)").matches;
  const [copy] = useState(keptCopy);
  const came = /^#\/(routine|join)\//.exec(location.hash)?.[1];
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if ((copy ?? keptCopy()) && !(await ask({ text: t("local.copyDrop"), action: t("setup.begin"), danger: true }))) return;
    if (!(await run(() => startLocal(name.trim())))) return;
    host()?.copyKeep?.("");
    // Whoever came for a routine or a gym finds it again.
    if (!came) navigate("/welcome", { replace: true });
  };
  return (
    <Frame title={t("setup.first")} help={t("local.help")} error={error}>
      {came && <p className="panel">{t(came === "join" ? "open.afterGym" : "open.after")}</p>}
      {!installed && !host() && platformOf(navigator.userAgent, navigator.maxTouchPoints) === "ios" && <p className="panel">{t("local.ios")}</p>}
      {copy && (
        <div className="panel">
          <p>{t("local.copy", { workouts: copy.workouts.length, routines: copy.routines.length, day: new Date(copy.created_at).toLocaleDateString(locale) })}</p>
          <button
            className="primary big"
            disabled={busy}
            onClick={() => void run(() => startLocal(copy.name, copy, true)).then((done) => done && navigate("/", { replace: true }))}
          >
            {t("local.copyTake")}
          </button>
        </div>
      )}
      <form onSubmit={(e) => void submit(e)}>
        <label className="field">
          {t("local.name")}
          <input autoComplete="given-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button className={copy ? "big" : "primary big"} disabled={busy}>
          {t("setup.begin")}
        </button>
      </form>
      <BackupPicker
        onChosen={async (backup) => {
          await startLocal(name.trim(), backup);
          // Both: of the same document the newer stays.
          const kept = copy ?? keptCopy();
          if (kept) await addKept(kept);
          navigate("/", { replace: true });
        }}
      />
      {host()?.serverOpen ? (
        <button className="banner" onClick={openServer}>
          {t("local.connect")}
          <Icon name="next" size={20} />
        </button>
      ) : <p className="muted">{t("local.server")}</p>}
    </Frame>
  );
}

/** The data may well be there: nothing to begin, only to try again. */
export function Unreadable() {
  const t = useT();
  return (
    <Frame title={t("local.unreadable")} help={t("local.unreadableHelp")} error={null}>
      <button className="primary big" onClick={() => location.reload()}>
        {t("setup.retry")}
      </button>
    </Frame>
  );
}

/** Two pages open together would write over each other, and there is no server to put it right. */
export function OpenElsewhere(props: { onHere: () => void }) {
  const t = useT();
  return (
    <Frame title={t("local.elsewhere")} help={t("local.elsewhereHelp")} error={null}>
      <button className="primary big" onClick={props.onHere}>
        {t("local.here")}
      </button>
    </Frame>
  );
}

/** The first page of a device that is not connected: a new server gets its first person, any other asks for a code. */
export function Setup(props: { forAssistant?: boolean }) {
  const t = useT();
  const [server, setServer] = useState<SetupState | "offline" | null>(null);
  const ask = () => {
    setServer(null);
    // The Android app may be connected already: the page is then the same person.
    followHost(host()?.token?.())
      .then(setupState)
      .then(setServer, () => setServer("offline"));
  };
  useEffect(ask, []);
  if (server === null) return null;
  if (server === "offline") {
    return (
      <Frame title={t("setup.title")} error="setup.offline">
        <button onClick={ask}>{t("setup.retry")}</button>
        <AppSettings />
      </Frame>
    );
  }
  return server.needed ? <First codeRequired={server.code_required} /> : <Connect forAssistant={props.forAssistant} />;
}

function AppSettings() {
  const t = useT();
  if (!host()?.settingsOpen) return null;
  return (
    <button className="banner" onClick={() => host()?.settingsOpen?.()}>
      {t("more.app")}
      <Icon name="next" size={20} />
    </button>
  );
}

function First(props: { codeRequired: boolean }) {
  const t = useT();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const { busy, error, run } = useConnect();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => createFirst(name, props.codeRequired ? code : undefined))) navigate("/welcome", { replace: true });
  };
  return (
    <Frame title={t("setup.first")} help={t("setup.firstHelp")} error={error}>
      <form onSubmit={(e) => void submit(e)}>
        <label className="field">
          {t("setup.name")}
          <input autoComplete="given-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {props.codeRequired && (
          <label className="field">
            {t("setup.setupCode")}
            <input type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
            <small className="muted">{t("setup.setupCodeHelp")}</small>
          </label>
        )}
        <button className="primary big" disabled={busy || name.trim() === "" || (props.codeRequired && code.trim() === "")}>
          {t("setup.begin")}
        </button>
      </form>
    </Frame>
  );
}

function Connect(props: { forAssistant?: boolean }) {
  const t = useT();
  const [code, setCode] = useState("");
  const { busy, error, run } = useConnect();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(() => (isToken(code) ? signIn(code.trim()) : claimCode(code)));
  };
  return (
    <Frame title={t(props.forAssistant ? "connect.firstTitle" : "setup.title")} help={t(props.forAssistant ? "connect.first" : "setup.help")} error={error}>
      <form onSubmit={submit}>
        <input
          className="code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-label={t("setup.code")}
          placeholder="ABCD-EFGH"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <button className="primary big" disabled={busy || code.trim() === ""}>
          {t(props.forAssistant ? "connect.enter" : "setup.connect")}
        </button>
      </form>
      <AppSettings />
    </Frame>
  );
}

/** Opened by the QR code. It asks before it uses the code, which works only once and may be meant for the app. */
export function Pair(props: { code: string; connected: boolean }) {
  const t = useT();
  const me = useStore().me;
  const { busy, error, run } = useConnect();
  const platform = platformOf(navigator.userAgent, navigator.maxTouchPoints);
  const inApp = host() !== undefined;
  const installed = matchMedia("(display-mode: standalone)").matches;
  const app = platform !== "other" && !inApp && !installed;
  const here = async () => {
    if (await run(() => claimCode(props.code))) navigate("/", { replace: true });
  };
  return (
    <Frame
      title={t(props.connected ? "pair.already" : "pair.title", { name: me?.name ?? "" })}
      help={app ? t(platform === "android" ? "pair.androidHelp" : "pair.iosHelp") : undefined}
      error={error}
    >
      {app && (
        <button className="primary big" onClick={() => location.assign(appLink(platform, location.origin, props.code))}>
          {t("pair.openApp")}
        </button>
      )}
      {app && platform === "ios" && <p className="muted">{t("pair.iosType", { server: location.origin, code: props.code })}</p>}
      {props.connected ? (
        <button className={app ? "big" : "primary big"} onClick={() => navigate("/", { replace: true })}>
          {t("pair.goOn")}
        </button>
      ) : (
        <button className={app ? "big" : "primary big"} disabled={busy} onClick={() => void here()}>
          {t(app ? "pair.useBrowser" : "pair.connect")}
        </button>
      )}
      {app && platform === "ios" && !props.connected && <p className="muted">{t("pair.iosHome", { code: props.code })}</p>}
    </Frame>
  );
}

/** After the first person is created: what is worth doing next, none of it needed to start. */
export function Welcome() {
  const t = useT();
  const me = useStore().me;
  const all = [
    ["/more/devices", "welcome.phone", "welcome.phoneHelp"],
    ["/more/gym", "welcome.gym", "welcome.gymHelp"],
    ["/routines", "welcome.routine", "welcome.routineHelp"],
    ["/more/import", "welcome.import", "welcome.importHelp"],
  ] as const;
  const onPhone = platformOf(navigator.userAgent, navigator.maxTouchPoints) !== "other";
  const steps = all.filter(([path]) => (path === "/more/devices" ? !onPhone && !LOCAL_BUILD : path !== "/more/import" || !LOCAL_BUILD));
  // The page of a tab opens that tab: left under the first one, this page would come back at every tap there.
  const open = (path: string) => navigate(path, { replace: path === "/routines" });
  return (
    <main className="setup">
      <header className="welcome">
        <h1>{t("app.name")}</h1>
        <h2>{me?.name ? t("welcome.title", { name: me.name }) : t("welcome.ready")}</h2>
        <p className="muted">{t("welcome.help")}</p>
      </header>
      <div className="rows">
        {steps.map(([path, title, help]) => (
          <button key={path} className="row" onClick={() => open(path)}>
            <span className="grow">
              <b>{t(title)}</b>
              <small>{t(help)}</small>
            </span>
            <Icon name="next" size={20} />
          </button>
        ))}
      </div>
      <button className="primary big" onClick={() => navigate("/", { replace: true })}>
        {t("welcome.go")}
      </button>
    </main>
  );
}
