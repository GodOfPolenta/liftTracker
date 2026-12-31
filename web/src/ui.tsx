// SPDX-License-Identifier: AGPL-3.0-or-later
// Shared hooks and small components.

import { Fragment, type KeyboardEvent, type ReactNode, useEffect, useRef, useState, useSyncExternalStore, useLayoutEffect } from "react";
import { fetchMedia, type MediaView } from "./lib/api";
import { figureModel, iconFor, type Named } from "./lib/art";
import { mainSide } from "./lib/focus";
import { parseNumber, untilStep } from "./lib/format";
import { nowIso } from "./lib/ids";
import { other as someoneElse } from "./lib/other";
import { blocksOf, type Grouped, groupKind, groupTags, roundsOf } from "./lib/groups";
import { howTo } from "./lib/howto";
import { type Locale, pickLocale, translate } from "./lib/i18n";
import type { MessageKey } from "./lib/messages";
import { answer } from "./lib/question";
import { metricText } from "./lib/wording";
import { onRecorded, recordedNow, type Recording, recordingOf } from "./lib/treadmill";
import type { Exercise, Routine, SetType, Profile, Workout } from "./lib/types";
import { nameLocale } from "./lib/search";
import { gearOf, VERSIONS } from "./lib/versions";
import { closePage, inCommon, type Left, type Nav, openPage, openTabOf, type Page as PageOpen, tabOf } from "./lib/tabs";
import { type Units, unitsOf } from "./lib/units";
import { getState, save, type State, subscribe } from "./lib/store";
import { MainFigure } from "./views/BodyMap";

export function useStore(): State {
  return useSyncExternalStore(subscribe, getState);
}

/** The set of the workout being recorded on a machine, with the way back to the app's screen; null when there is none. */
export function useRecording(w: Workout): Recording | null {
  const recorded = useSyncExternalStore(onRecorded, recordedNow);
  const { exercises, reopened } = useStore();
  return reopened?.id === w.id ? null : recordingOf(w, recorded, exercises);
}

export function useLocale(): Locale {
  return pickLocale(useStore().profile.locale, navigator.languages);
}

/** The language the exercise names are shown in: it can differ from that of the app. */
export function useNameLocale(): Locale {
  return nameLocale(useStore().profile, useLocale());
}

/** What loads, distances and speeds are written in, for this person. */
export function useUnits(): Units {
  return unitsOf(useStore().profile, useLocale());
}

export type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

export function useT(): T {
  const locale = useLocale();
  return (key, vars) => translate(locale, key, vars);
}

export function exerciseCount(t: T, r: Pick<Routine, "content">): string {
  const n = r.content.exercises.length;
  return n === 1 ? t("routines.exercisesOne") : t("routines.exercises", { n });
}

export function setsText(t: T, n: number): string {
  return n === 1 ? t("progress.setOne") : t("workout.planned", { n });
}

/** What the browser keeps with each step of its history. */
interface Place {
  tab: string;
  /** The pages under this one, the first opened first. Without it, the page was opened by its address. */
  trail: PageOpen[];
  /** Where the page was scrolled when it was left. */
  y?: number;
  /** The setting to show on arrival (lib/settings.ts), until it has been shown. */
  to?: string;
  /** What was typed in the search of the page. */
  find?: string;
}

