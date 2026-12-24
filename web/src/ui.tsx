// SPDX-License-Identifier: AGPL-3.0-or-later
// Shared hooks and small components.

import { type ReactNode, useEffect, useState, useSyncExternalStore, useLayoutEffect } from "react";
import { fetchMedia, type MediaView } from "./lib/api";
import { artFor, iconFor } from "./lib/art";
import { mainSide } from "./lib/focus";
import { parseNumber } from "./lib/format";
import { type Locale, pickLocale, translate } from "./lib/i18n";
import type { MessageKey } from "./lib/messages";
import type { Routine, SetType } from "./lib/types";
import { getState, type State, subscribe } from "./lib/store";
import { MainFigure } from "./views/BodyMap";

export function useStore(): State {
  return useSyncExternalStore(subscribe, getState);
}

export function useLocale(): Locale {
  return pickLocale(useStore().profile.locale, navigator.languages);
}

export type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

export function useT(): T {
  const locale = useLocale();
  return (key, vars) => translate(locale, key, vars);
}

export function exerciseCount(t: T, r: Routine): string {
  const n = r.content.exercises.length;
  return n === 1 ? t("routines.exercisesOne") : t("routines.exercises", { n });
}

interface Place {
  /** Set on every page but the first one opened: the back arrow then returns to the page before. */
  inside?: boolean;
  /** Where the page was scrolled when it was left. */
  y?: number;
}

const place = (): Place => (history.state as Place | null) ?? {};

/** Opens a page. `replace` leaves no way back to the current one (it ended, or was deleted). */
export function navigate(path: string, options: { replace?: boolean } = {}): void {
  if (location.hash === `#${path}`) return;
  const { inside } = place();
  if (options.replace) history.replaceState({ inside }, "", `#${path}`);
  else {
    history.replaceState({ ...place(), y: scrollY }, "");
    history.pushState({ inside: true }, "", `#${path}`);
  }
  dispatchEvent(new HashChangeEvent("hashchange"));
}

/** Back to the page this one was opened from, or to `otherwise` when it was opened directly. */
export function goBack(otherwise: string): void {
  if (place().inside) history.back();
  else navigate(otherwise, { replace: true });
}

/** A new page starts from the top; going back finds the page where it was left. */
export function useScrollPlace(route: string): void {
  useLayoutEffect(() => {
    history.scrollRestoration = "manual";
    scrollTo(0, place().y ?? 0);
  }, [route]);
}

export function useRoute(): string[] {
  const read = () => location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return route;
}

/** Told whether the whole app is being closed or reloaded, not only the page left for another. */
export type Leave = (closing: boolean) => void;

/** Calls `leave` when the page is left in any way, so that it can keep what was changed. */
export function useLeaving(leave: { readonly current: Leave }): void {
  useEffect(() => {
    const closing = () => leave.current(true);
    addEventListener("pagehide", closing);
    return () => {
      removeEventListener("pagehide", closing);
      leave.current(false);
    };
  }, [leave]);
}

const WIDE = "(min-width: 900px)";

/** The layout of a PC (docs/design.md, "Layout"): for what is not worth asking the server for on a phone. */
export function useWide(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = matchMedia(WIDE);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => matchMedia(WIDE).matches,
  );
}

/** A ticking clock for countdowns; re-renders every second while mounted. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function Page(props: { title: string; back?: string; actions?: ReactNode; narrow?: boolean; children: ReactNode }) {
  const t = useT();
  return (
    <>
      <header className={props.back === undefined ? "bar" : "bar back"}>
        {props.back !== undefined && (
          <button className="ghost" onClick={() => goBack(props.back!)} aria-label={t("common.back")}>
            <Icon name="back" />
          </button>
        )}
        <h1>{props.title}</h1>
        <div className="actions">{props.actions}</div>
      </header>
      <main className={props.narrow ? "narrow" : undefined}>{props.children}</main>
    </>
  );
}

/** A number field that accepts a comma or a dot and reports null when empty. */
export function NumberField(props: {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  label: string;
  placeholder?: string;
  integer?: boolean;
  /** Enter: go to the next field, or confirm. */
  onEnter?: (field: HTMLInputElement) => void;
  /** Up and down arrows. */
  onStep?: (by: 1 | -1) => void;
}) {
  const shown = props.value === null || props.value === undefined ? "" : String(props.value).replace(".", ",");
  const [text, setText] = useState(shown);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(shown);
  }, [shown, focused]);
  return (
    <input
      className="num"
      inputMode={props.integer ? "numeric" : "decimal"}
      aria-label={props.label}
      placeholder={props.placeholder}
      value={text}
      onFocus={(e) => {
        setFocused(true);
        e.target.select();
      }}
      onBlur={() => setFocused(false)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && props.onEnter) {
          e.preventDefault();
          props.onEnter(e.currentTarget);
        } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && props.onStep) {
          e.preventDefault();
          props.onStep(e.key === "ArrowUp" ? 1 : -1);
          setFocused(false);
        }
      }}
      onChange={(e) => {
        setText(e.target.value);
        const parsed = parseNumber(e.target.value);
        props.onChange(parsed === null ? null : props.integer ? Math.round(parsed) : parsed);
      }}
    />
  );
}

