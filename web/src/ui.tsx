// SPDX-License-Identifier: AGPL-3.0-or-later
// Shared hooks and small components.

import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { fetchMedia, type MediaView } from "./lib/api";
import { parseNumber } from "./lib/format";
import { type Locale, pickLocale, translate } from "./lib/i18n";
import type { MessageKey } from "./lib/messages";
import { getState, type State, subscribe } from "./lib/store";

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

export function navigate(path: string): void {
  location.hash = path;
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

/** A ticking clock for countdowns; re-renders every second while mounted. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function Page(props: { title: string; back?: string; actions?: ReactNode; children: ReactNode }) {
  const t = useT();
  return (
    <>
      <header className="bar">
        {props.back !== undefined && (
          <button className="ghost" onClick={() => navigate(props.back!)} aria-label={t("common.back")}>
            ‹
          </button>
        )}
        <h1>{props.title}</h1>
        <div className="actions">{props.actions}</div>
      </header>
      <main>{props.children}</main>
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
      onChange={(e) => {
        setText(e.target.value);
        const parsed = parseNumber(e.target.value);
        props.onChange(parsed === null ? null : props.integer ? Math.round(parsed) : parsed);
      }}
    />
  );
}

/** Line drawing of an exercise in the text colour, or its initial when the set has none. */
export function ExerciseArt(props: { src: string | null; initial?: string; large?: boolean }) {
  if (!props.src) return props.large ? null : <span className="art none">{(props.initial ?? "").slice(0, 1).toUpperCase()}</span>;
  const image = `url("${props.src}")`;
  return <span className={props.large ? "art large" : "art"} style={{ maskImage: image, WebkitMaskImage: image }} aria-hidden="true" />;
}

/** Image or clip of an exercise from the instance's media, if there is one; otherwise its drawing. */
export function Media(props: { exerciseId: string; mediaRef?: string | null; art?: string | null }) {
  const token = useStore().token;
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
        (await fetchMedia(token, props.exerciseId, wanted)) ?? (props.mediaRef ? await fetchMedia(token, props.mediaRef) : null);
      if (!found || cancelled) return;
      url = URL.createObjectURL(found.blob);
      setMedia({ url, video: found.blob.type.startsWith("video/"), view: found.view, views: found.views });
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [token, props.exerciseId, props.mediaRef, wanted]);
  if (!media) return props.art ? <ExerciseArt src={props.art} large /> : null;
  if (media.video) return <video className="media" src={media.url} autoPlay loop muted playsInline />;
  const other = media.views.find((v) => v !== media.view);
  if (!media.view) return <img className="media" src={media.url} alt="" />;
  return (
    <div className="animation">
      <img className="media" src={media.url} alt="" />
      {other && (
        <button className="link" onClick={() => setWanted(other)}>
          {t(other === "back" ? "media.showBack" : "media.showFront")}
        </button>
      )}
    </div>
  );
}