const address = () => location.hash.replace(/^#/, "") || "/";

/** The page of the first tab: nobody trains for someone else. */
const firstPage = () => (someoneElse() ? "/routines" : "/");

/** The tabs that were left, until the app is closed. */
const left: Left = new Map();

/** The last place seen, to know what is under a page opened by its address, as the links of the phone apps are. */
let seen: Nav | null = null;

function place(): Place {
  const here = history.state as Partial<Place> | null;
  // A link has no state and opens on top of the page in sight; a step of an older version of the app has one, without the trail.
  if (!here) history.replaceState({ tab: seen?.tab ?? tabOf(address()), trail: seen?.pages ?? [] } satisfies Place, "");
  else if (!here.trail) history.replaceState({ ...here, tab: tabOf(address()), trail: [] } satisfies Place, "");
  const now = history.state as Place;
  seen = { tab: now.tab, pages: [...now.trail, { path: address(), y: now.y, find: now.find }] };
  return now;
}

function nowOpen(): Nav {
  place();
  return seen!;
}

/** Where a change of page is going, while the browser goes back to the last step to keep. */
let going: { nav: Nav; to?: string } | null = null;
let lost: ReturnType<typeof setTimeout> | undefined;

/** A step back takes a few milliseconds. */
const LOST_MS = 1000;

/** Brings the history of the browser to `going`: back to the last page in common, then the others on top of it. */
function settle(): void {
  clearTimeout(lost);
  if (!going) return;
  const { nav, to } = going;
  const now = nowOpen();
  const same = inCommon(now, nav);
  const land = Math.min(same, nav.pages.length - 1);
  const steps = now.pages.length - 1 - land;
  if (steps > 0) {
    // The step of a question over the page goes too.
    answer(false);
    history.go(-steps);
    // Browsers drop the oldest steps of a long history: with none to go back to, the page takes the place of this one.
    lost = setTimeout(() => {
      if (!going) return;
      const { nav, to } = going;
      going = null;
      history.replaceState({ tab: nav.tab, trail: nav.pages.slice(0, -1), ...(to && { to }) } satisfies Place, "", `#${nav.pages.at(-1)!.path}`);
      nowOpen();
      dispatchEvent(new HashChangeEvent("hashchange"));
    }, LOST_MS);
    return;
  }
  const last = nav.pages.length - 1;
  for (let i = same; i <= last; i++) {
    const { path, ...rest } = nav.pages[i]!;
    // The page underneath is always the first tab's.
    const tab = i === 0 && last > 0 && path === firstPage() ? path.slice(1) : nav.tab;
    const state: Place = { ...rest, tab, trail: nav.pages.slice(0, i), ...(i === last && to && { to }) };
    if (i < now.pages.length) history.replaceState(state, "", `#${path}`);
    else history.pushState(state, "", `#${path}`);
  }
  going = null;
  nowOpen();
  dispatchEvent(new HashChangeEvent("hashchange"));
}

if (typeof window !== "undefined") {
  // Before every other listener: a step back made on the way to another page closes nothing.
  addEventListener("popstate", (e) => {
    if (!going) {
      // A step back may lead out of a tab: the one it leads to is in sight, no longer left.
      left.delete(nowOpen().tab);
      return;
    }
    e.stopImmediatePropagation();
    settle();
  });
}

function goTo(change: (now: Nav) => Nav, to?: string): void {
  if (!going) history.replaceState({ ...place(), y: scrollY }, "");
  const moving = going !== null;
  going = { nav: change(going?.nav ?? nowOpen()), to };
  if (!moving) settle();
}

/** A tap on a tab: another one opens where it was left; the open one goes back to its first page, or to its top. */
export function openTab(path: string): void {
  const tab = path.slice(1);
  if (address() === path && nowOpen().tab === tab) scrollTo(0, 0);
  else goTo((now) => openTabOf(now, left, tab, firstPage()));
}

/** Opens a page in the tab in sight (lib/tabs.ts). `replace` leaves no way back to the current one (it ended, or was deleted). */
export function navigate(path: string, options: { replace?: boolean; to?: string } = {}): void {
  if (!going && address() === path) return;
  goTo((now) => openPage(now, left, path, firstPage(), { replace: options.replace, inside: options.to !== undefined }), options.to);
}

/** Back to the page this one was opened from, or to `otherwise` when it was opened directly. */
export function goBack(otherwise: string): void {
  if (place().trail.length > 0) history.back();
  else navigate(otherwise, { replace: true });
}

/** The page in sight has nothing more to show: like `goBack`, also with something open over it. */
export function leavePage(otherwise: string): void {
  goTo((now) => closePage(now) ?? openPage(now, left, otherwise, firstPage(), { replace: true }));
}

/** Someone else signed in, or nobody: the tabs of before are not theirs. */
export function forgetTabs(): void {
  left.clear();
}

/** The tab in sight. */
export function openedTab(): string {
  return nowOpen().tab;
}

/** A new page starts from the top; going back finds the page where it was left. */
export function useScrollPlace(route: string): void {
  useLayoutEffect(() => {
    history.scrollRestoration = "manual";
    scrollTo(0, place().y ?? 0);
  }, [route]);
}

/** What was typed in a search field of the page: kept with the page, so going back finds it again. */
export function useFind(): [string, (find: string) => void] {
  const [find, setFind] = useState(() => place().find ?? "");
  return [
    find,
    (next) => {
      history.replaceState({ ...place(), find: next }, "");
      setFind(next);
    },
  ];
}

/** How long a page may take to bring the setting looked for, and how long this stays marked. */
const ARRIVAL_MS = 3000;
const MARK_MS = 2000;

/** Scrolls to a setting and marks it. What comes late, or moves it, does not matter until the person touches the page. */
export function showSetting(id: string): () => void {
  let marked: Element | null = null;
  const show = () => {
    const target = document.querySelector<HTMLElement>(`[data-setting="${id}"]`);
    if (!target) return;
    target.closest("details")?.setAttribute("open", "");
    target.scrollIntoView({ block: "start" });
    if (marked === target) return;
    marked = target;
    target.classList.add("arrived");
    target.focus({ preventScroll: true });
    setTimeout(() => target.classList.remove("arrived"), MARK_MS);
  };
  const watch = new MutationObserver(show);
  const touched = ["pointerdown", "wheel", "keydown"] as const;
  const stop = () => {
    watch.disconnect();
    clearTimeout(timer);
    for (const e of touched) removeEventListener(e, stop);
  };
  const timer = setTimeout(stop, ARRIVAL_MS);
  for (const e of touched) addEventListener(e, stop, { passive: true });
  watch.observe(document.body, { childList: true, subtree: true });
  show();
  return stop;
}

/** The setting the search was after, once the page is there. */
export function useArrival(route: string): void {
  useEffect(() => {
    const { to, ...rest } = place();
    if (!to) return;
    history.replaceState(rest, "");
    return showSetting(to);
  }, [route]);
}

export function useRoute(): string[] {
  const read = () => location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => {
      if (!going) setRoute(read());
    };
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

/**
 * A ticking clock for countdowns; re-renders every second while mounted. With `from`, at whole steps from that moment:
 * a countdown then changes its number when it is due, together with the one on the watch.
 */
export function useNow(everyMs = 1000, from: number | null = null): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let id: ReturnType<typeof setTimeout>;
    const next = () => {
      id = setTimeout(tick, from === null ? everyMs : untilStep(from, everyMs));
    };
    const tick = () => {
      setNow(Date.now());
      next();
    };
    if (from !== null) setNow(Date.now());
    next();
    return () => clearTimeout(id);
  }, [everyMs, from]);
  return now;
}

