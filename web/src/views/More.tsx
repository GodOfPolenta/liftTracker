// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect } from "react";
import { figureModel } from "../lib/art";
import { chooseGym, isMine } from "../lib/gyms";
import { host } from "../lib/host";
import { nowIso } from "../lib/ids";
import { LOCAL_BUILD, SERVER } from "../lib/local";
import type { MessageKey } from "../lib/messages";
import { ask } from "../lib/question";
import { nameLocale } from "../lib/search";
import { save, signOut, sync } from "../lib/store";
import fontLicence from "../assets/fonts/barlow-OFL.txt?raw";
import type { AnimationGear, AnimationStyle, FigureModel, Profile } from "../lib/types";
import { DEFAULT_REST_S } from "../lib/workout";
import { AnimationsCard } from "./Animations";
import { BackupCard } from "./Backup";
import { ImportHistory } from "./ImportHistory";
import { MyData } from "./MyData";
import { useStats } from "./Progress";
import { Icon, navigate, NumberField, Page, useLocale, useStore, useT } from "../ui";
import { countOf, useFeedback } from "./Feedback";

const DEMO = import.meta.env.MODE === "demo";
/** The demo and the app without a server have no devices to connect, no groups and nothing to import. */
/** Opened from its own icon, or inside the phone app: nothing left to install. */
const INSTALLED = matchMedia("(display-mode: standalone)").matches;

/** Changes some choices of the profile. */
export function useProfile(): [Profile, (patch: Partial<Profile>) => void] {
  const { profile } = useStore();
  return [profile, (patch) => save("profile", { ...profile, ...patch, updated_at: nowIso() })];
}

function useSyncText(): string {
  const { sync: now, pending, failed } = useStore();
  const t = useT();
  return [
    t(`sync.${now.status}`, { message: now.message ?? "" }),
    ...(pending.size > 0 ? [t("sync.pending", { n: pending.size })] : []),
    ...(failed.size > 0 ? [t("sync.failed", { n: failed.size })] : []),
  ].join(" · ");
}

/** The settings, one line per subject: each opens its own page. */
export function More() {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const { profile } = state;
  const syncText = useSyncText();
  const trouble = state.sync.status === "error" || state.sync.status === "unauthorized" || state.failed.size > 0;
  const gym = profile.default_gym_id ? state.gyms.get(profile.default_gym_id) : undefined;
  const rest = t("more.restIs", { n: profile.default_rest_s ?? DEFAULT_REST_S });
  const openHost = host()?.settingsOpen ? () => host()?.settingsOpen?.() : null;
  const openServer = LOCAL_BUILD && host()?.serverOpen ? () => host()?.serverOpen?.() : null;
  const { data: feedback, failed: noFeedback } = useFeedback(SERVER);
  // In its place from the start: a row that comes with the answer would push the others down under a finger.
  const reads = SERVER && (state.me?.role === "admin" || feedback !== null);
  const toRead = feedback ? countOf(feedback) : 0;
  const said = feedback ? (toRead > 0 ? t("said.count", { n: toRead }) : t("said.none")) : noFeedback ? t("said.offline") : "\u00a0";
  const row = (title: MessageKey, about: string, open: () => void, wrong = false) => (
    <button key={title} className="row" onClick={open}>
      <span className="grow">
        <b>{t(title)}</b>
        <small className={wrong ? "error" : undefined}>{about}</small>
      </span>
      <Icon name="next" size={20} />
    </button>
  );
  return (
    <Page title={t("more.title")} back="/" narrow>
      <p className="muted">{LOCAL_BUILD ? t("local.note") : t("more.user", { name: state.me?.name ?? "" })}</p>
      <div className="rows">
        {row("more.training", gym && !gym.deleted_at ? `${gym.name} · ${rest}` : rest, () => navigate("/more/training"))}
        {row("more.look", `${locale === "it" ? "Italiano" : "English"} · ${t(`more.units.${profile.unit_system ?? "metric"}`)}`, () => navigate("/more/look"))}
        {openServer && row("local.connect", t("local.connectHelp"), openServer)}
        {openHost && row("more.app", t("more.appHelp"), openHost)}
        {SERVER && row("devices.title", t("devices.help"), () => navigate("/more/devices"))}
        {SERVER && row("groups.title", t("groups.help"), () => navigate("/more/groups"))}
        {!LOCAL_BUILD && row("assistant.title", t("assistant.about"), () => navigate("/more/assistant"))}
        {reads && row("said.title", said, () => navigate("/more/feedback"))}
        {row("more.data", trouble ? syncText : t(LOCAL_BUILD ? "more.dataLocal" : DEMO ? "more.sync" : "more.dataHelp"), () => navigate("/more/data"), trouble)}
        {row("about.title", t("about.help"), () => navigate("/more/about"))}
      </div>
      {!DEMO && !INSTALLED && !host() && <p className="muted">{t("more.install")}</p>}
      {!LOCAL_BUILD && (
        <button
          className="link danger"
          onClick={async () => {
            if (await ask({ text: t("more.signOutConfirm"), action: t("more.signOut"), danger: true })) void signOut();
          }}
        >
          {t("more.signOut")}
        </button>
      )}
    </Page>
  );
}

