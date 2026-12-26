// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect } from "react";
import { figureModel } from "../lib/art";
import { host } from "../lib/host";
import { nowIso } from "../lib/ids";
import { LOCAL_BUILD } from "../lib/local";
import { ask } from "../lib/question";
import { nameLocale } from "../lib/search";
import { save, signOut, sync } from "../lib/store";
import type { AnimationGear, AnimationStyle, FigureModel, Profile } from "../lib/types";
import { DEFAULT_REST_S } from "../lib/workout";
import { AnimationsCard } from "./Animations";
import { BackupCard } from "./Backup";
import { ImportHistory } from "./ImportHistory";
import { MyData } from "./MyData";
import { useStats } from "./Progress";
import { Icon, navigate, NumberField, Page, useLocale, useStore, useT } from "../ui";

const DEMO = import.meta.env.MODE === "demo";
/** The demo and the app without a server have no devices to connect, no groups and nothing to import. */
const SERVER = !DEMO && !LOCAL_BUILD;

/** `at` "import" opens the page at that section. */
export function More(props: { at?: string }) {
  useEffect(() => {
    if (props.at === "import") document.getElementById("import")?.scrollIntoView();
  }, [props.at]);
  const state = useStore();
  const t = useT();
  const locale = useLocale();
  const setProfile = (patch: Partial<Profile>) => save("profile", { ...state.profile, ...patch, updated_at: nowIso() });
  const gyms = [...state.gyms.values()].filter((g) => !g.deleted_at);
  const status = state.sync.status;
  // Asked to the server each time: an update may have brought a second style.
  const me = useStats<{ role?: string; animation_styles?: AnimationStyle[] }>("/api/v1/me").data;
  const styles = me?.animation_styles ?? [];
  return (
    <Page title={t("more.title")} back="/" narrow>
      <p className="muted">{LOCAL_BUILD ? t("local.note") : t("more.user", { name: state.me?.name ?? "" })}</p>

      {host()?.settingsOpen && (
        <button className="banner" onClick={() => host()?.settingsOpen?.()}>
          {t("more.app")}
          <Icon name="next" size={20} />
        </button>
      )}

      {SERVER && (
        <button className="banner" onClick={() => navigate("/more/devices")}>
          {t("devices.title")}
          <Icon name="next" size={20} />
        </button>
      )}

      {SERVER && (
        <button className="banner" onClick={() => navigate("/more/groups")}>
          {t("groups.title")}
          <Icon name="next" size={20} />
        </button>
      )}

      <h2>{t("more.look")}</h2>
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

      <h2>{t("more.gym")}</h2>
      <div className="rows">
      {gyms.map((g) => (
        <button key={g.id} className="row" onClick={() => navigate(`/more/gym/${g.id}`)}>
          <span className="grow">
            <b>{g.name}</b>
            {g.shared && <small>{t("gym.shared")}</small>}
          </span>
          {state.profile.default_gym_id === g.id && <Icon name="check" size={20} />}
          <Icon name="next" size={20} />
        </button>
      ))}
      </div>
      <button className="link" onClick={() => navigate("/more/gym")}>
        <Icon name="plus" size={20} />
        {t("gym.new")}
      </button>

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

      {!LOCAL_BUILD && (
        <>
          <h2>{t("coach.title")}</h2>
          <div className="rows">
            <button className="row" onClick={() => navigate("/more/coach")}>
              <span className="grow">
                <b>{t("coach.notes")}</b>
                <small>{t("coach.notesHelp")}</small>
              </span>
              <Icon name="next" size={20} />
            </button>
          </div>
          <label className="check">
            <input type="checkbox" checked={state.profile.ai_can_apply ?? false} onChange={(e) => setProfile({ ai_can_apply: e.target.checked })} />
            {t("more.aiApply")}
          </label>

          <h2>{t("more.sync")}</h2>
          <p className={status === "error" || status === "unauthorized" ? "error" : "muted"}>
            {t(`sync.${status}`, { message: state.sync.message ?? "" })}
            {state.pending.size > 0 && ` · ${t("sync.pending", { n: state.pending.size })}`}
            {state.failed.size > 0 && ` · ${t("sync.failed", { n: state.failed.size })}`}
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
      {SERVER && <MyData role={me?.role} />}
      {!DEMO && <BackupCard />}
      {LOCAL_BUILD && <AnimationsCard />}

      {!DEMO && <p className="muted">{t("more.install")}</p>}
      <p className="muted">
        {t("more.artCredit")}{" "}
        <a href={`${import.meta.env.BASE_URL}exercise-art/ATTRIBUTION.md`} target="_blank" rel="noreferrer">
          Open Exercise Art / Alex Mollard, CC BY-SA 4.0
        </a>
      </p>
      <p className="muted">
        <a href={`${import.meta.env.BASE_URL}licenses/barlow-OFL.txt`} target="_blank" rel="noreferrer">
          {t("more.fontCredit")}
        </a>
      </p>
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