/** With a way back the title may take a second line: it is often a name that someone gave. */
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
        <h1 className={props.back === undefined ? undefined : "long"}>{props.title}</h1>
        <div className="actions">{props.actions}</div>
      </header>
      <main className={props.narrow ? "narrow" : undefined}>{props.children}</main>
    </>
  );
}

/** For a field with nothing to send: the enter key says it is done, and closes the keyboard. */
export const closesOnEnter = {
  enterKeyHint: "done",
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur();
  },
} as const;

/** What the numbers of the lines below are: once typed, a field no longer says it. `null` leaves the room of what has no name. */
export function Heads(props: { of: (string | null)[]; first?: "type" | "name"; between?: string }) {
  return (
    <div className="set-line heads" aria-hidden="true">
      {props.first === "type" && <span className="set-type" />}
      {props.of.map((text, i) => (
        <Fragment key={i}>
          {i > 0 && props.between && <span className="x">{props.between[i - 1]}</span>}
          <span className={i === 0 && props.first === "name" ? "grow" : "num"}>{text}</span>
        </Fragment>
      ))}
      <span className="ghost" />
    </div>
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
  const mark = useLocale() === "it" ? "," : ".";
  const shown = props.value === null || props.value === undefined ? "" : String(props.value).replace(".", mark);
  const [text, setText] = useState(shown);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(shown);
  }, [shown, focused]);
  return (
    <input
      className="num"
      inputMode={props.integer ? "numeric" : "decimal"}
      enterKeyHint={props.onEnter ? undefined : "done"}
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
        } else if (e.key === "Enter" && !e.currentTarget.form) {
          e.currentTarget.blur();
        } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && props.onStep) {
          e.preventDefault();
          props.onStep(e.key === "ArrowUp" ? 1 : -1);
          setFocused(false);
        }
      }}
      onChange={(e) => {
        setFocused(true);
        setText(e.target.value);
        const parsed = parseNumber(e.target.value);
        props.onChange(parsed === null ? null : props.integer ? Math.round(parsed) : parsed);
      }}
    />
  );
}

