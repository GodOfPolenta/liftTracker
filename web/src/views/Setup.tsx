// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { ApiFailure } from "../lib/api";
import { host } from "../lib/host";
import { signIn } from "../lib/store";
import { Icon, useT } from "../ui";

export function Setup() {
  const t = useT();
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn(token.trim());
    } catch (e) {
      setError(e instanceof ApiFailure && e.status === 401 ? t("setup.wrong") : t("setup.offline"));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    // Inside the Android app the token is already configured there.
    const known = host()?.token?.();
    if (known) signIn(known).catch(() => undefined);
  }, []);
  return (
    <main className="setup">
      <h1>{t("app.name")}</h1>
      <h2>{t("setup.title")}</h2>
      <p className="muted">{t("setup.help")}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void connect();
        }}
      >
        <input
          type="password"
          autoComplete="off"
          aria-label={t("setup.token")}
          placeholder="lt_…"
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
        <button className="primary" disabled={busy || token.trim() === ""}>
          {t("setup.connect")}
        </button>
      </form>
      {host()?.settingsOpen && (
        <button className="banner" onClick={() => host()?.settingsOpen?.()}>
          {t("more.app")}
          <Icon name="next" size={20} />
        </button>
      )}
      {error && <p className="error">{error}</p>}
    </main>
  );
}
