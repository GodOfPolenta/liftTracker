// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";
import { figureModel } from "../lib/art";
import { chooseGym, isMine } from "../lib/gyms";
import { host, settingsSubjects } from "../lib/host";
import { nowIso } from "../lib/ids";
import { LOCAL_BUILD, SERVER } from "../lib/local";
import { canLeave, phoneWaits } from "../lib/phone";
import { ask } from "../lib/question";
import { nameLocale } from "../lib/search";
import { at, type Found, GROUPS, type PageId, PAGES, searchSettings, shown, type Who } from "../lib/settings";
import { save, signOut, sync } from "../lib/store";
import fontLicence from "../assets/fonts/barlow-OFL.txt?raw";
import type { AnimationGear, AnimationStyle, FigureModel, Profile } from "../lib/types";
import { garminThroughServer } from "../lib/watch-link";
import { DEFAULT_REST_S } from "../lib/workout";
import { openServer } from "../local/hand";
import { AnimationsCard } from "./Animations";
import { BackupCard } from "./Backup";
import { Leave, UploadPhone } from "./Leave";
import { ImportHistory } from "./ImportHistory";
import { MyData } from "./MyData";
import { useStats } from "./Progress";
import { closesOnEnter, Icon, Lines, navigate, NumberField, Page, showSetting, useFind, useLocale, useStore, useT } from "../ui";
import { countOf, useFeedback } from "./Feedback";

const DEMO = import.meta.env.MODE === "demo";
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

function useWho(readable: boolean): Who {
  const { me } = useStore();
  // What this device knows of the role is from the day it signed in.
  const now = useStats<{ role?: string; animation_styles?: AnimationStyle[] }>("/api/v1/me").data;
  const admin = SERVER && (now?.role ?? me?.role) === "admin";
  // Read once: the answer is always the same for a version of the app.
  const [app] = useState(settingsSubjects);
  const around = host();
  return {
    local: LOCAL_BUILD,
    server: SERVER,
    demo: DEMO,
    admin,
    reads: admin || readable,
    styles: now?.animation_styles?.length ?? 0,
    app,
    oldApp: app.size === 0 && Boolean(around?.settingsOpen),
    serverScreen: Boolean(around?.serverOpen),
    garmin: garminThroughServer(),
    beeps: Boolean(around?.restBeep),
    leaves: canLeave(),
    waits: phoneWaits(),
  };
}

/** Opens what the search or a line of the list leads to. */
function open(found: Pick<Found, "page" | "setting">): void {
  const { path, subject } = PAGES[found.page];
  if (path) navigate(found.setting === "notes" ? "/more/coach" : path, { to: found.setting });
  else if (subject) host()?.settingsShow?.(subject);
  else if (subject === "") host()?.settingsOpen?.();
  else if (found.page === "connect") openServer();
}

function Line(props: { title: string; about: string; wrong?: boolean; onOpen: () => void }) {
  return (
    <button className="row" onClick={props.onOpen}>
      <span className="grow">
        <b>{props.title}</b>
        <small className={props.wrong ? "error" : undefined}>{props.about}</small>
      </span>
      <Icon name="next" size={20} />
    </button>
  );
}