/** A load, typed and shown in the unit of the person and kept in kg. */
export function LoadField(props: Omit<Parameters<typeof NumberField>[0], "label" | "integer"> & { label?: string; makes?: readonly number[]; units?: Units }) {
  const { makes, units, ...field } = props;
  const own = useUnits();
  const u = units ?? own;
  return (
    <NumberField
      {...field}
      label={props.label ?? u.mass}
      value={props.value == null ? null : u.shownLoad(props.value)}
      onChange={(v) => props.onChange(v === null ? null : u.storedLoad(v, makes))}
    />
  );
}

const profileIcon = (exercise: Named, profile: Profile) =>
  iconFor(exercise, profile.figure_style === "drawn", gearOf(profile, exercise) === "gym", figureModel(profile) === "woman");

/** Picture of an exercise on its tile, in the style of the muscle figure; without one, the figure with its muscles. */
export function ExerciseTile(props: { exercise: Named; small?: boolean; tall?: boolean }) {
  const state = useStore();
  const { exercise } = props;
  const icon = profileIcon(exercise, state.profile);
  const size = `${props.small ? "small" : ""} ${props.tall ? "tall" : ""}`;
  // With no network the iPhone app may not have the picture.
  const [missing, setMissing] = useState<string | null>(null);
  if (!icon || missing === icon) {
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
      {icon && missing !== icon ? <img src={icon} alt="" loading="lazy" onError={() => setMissing(icon)} /> : name.slice(0, 1).toUpperCase()}
    </span>
  );
}