/** Where one trains, and how long one rests. */
export function Training() {
  const state = useStore();
  const t = useT();
  const [, setProfile] = useProfile();
  const gyms = [...state.gyms.values()].filter((g) => !g.deleted_at);
  const used = state.profile.default_gym_id;
  return (
    <Page title={t("more.training")} back="/more" narrow>
      <h2>{t("more.gym")}</h2>
      <div className="rows">
      {gyms.map((g) => (
        <div key={g.id} className="row-with">
          <button className="row" onClick={() => navigate(`/more/gym/${g.id}`)}>
            <span className="grow">
              <b>{g.name}</b>
              {g.id === used && <small className="in-use"><Icon name="check" size={16} />{t("gym.inUse")}</small>}
              {!isMine(g, state.me?.id) && <small>{t("gym.others")}</small>}
            </span>
            {g.id === used && <Icon name="next" size={20} />}
          </button>
          {g.id !== used && <button aria-label={`${t("gym.use")}: ${g.name}`} onClick={() => chooseGym(g.id)}>{t("gym.use")}</button>}
        </div>
      ))}
      </div>
      {gyms.length > 1 && <p className="muted">{t("gym.useHelp")}</p>}
      <button className="link" onClick={() => navigate("/more/gym")}>
        <Icon name="plus" size={20} />
        {t("gym.new")}
      </button>
      {SERVER && <button className="link" onClick={() => navigate("/more/gym-code")}>
        {t("gym.have")}
        <Icon name="next" size={20} />
      </button>}

      <h2>{t("more.workout")}</h2>
      <label className="field">
        {t("more.defaultRest")}
        <NumberField
          integer
          label={t("more.defaultRest")}
          value={state.profile.default_rest_s ?? DEFAULT_REST_S}
          onChange={(v) => v !== null && setProfile({ default_rest_s: v })}
        />
      </label>
    </Page>
  );
}

/** Words, units and pictures. */
export function Look() {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const [, setProfile] = useProfile();
  // Asked to the server each time: an update may have brought a second style.
  const styles = useStats<{ animation_styles?: AnimationStyle[] }>("/api/v1/me").data?.animation_styles ?? [];
  return (
    <Page title={t("more.look")} back="/more" narrow>
      <label className="field">
        {t("more.language")}
        <select value={locale} onChange={(e) => setProfile({ locale: e.target.value as "it" | "en" })}>
          <option value="it">Italiano</option>
          <option value="en">English</option>
        </select>
      </label>
      <label className="field">
        {t("more.exerciseNames")}
        <select value={nameLocale(state.profile, locale)} onChange={(e) => setProfile({ exercise_names: e.target.value as "it" | "en" })}>
          <option value="it">Italiano</option>
          <option value="en">English</option>
        </select>
      </label>
      <label className="field">
        {t("more.units")}
        <select value={state.profile.unit_system ?? "metric"} onChange={(e) => setProfile({ unit_system: e.target.value as "metric" | "imperial" })}>
          <option value="metric">{t("more.units.metric")}</option>
          <option value="imperial">{t("more.units.imperial")}</option>
        </select>
      </label>
      {styles.length > 1 && (
        <label className="field">
          {t("more.animations")}
          <select value={state.profile.animation_style ?? styles[0]} onChange={(e) => setProfile({ animation_style: e.target.value as AnimationStyle })}>
            {styles.map((s) => (
              <option key={s} value={s}>
                {t(`more.animations.${s}`)}
              </option>
            ))}
          </select>
        </label>
      )}
      {styles.length > 0 && (
        <label className="field">
          {t("more.gear")}
          <select value={state.profile.animation_gear ?? "home"} onChange={(e) => setProfile({ animation_gear: e.target.value as AnimationGear })}>
            <option value="gym">{t("more.gear.gym")}</option>
            <option value="home">{t("more.gear.home")}</option>
          </select>
        </label>
      )}
      <label className="field">
        {t("more.figure")}
        <select value={state.profile.figure_style ?? "3d"} onChange={(e) => setProfile({ figure_style: e.target.value as AnimationStyle })}>
          <option value="3d">{t("more.figure.3d")}</option>
          <option value="drawn">{t("more.figure.drawn")}</option>
        </select>
      </label>
      <label className="field">
        {t("more.model")}
        <select value={figureModel(state.profile)} onChange={(e) => setProfile({ figure_model: e.target.value as FigureModel })}>
          <option value="man">{t("more.model.man")}</option>
          <option value="woman">{t("more.model.woman")}</option>
        </select>
      </label>
    </Page>
  );
}

/** What the app is made of. The licence opens in the page: inside a phone app a page of its own has no way back. */
export function About() {
  const t = useT();
  return (
    <Page title={t("about.title")} back="/more" narrow>
      <p>{t("about.version", { n: import.meta.env.VITE_VERSION })}</p>
      <p>
        <a href="https://github.com/PolentaLabs/liftTracker" target="_blank" rel="noreferrer">
          {t("about.source")}
        </a>
      </p>
      <p>{t("about.data")}</p>
      <details>
        <summary>{t("about.font")}</summary>
        <p className="pre" lang="en">{fontLicence}</p>
      </details>
    </Page>
  );
}

/** What is kept and where: sending, importing, taking away, copies. `at` "import" opens the page at that section. */
export function Data(props: { at?: string }) {
  const state = useStore();
  const t = useT();
  const { status } = state.sync;
  const syncText = useSyncText();
  const role = useStats<{ role?: string }>("/api/v1/me").data?.role;
  useEffect(() => {
    if (props.at === "import") document.getElementById("import")?.scrollIntoView();
  }, [props.at]);
  return (
    <Page title={t("more.data")} back="/more" narrow>
      {!LOCAL_BUILD && (
        <>
          <h2>{t("more.sync")}</h2>
          <p className={status === "error" || status === "unauthorized" ? "error" : "muted"}>
            {syncText}
          </p>
          {[...state.failed].map(([key, message]) => (
            <p key={key} className="error">
              {key}: {message}
            </p>
          ))}
          <button onClick={() => void sync()}>{t("more.syncNow")}</button>
        </>
      )}
      {SERVER && <ImportHistory />}
      {SERVER && <MyData role={role} />}
      {!DEMO && <BackupCard />}
      {LOCAL_BUILD && <AnimationsCard />}
    </Page>
  );
}