/** Picture of an exercise on its tile, in the style of the muscle figure; without one, the figure with its muscles. */
export function ExerciseTile(props: { exercise: Parameters<typeof artFor>[0]; small?: boolean; tall?: boolean }) {
  const state = useStore();
  const { exercise } = props;
  const icon = iconFor(exercise, state.profile.figure_style === "drawn");
  const art = icon ? null : artFor(exercise);
  const size = `${props.small ? "small" : ""} ${props.tall ? "tall" : ""}`;
  if (!icon && !art) {
    const known = exercise.id ? state.exercises.get(exercise.id) : [...state.exercises.values()].find((e) => exercise.source_ref && e.source_ref === exercise.source_ref);
    const sets = known ? Object.fromEntries([...known.secondary_muscles.map((m) => [m, 1]), ...known.primary_muscles.map((m) => [m, 2])]) : {};
    if (mainSide(sets)) {
      return (
        <span className={`tile ${size}`} aria-hidden="true">
          <MainFigure sets={sets} />
        </span>
      );
    }
  }
  const name = exercise.name_it ?? exercise.name_en ?? exercise.name ?? "";
  return (
    <span className={`tile light ${size}`} aria-hidden="true">
      {icon ? <img src={icon} alt="" loading="lazy" /> : art ? <ExerciseArt src={art} /> : name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function ExerciseArt(props: { src: string }) {
  const image = `url("${props.src}")`;
  return <span className="art" style={{ maskImage: image, WebkitMaskImage: image }} aria-hidden="true" />;
}

const ICONS = {
  train: "M3 12h18M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5",
  routines: "M9 6h11M9 12h11M9 18h11M4 6h.5M4 12h.5M4 18h.5",
  history: "M4 6.5h16v13H4zM4 10.5h16M8 4v4M16 4v4",
  progress: "M4 19h16M6 15l4-5 4 3 5-7",
  settings: "M4 7h8.8M17.2 7H20M4 17h2.8M11.2 17H20M15 4.8a2.2 2.2 0 1 0 .01 0M9 14.8a2.2 2.2 0 1 0 .01 0",
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  check: "M5 12.5l4.5 4.5L19 7.5",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  info: "M12 3.5a8.5 8.5 0 1 0 .01 0M12 11v5M12 7.8v.1",
} as const;

export function Icon(props: { name: keyof typeof ICONS; size?: number; className?: string }) {
  const size = props.size ?? 24;
  return (
    <svg className={`icon ${props.className ?? ""}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[props.name]} />
    </svg>
  );
}

/** An exercise that opens and closes: picture, name and one line about it, then its content. */
export function Fold(props: {
  id?: string;
  exercise: Parameters<typeof artFor>[0];
  name: string;
  info: ReactNode;
  open: boolean;
  onToggle: () => void;
  done?: boolean;
  className?: string;
  /** Picture of the exercise: above the rest on a phone, beside it on a wide screen. */
  media?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={props.id} className={`fold ${props.className ?? ""}`}>
      <div className="fold-head">
        <button className="row" aria-expanded={props.open} onClick={props.onToggle}>
          <ExerciseTile exercise={props.exercise} />
          <span className="grow">
            <b>{props.name}</b>
            <small>{props.info}</small>
          </span>
          {props.done && <Icon name="check" className="done" />}
          <Icon name="next" size={22} className="turn" />
        </button>
      </div>
      {props.open && (
        <div className={props.media ? "fold-open" : undefined}>
          {props.media}
          <div className="fold-body">{props.children}</div>
        </div>
      )}
    </section>
  );
}

const TYPES: SetType[] = ["warmup", "normal", "drop", "failure"];

/** Kind of a set: the row shows its number or an initial, the menu the full names. */
export function SetTypeSelect(props: { type: SetType; position: number; onChange: (type: SetType) => void }) {
  const t = useT();
  return (
    <span className={`set-type ${props.type}`}>
      <span aria-hidden="true">{props.type === "normal" ? props.position : t(`set.${props.type}`).slice(0, 1)}</span>
      <select aria-label={t("set.type")} value={props.type} onChange={(e) => props.onChange(e.target.value as SetType)}>
        {TYPES.map((type) => (
          <option key={type} value={type}>
            {t(`set.${type}`)}
          </option>
        ))}
      </select>
    </span>
  );
}

/** Image or clip of an exercise from the instance's media, if there is one; otherwise its drawing. */
export function Media(props: { exerciseId: string; mediaRef?: string | null; art?: string | null }) {
  const { token, profile } = useStore();
  const style = profile.animation_style;
  const t = useT();
  const [media, setMedia] = useState<{ url: string; video: boolean; view: MediaView | null; views: MediaView[] } | null>(null);
  // The other side of an animation is fetched only when it is asked for.
  const [wanted, setWanted] = useState<MediaView | undefined>(undefined);
  useEffect(() => {
    setWanted(undefined);
    setMedia(null);
  }, [props.exerciseId]);
  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    if (!token) return;
    void (async () => {
      const found =
        (await fetchMedia(token, props.exerciseId, wanted, style)) ?? (props.mediaRef ? await fetchMedia(token, props.mediaRef) : null);
      if (!found || cancelled) return;
      url = URL.createObjectURL(found.blob);
      setMedia({ url, video: found.blob.type.startsWith("video/"), view: found.view, views: found.views });
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [token, props.exerciseId, props.mediaRef, wanted, style]);
  if (!media) return props.art ? <div className="stage"><ExerciseArt src={props.art} /></div> : null;
  if (media.video) return <div className="stage"><video className="media" src={media.url} autoPlay loop muted playsInline /></div>;
  const other = media.views.find((v) => v !== media.view);
  if (!media.view) return <div className="stage"><img className="media" src={media.url} alt="" /></div>;
  return (
    <div className="stage">
      <img className="media" src={media.url} alt="" />
      {other && (
        <button onClick={() => setWanted(other)}>
          {t(other === "back" ? "media.showBack" : "media.showFront")}
        </button>
      )}
    </div>
  );
}