const ICONS = {
  train: "M3 12h18M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5",
  routines: "M9 6h11M9 12h11M9 18h11M4 6h.5M4 12h.5M4 18h.5",
  history: "M4 6.5h16v13H4zM4 10.5h16M8 4v4M16 4v4",
  progress: "M4 19h16M6 15l4-5 4 3 5-7",
  people: "M9 5a3.4 3.4 0 1 0 .01 0M3 19.5c0-3.4 2.6-5.7 6-5.7s6 2.3 6 5.7M15.8 5.3a3.2 3.2 0 0 1 0 6.2M17.6 14.3c2.1.8 3.4 2.6 3.4 5.2",
  settings: "M4 7h8.8M17.2 7H20M4 17h2.8M11.2 17H20M15 4.8a2.2 2.2 0 1 0 .01 0M9 14.8a2.2 2.2 0 1 0 .01 0",
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  check: "M5 12.5l4.5 4.5L19 7.5",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  more: "M5.5 12h.01M12 12h.01M18.5 12h.01",
  timer: "M12 6.5a7 7 0 1 0 .01 0M12 10v3.8M9.5 3h5",
  note: "M5 4h14v11l-5 5H5zM14 20v-5h5M8.5 8.5h7M8.5 12h4",
  turns: "M7 4L4 7l3 3M4 7h12a4 4 0 0 1 4 4M17 20l3-3-3-3M20 17H8a4 4 0 0 1-4-4",
  swap: "M8 4L4.5 7.5 8 11M4.5 7.5h15M16 13l3.5 3.5L16 20M19.5 16.5h-15",
  play: "M8.5 5.5v13l10-6.5z",
  pause: "M8.5 6v12M15.5 6v12",
  microphone: "M12 3.5a2.8 2.8 0 0 1 2.8 2.8v5a2.8 2.8 0 0 1-5.6 0v-5A2.8 2.8 0 0 1 12 3.5M6 11.5a6 6 0 0 0 12 0M12 17.5V21",
  camera: "M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 10a3.2 3.2 0 1 0 .01 0",
  chat: "M4 5h16v11.5H10L5.5 20v-3.5H4z",
  pictures: "M4 5h16v14H4zM4 16l4.5-4.5 4 4 2.5-2.5 5 5M15.5 8.5v.1",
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

/**
 * How an exercise is done, in words: the points that matter, with the catalog's full text one tap away.
 * Without points the full text is shown at once. A text that exists only in English says so to screen readers.
 */
export function Instructions(props: { exercise: Parameters<typeof howTo>[0]; known: Exercise | undefined }) {
  const t = useT();
  const locale = useLocale();
  const { profile } = useStore();
  const points = howTo(props.exercise, locale, gearOf(profile, props.exercise) === "gym");
  const own = locale === "it" ? props.known?.instructions_it : null;
  const text = own || props.known?.instructions_en;
  const full = text && (
    <ol className="muted" lang={locale === "it" && !own ? "en" : undefined}>
      {(profile.unit_system === "imperial" ? text : metricText(text)).split("\n").map((step, i) => (
        <li key={i}>{step.replace(/^\d+\. /, "")}</li>
      ))}
    </ol>
  );
  if (points.length === 0) return full ? <div className="howto">{full}</div> : null;
  return (
    <div className="howto">
      <ul>
        {points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      {full && (
        <details>
          <summary>{t("media.fullText")}</summary>
          {full}
        </details>
      )}
    </div>
  );
}

/** Puts the keyboard back where it was when a box over the page closes. */
export function useFocusBack(): void {
  useEffect(() => {
    const before = document.activeElement;
    return () => {
      // After the box has gone; not when what was chosen in it has moved the focus already.
      setTimeout(() => {
        if (before instanceof HTMLElement && before.isConnected && document.activeElement === document.body) before.focus({ preventScroll: true });
      });
    };
  }, []);
}

/** The way to the records and charts of an exercise, once it has been done. */
function Trend(props: { exerciseId: string; onOpen?: (open: () => void) => void }) {
  const t = useT();
  const { workouts } = useStore();
  const done = [...workouts.values()].some((w) => w.ended_at && !w.deleted_at && w.exercises.some((e) => e.exercise.id === props.exerciseId));
  if (!done) return null;
  const open = () => navigate(`/exercise/${props.exerciseId}`);
  return (
    <button className="banner trend" onClick={() => (props.onOpen ? props.onOpen(open) : open())}>
      {t("media.trend")}
      <Icon name="next" size={20} />
    </button>
  );
}

/** How an exercise is done, over the page: its animation and its instructions. The phone's back closes it. */
function HowTo(props: { name: string; trend: boolean; exerciseId: string; media: ReactNode; children: ReactNode; onClosed: () => void }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const { onClosed } = props;
  useFocusBack();
  useEffect(() => {
    dialog.current?.showModal();
    addEventListener("popstate", onClosed);
    return () => removeEventListener("popstate", onClosed);
  }, [onClosed]);
  const close = () => history.back();
  return (
    <dialog
      ref={dialog}
      className="sheet peek"
      aria-label={props.name}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === dialog.current && close()}
    >
      <header className="bar">
        <h1>{props.name}</h1>
        <div className="actions">
          <button className="ghost" aria-label={t("common.close")} onClick={close}>
            <Icon name="close" />
          </button>
        </div>
      </header>
      <div className="list">
        {props.media}
        {props.trend && (
          <Trend
            exerciseId={props.exerciseId}
            onOpen={(open) => {
              // Closed first, so that the way back from there finds the page and not this box.
              addEventListener("popstate", open, { once: true });
              close();
            }}
          />
        )}
        {props.children}
      </div>
    </dialog>
  );
}

/** The picture of an exercise with a play mark: a tap shows how it is done. `label` puts words beside it, `trend` the
 *  way to its charts under the animation. */
export function HowToButton(props: { exercise: Named; name: string; exerciseId: string; known: Exercise | undefined; label?: string; trend?: boolean }) {
  const t = useT();
  const [shown, setShown] = useState(false);
  const closed = useRef(() => setShown(false)).current;
  const { known } = props;
  return (
    <>
      <button
        className={props.label ? "show named" : "show"}
        aria-label={`${t("media.howTo")}: ${props.name}`}
        onClick={() => {
          // A step to go back from, so that the phone's back closes the picture and not the page.
          history.pushState(history.state, "");
          setShown(true);
        }}
      >
        <span className="picture">
          <ExerciseTile exercise={props.exercise} />
          <span className="play">
            {iconFor(props.exercise, false) || known?.media_ref ? <Icon name="play" size={14} /> : <Icon name="info" size={18} className="words" />}
          </span>
        </span>
        {props.label}
      </button>
      {shown && (
        <HowTo name={props.name} trend={props.trend ?? false} exerciseId={props.exerciseId} media={<Media exerciseId={props.exerciseId} mediaRef={known?.media_ref} exercise={props.exercise} />} onClosed={closed}>
          <Instructions exercise={props.exercise} known={known} />
        </HowTo>
      )}
    </>
  );
}

/** Whether there is anything to show of how an exercise is done. */
export const hasHowTo = (exercise: Named, known: Exercise | undefined) =>
  Boolean(iconFor(exercise, false) || known?.media_ref || known?.instructions_it || known?.instructions_en);

/**
 * An exercise that opens and closes: picture, name and one line about it, then its content.
 * Its animation is beside the content on a wide page; on a phone a tap on the picture shows it.
 */
export function Fold(props: {
  id?: string;
  exercise: Named;
  name: string;
  /** Its place in a superset or circuit, "A1". */
  tag?: string | undefined;
  info: ReactNode;
  open: boolean;
  onToggle: () => void;
  done?: boolean;
  className?: string;
  exerciseId: string;
  /** The exercise as this device knows it. */
  known: Exercise | undefined;
  children: ReactNode;
}) {
  const wide = useWide();
  const { known } = props;
  const picture = !wide && hasHowTo(props.exercise, known);
  return (
    <section id={props.id} className={`fold ${props.className ?? ""}`}>
      <div className="fold-head">
        {picture && <HowToButton exercise={props.exercise} name={props.name} exerciseId={props.exerciseId} known={known} trend />}
        <button className="row" aria-expanded={props.open} onClick={props.onToggle}>
          {!picture && <ExerciseTile exercise={props.exercise} />}
          <span className="grow">
            <b>
              <GroupTag tag={props.tag} />
              {props.name}
            </b>
            <small>{props.info}</small>
          </span>
          {props.done && <Icon name="check" className="done" />}
          <Icon name="next" size={22} className="turn" />
        </button>
      </div>
      {props.open && (
        <div className="fold-open">
          {wide && (
            <div>
              <Media exerciseId={props.exerciseId} mediaRef={known?.media_ref} exercise={props.exercise} />
              <Trend exerciseId={props.exerciseId} />
              <Instructions exercise={props.exercise} known={known} />
            </div>
          )}
          <div className="fold-body">{props.children}</div>
        </div>
      )}
    </section>
  );
}

/** A longer explanation, one short paragraph for each line of the text. */
export function Lines(props: { text: string; muted?: boolean }) {
  return (
    <div className={props.muted ? "lines muted" : "lines"}>
      {props.text.split("\n").map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

/** The place of an exercise in its group, in the colour of the group. */
export function GroupTag(props: { tag: string | undefined }) {
  return props.tag ? (
    <>
      <span className="group-tag">{props.tag}</span>{" "}
    </>
  ) : null;
}

/** So many colours, then they start again: the letter always tells the groups apart. */
const GROUP_COLOURS = 4;
export const groupColour = (index: number) => `g${index % GROUP_COLOURS}`;

/**
 * A list of exercises with those done in turns held together: a letter and a colour for each group, one title
 * with the rounds, one bar beside them all and space around, so that two groups in a row are read as two.
 */
export function Groups<T extends Grouped & Parameters<typeof roundsOf>[0][number]>(props: {
  items: T[];
  keyOf: (item: T) => string;
  as?: "section" | "li";
  /** Beside the title of a group. */
  action?: (block: T[]) => ReactNode;
  /** During a workout a group that is finished has its tick. */
  ticks?: boolean;
  /** `tag` is the place in the group, for the ones that have it. */
  children: (item: T, tag: string | undefined) => ReactNode;
}) {
  const t = useT();
  const Tag = props.as ?? "section";
  const used = new Set<number>();
  const tags = groupTags(props.items);
  return blocksOf(props.items).map((block) => {
    const first = block[0]!;
    if (block.length === 1) return props.children(first, undefined);
    // The number of the group keeps the place while its exercises change; imported lists may use one twice.
    const number = first.superset_group!;
    const key = used.has(number) ? props.keyOf(first) : `group${number}`;
    used.add(number);
    const { n, now } = roundsOf(block);
    const { index, letter } = tags.get(first)!;
    const name = `${t(`group.${groupKind(block.length)}`)} ${letter}`;
    const rounds = now !== null ? t("group.round", { now, n }) : n === 1 ? t("group.oneRound") : t("group.rounds", { n });
    return (
      <Tag key={key} className={`group ${groupColour(index)}`} aria-label={name}>
        <div className="group-head">
          <b>{name}</b> <small>{n > 0 && rounds}</small>
          {props.ticks && block.every((e) => e.sets.every((s) => s.completed)) && <Icon name="check" size={20} className="done" />}
          {props.action?.(block)}
        </div>
        {block.map((item) => props.children(item, tags.get(item)!.tag))}
      </Tag>
    );
  });
}

export const SET_TYPES: SetType[] = ["warmup", "normal", "drop", "failure"];

/** Kind of a set: the row shows its number or an initial, the menu the full names. */
export function SetTypeSelect(props: { type: SetType; position: number; onChange: (type: SetType) => void }) {
  const t = useT();
  return (
    <span className={`set-type ${props.type}`}>
      <span aria-hidden="true">{props.type === "normal" ? props.position : `${t(`set.${props.type}`).slice(0, 1)}${props.type === "warmup" ? props.position : ""}`}</span>
      <select aria-label={t("set.type")} value={props.type} onChange={(e) => props.onChange(e.target.value as SetType)}>
        {SET_TYPES.map((type) => (
          <option key={type} value={type}>
            {t(`set.${type}`)}
          </option>
        ))}
      </select>
    </span>
  );
}

/** How an exercise looks and, when it is done in two ways, which of them is shown. */
export function Media(props: Parameters<typeof Picture>[0]) {
  return (
    <>
      <Picture {...props} />
      <VersionChoice exercise={props.exercise} />
    </>
  );
}

const VERSION_TEXTS = {
  jammer: ["version.machine", "version.jammer"],
  bench: ["version.machine", "version.bench"],
  floor: ["version.onBench", "version.floor"],
  uphill: ["version.flat", "version.uphill"],
} as const;

/** The two ways an exercise is shown: the choice is remembered for that exercise and changes nothing of its data. */
function VersionChoice(props: { exercise?: Named | undefined }) {
  const { profile } = useStore();
  const t = useT();
  const ref = props.exercise?.source_ref;
  const kind = ref && VERSIONS[ref];
  if (!kind || someoneElse()) return null;
  const chosen = gearOf(profile, props.exercise);
  const [machine, other] = VERSION_TEXTS[kind];
  return (
    <div className="version">
      <div className="chips even" role="group" aria-label={t("version.shown")}>
        {([["gym", machine], ["home", other]] as const).map(([gear, text]) => (
          <button
            key={gear}
            aria-pressed={chosen === gear}
            onClick={() => save("profile", { ...profile, animation_gears: { ...profile.animation_gears, [ref]: gear }, updated_at: nowIso() })}
          >
            {t(text)}
          </button>
        ))}
      </div>
      <p className="muted">
        {chosen === "gym" && !iconFor(props.exercise!, false, true) && `${t("version.none")} `}
        {t("version.help")}
      </p>
    </div>
  );
}

/** Image or clip of an exercise from the instance's media, if there is one; otherwise its drawing. */
function Picture(props: { exerciseId: string; mediaRef?: string | null; exercise?: Named }) {
  const { token, profile } = useStore();
  const style = profile.animation_style;
  const gear = gearOf(profile, props.exercise);
  const model = figureModel(profile);
  const t = useT();
  const [media, setMedia] = useState<{ url: string; video: boolean; view: MediaView | null; views: MediaView[] } | null>(null);
  // The other side of an animation is fetched only when it is asked for.
  const [wanted, setWanted] = useState<MediaView | undefined>(undefined);
  useEffect(() => {
    setWanted(undefined);
    setMedia(null);
  }, [props.exerciseId, gear]);
  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    if (!token) return;
    void (async () => {
      const found =
        (await fetchMedia(token, props.exerciseId, wanted, style, gear, model)) ?? (props.mediaRef ? await fetchMedia(token, props.mediaRef) : null);
      if (!found || cancelled) return;
      url = URL.createObjectURL(found.blob);
      setMedia({ url, video: found.blob.type.startsWith("video/"), view: found.view, views: found.views });
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [token, props.exerciseId, props.mediaRef, wanted, style, gear, model]);
  // Until the animation is here, or without a network, the icon of the exercise stands in its place.
  const still = props.exercise ? profileIcon(props.exercise, profile) : null;
  if (!media) return still ? <div className="stage"><img className="still" src={still} alt="" /></div> : null;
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