/** The settings: a search, then one line per subject in groups. Each opens its own page. */
export function More() {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const { profile } = state;
  const [find, setFind] = useFind();
  const syncText = useSyncText();
  const trouble = state.sync.status === "error" || state.sync.status === "unauthorized" || state.failed.size > 0;
  const gym = profile.default_gym_id ? state.gyms.get(profile.default_gym_id) : undefined;
  const rest = t("more.restIs", { n: profile.default_rest_s ?? DEFAULT_REST_S });
  const { data: feedback, failed: noFeedback } = useFeedback(SERVER);
  // In its place from the start: a row that comes with the answer would push the others down under a finger.
  const who = useWho(SERVER && feedback !== null);
  const toRead = feedback ? countOf(feedback) : 0;
  const about: Record<PageId, string> = {
    training: gym && !gym.deleted_at ? `${gym.name} · ${rest}` : rest,
    watch: t("more.watchHelp"),
    machines: t("more.machinesHelp"),
    health: t("more.healthHelp"),
    phone: t("more.appHelp"),
    words: `${locale === "it" ? "Italiano" : "English"} · ${t(`more.units.${profile.unit_system ?? "metric"}`)}`,
    pictures: t("more.picturesHelp"),
    friends: t("groups.help"),
    assistant: t("assistant.about"),
    connect: t("local.connectHelp"),
    devices: t("devices.help"),
    data: trouble ? syncText : t(LOCAL_BUILD ? "more.dataLocal" : DEMO ? "more.sync" : "more.dataHelp"),
    people: t("people.serverHelp"),
    feedback: feedback ? (toRead > 0 ? t("said.count", { n: toRead }) : t("said.none")) : noFeedback ? t("said.offline") : "\u00a0",
    vitals: t("more.healthIn"),
    about: t("about.help"),
    disconnect: t("phone.leaveHelp"),
  };
  const found = searchSettings(find, who);
  /** It closes the list itself: the search only leads there. */
  const showLeave = () => {
    setFind("");
    requestAnimationFrame(() => showSetting("disconnect"));
  };
  return (
    <Page title={t("more.title")} back="/" narrow>
      <input
        type="search"
        value={find}
        placeholder={t("more.search")}
        aria-label={t("more.search")}
        onChange={(e) => setFind(e.target.value)}
        {...closesOnEnter}
        enterKeyHint="search"
      />
      {find.trim() !== "" ? (
        <>
          <p className={found.length > 0 ? "sr-only" : "muted"} role="status">
            {found.length > 0 ? t(found.length === 1 ? "more.foundOne" : "more.found", { n: found.length }) : t("more.foundNone")}
          </p>
          <div className="rows">
            {found.map((f) => (
              <Line key={f.setting ?? f.page} title={t(f.title)} about={f.setting ? t(PAGES[f.page].title) : about[f.page]} onOpen={() => (f.page === "disconnect" ? showLeave() : open(f))} />
            ))}
          </div>
        </>
      ) : (
        <>
          {GROUPS.map((group) => {
            const pages = (Object.keys(PAGES) as PageId[]).filter((id) => PAGES[id].group === group && shown(PAGES[id], who));
            if (pages.length === 0) return null;
            return (
              <section key={group} className="setting-group">
                {group !== "about" && <h2>{t(`more.group.${group}`)}</h2>}
                <div className="rows">
                  {pages.map((id) => (
                    <Line key={id} title={t(PAGES[id].title)} about={about[id]} wrong={id === "data" && trouble} onOpen={() => open({ page: id })} />
                  ))}
                </div>
              </section>
            );
          })}
          <p className="muted">{LOCAL_BUILD ? t("local.note") : t("more.user", { name: state.me?.name ?? "" })}</p>
          {!DEMO && !INSTALLED && !host() && <p className="muted">{t("more.install")}</p>}
          {!LOCAL_BUILD && canLeave() && <Leave />}
          {!LOCAL_BUILD && !canLeave() && (
            <button
              className="link danger"
              onClick={async () => {
                if (await ask({ text: t("more.signOutConfirm"), action: t("more.signOut"), danger: true })) void signOut();
              }}
            >
              {t("more.signOut")}
            </button>
          )}
        </>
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
      <h2 {...at("gym")}>{t("more.gym")}</h2>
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
      {SERVER && <button {...at("gymCode")} tabIndex={0} className="link" onClick={() => navigate("/more/gym-code")}>
        {t("gym.have")}
        <Icon name="next" size={20} />
      </button>}

      <h2>{t("more.workout")}</h2>
      <label {...at("rest")} className="field">
        {t("more.defaultRest")}
        <NumberField
          integer
          label={t("more.defaultRest")}
          value={state.profile.default_rest_s ?? DEFAULT_REST_S}
          onChange={(v) => v !== null && setProfile({ default_rest_s: v })}
        />
      </label>
      {host()?.restBeep && (
        <div role="group" aria-labelledby="beep" aria-describedby="beep-help">
          <p id="beep" {...at("beep")}>{t("more.beep")}</p>
          <label className="check">
            <input type="checkbox" checked={state.profile.rest_beep_phone ?? false} onChange={(e) => setProfile({ rest_beep_phone: e.target.checked })} />
            {t("more.beepPhone")}
          </label>
          <label className="check">
            <input type="checkbox" checked={state.profile.rest_beep_watch ?? false} onChange={(e) => setProfile({ rest_beep_watch: e.target.checked })} />
            {t("more.beepWatch")}
          </label>
          <div id="beep-help"><Lines text={t("more.beepHelp")} muted /></div>
        </div>
      )}
    </Page>
  );
}

/** Words and units. */
export function Look() {
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const [, setProfile] = useProfile();
  return (
    <Page title={t("more.look")} back="/more" narrow>
      <label {...at("language")} className="field">
        {t("more.language")}
        <select value={locale} onChange={(e) => setProfile({ locale: e.target.value as "it" | "en" })}>
          <option value="it">Italiano</option>
          <option value="en">English</option>
        </select>
      </label>
      <label {...at("names")} className="field">
        {t("more.exerciseNames")}
        <select value={nameLocale(state.profile, locale)} onChange={(e) => setProfile({ exercise_names: e.target.value as "it" | "en" })}>
          <option value="it">Italiano</option>
          <option value="en">English</option>
        </select>
      </label>
      <label {...at("units")} className="field">
        {t("more.units")}
        <select value={state.profile.unit_system ?? "metric"} onChange={(e) => setProfile({ unit_system: e.target.value as "metric" | "imperial" })}>
          <option value="metric">{t("more.units.metric")}</option>
          <option value="imperial">{t("more.units.imperial")}</option>
        </select>
      </label>
    </Page>
  );
}

/** How the exercises look, and what the animations take. */
export function Pictures() {
  const state = useStore();
  const t = useT();
  const [, setProfile] = useProfile();
  // Asked to the server each time: an update may have brought a second style.
  const styles = useStats<{ animation_styles?: AnimationStyle[] }>("/api/v1/me").data?.animation_styles ?? [];
  return (
    <Page title={t("more.pictures")} back="/more" narrow>
      <label {...at("figure")} className="field">
        {t("more.figure")}
        <select value={state.profile.figure_style ?? "3d"} onChange={(e) => setProfile({ figure_style: e.target.value as AnimationStyle })}>
          <option value="3d">{t("more.figure.3d")}</option>
          <option value="drawn">{t("more.figure.drawn")}</option>
        </select>
      </label>
      <label {...at("model")} className="field">
        {t("more.model")}
        <select value={figureModel(state.profile)} onChange={(e) => setProfile({ figure_model: e.target.value as FigureModel })}>
          <option value="man">{t("more.model.man")}</option>
          <option value="woman">{t("more.model.woman")}</option>
        </select>
      </label>
      {styles.length > 1 && (
        <label {...at("animations")} className="field">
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
        <label {...at("gear")} className="field">
          {t("more.gear")}
          <select value={state.profile.animation_gear ?? "home"} onChange={(e) => setProfile({ animation_gear: e.target.value as AnimationGear })}>
            <option value="gym">{t("more.gear.gym")}</option>
            <option value="home">{t("more.gear.home")}</option>
          </select>
        </label>
      )}
      {LOCAL_BUILD && <AnimationsCard />}
    </Page>
  );
}

/** What the app is made of. The licence opens in the page: inside a phone app a page of its own has no way back. */
export function About() {
  const t = useT();
  const [app] = useState(settingsSubjects);
  return (
    <Page title={t("about.title")} back="/more" narrow>
      <p {...at("version")}>{t("about.version", { n: import.meta.env.VITE_VERSION })}</p>
      {app.has("app") && (
        <div {...at("phoneApp")} className="rows">
          <Line title={t("about.phone")} about={t("about.phoneHelp")} onOpen={() => host()?.settingsShow?.("app")} />
        </div>
      )}
      <h2 {...at("privacy")}>{t("about.privacy")}</h2>
      <p>
        <a href={t("about.privacyUrl")} target="_blank" rel="noreferrer">
          {t("about.privacyLink")}
        </a>
      </p>
      <h2 {...at("licences")}>{t("about.licences")}</h2>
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
          <h2 {...at("sync")}>{t("more.sync")}</h2>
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
      <UploadPhone />
      {SERVER && <ImportHistory />}
      {SERVER && <MyData role={role} />}
      {!DEMO && <BackupCard />}
    </Page>
  );
}
