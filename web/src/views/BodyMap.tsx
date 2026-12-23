// SPDX-License-Identifier: AGPL-3.0-or-later
import { type CSSProperties, useEffect, useRef, useState, useSyncExternalStore } from "react";
import backMap from "../assets/figure-back-map.png";
import back from "../assets/figure-back.webp";
import frontMap from "../assets/figure-front-map.png";
import front from "../assets/figure-front.webp";
import { focus, RENDERED, type Side, VIEW_BOX } from "../lib/focus";
import { figureLevels } from "../lib/muscles";
import { paint } from "../lib/paint";
import { useStore, useT } from "../ui";

// Two figures, chosen in the settings: the rendered man and the drawing.

const PICTURES = { front: [front, frontMap], back: [back, backMap] } as const;
const loaded: Partial<Record<Side, Promise<{ body: CanvasRenderingContext2D; map: CanvasRenderingContext2D }>>> = {};

async function pixelsOf(src: string): Promise<CanvasRenderingContext2D> {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = RENDERED.width;
  canvas.height = RENDERED.height;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(image, 0, 0);
  return context;
}

/** Each side is read once, when a figure of it is first shown. */
function loadSide(side: Side) {
  loaded[side] ??= Promise.all(PICTURES[side].map(pixelsOf)).then(([body, map]) => ({ body: body!, map: map! }));
  loaded[side].catch(() => delete loaded[side]);
  return loaded[side];
}

const DARK = "(prefers-color-scheme: dark)";

function useDark(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = matchMedia(DARK);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => matchMedia(DARK).matches,
  );
}

const FADE_MS = 220;

/** The rendered figure, or a part of it, `width` CSS pixels wide at most. */
function Rendered(props: { side: Side; box: readonly [number, number, number, number]; width: number; levels: Record<string, number>; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // What the canvas shows now: new muscle colours on the same picture fade in.
  const shown = useRef("");
  const theme = useDark() ? "dark" : "light";
  const [x, y, w, h] = props.box;
  const scale = (props.width * Math.min(3, devicePixelRatio)) / w;
  const levels = JSON.stringify(props.levels);
  useEffect(() => {
    let alive = true;
    let frame = 0;
    const picture = [props.side, x, y, w, h, scale, theme].join();
    loadSide(props.side).then(
      ({ body, map }) => {
        const target = canvas.current?.getContext("2d");
        if (!alive || !target) return;
        const pixels = body.getImageData(x, y, w, h);
        paint(pixels.data, map.getImageData(x, y, w, h).data, JSON.parse(levels) as Record<string, number>, theme);
        const part = document.createElement("canvas");
        part.width = w;
        part.height = h;
        part.getContext("2d")!.putImageData(pixels, 0, 0);
        const { width, height } = target.canvas;
        target.imageSmoothingQuality = "high";
        const finish = () => {
          target.clearRect(0, 0, width, height);
          target.drawImage(part, 0, 0, width, height);
        };
        const fades = shown.current === picture && !matchMedia("(prefers-reduced-motion: reduce)").matches;
        shown.current = picture;
        if (!fades) return finish();
        const before = document.createElement("canvas");
        before.width = width;
        before.height = height;
        before.getContext("2d")!.drawImage(target.canvas, 0, 0);
        const start = performance.now();
        const step = (now: number) => {
          const share = (now - start) / FADE_MS;
          if (share >= 1) return finish();
          target.clearRect(0, 0, width, height);
          target.drawImage(before, 0, 0);
          target.globalAlpha = Math.max(0, share);
          target.drawImage(part, 0, 0, width, height);
          target.globalAlpha = 1;
          frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
      },
      () => undefined,
    );
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
    };
  }, [props.side, x, y, w, h, scale, levels, theme]);
  return <canvas ref={canvas} className={`figure ${props.className ?? ""}`} width={Math.round(w * scale)} height={Math.round(h * scale)} aria-hidden="true" />;
}

const useDrawn = () => useStore().profile.figure_style === "drawn";

let figures: Promise<void> | null = null;

/**
 * Puts the two drawings in the page once, only when a figure is first shown. Every figure then
 * refers to them, so a list of twenty workouts does not carry twenty copies. Their classes get a
 * prefix because styles.css colours them from there.
 */
function loadFigures(): Promise<void> {
  figures ??= Promise.all([import("../assets/body-front.svg?raw"), import("../assets/body-back.svg?raw")]).then(([front, back]) => {
    const symbol = (side: Side, svg: string) =>
      `<symbol id="figure-${side}" viewBox="0 0 558 1372">${svg
        .slice(svg.indexOf(">", svg.indexOf("<svg")) + 1, svg.lastIndexOf("</svg>"))
        .replace(/class="/g, 'class="fig-')}</symbol>`;
    const holder = document.createElement("div");
    holder.className = "sprite";
    holder.setAttribute("aria-hidden", "true");
    holder.innerHTML = `<svg>${symbol("front", front.default)}${symbol("back", back.default)}</svg>`;
    document.body.append(holder);
  });
  return figures;
}

function useFigures(wanted: boolean): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!wanted) return;
    let alive = true;
    loadFigures().then(
      () => alive && setReady(true),
      () => {
        figures = null;
      },
    );
    return () => {
      alive = false;
    };
  }, [wanted]);
  return ready;
}

/** Muscle colours as CSS variables; `full` sets or more give the full colour. */
function colours(sets: Record<string, number>, full: number): CSSProperties {
  const style: Record<string, string> = {};
  for (const [part, level] of Object.entries(figureLevels(sets, full))) {
    if (level > 0) style[`--m-${part}`] = `color-mix(in srgb, var(--accent) ${Math.round(25 + 75 * level)}%, var(--muscle-low))`;
  }
  return style as CSSProperties;
}

function Figure(props: { side: Side; viewBox: string; className?: string; style?: CSSProperties }) {
  return (
    <svg className={`figure ${props.className ?? ""}`} viewBox={props.viewBox} style={props.style} aria-hidden="true">
      <use href={`#figure-${props.side}`} width="558" height="1372" />
    </svg>
  );
}

/** The part of the body that worked most, or null when no muscle is known. The hardest-worked muscle gets the full colour. */
export function FocusFigure(props: { sets: Record<string, number>; card?: boolean }) {
  const drawn = useDrawn();
  const ready = useFigures(drawn);
  const at = focus(props.sets);
  if (!at) return null;
  const most = Math.max(...Object.values(props.sets));
  const whole = at.zone === "full" ? "whole" : "";
  if (!drawn) {
    const box = RENDERED[props.card ? "card" : "tile"][at.zone];
    return <Rendered side={at.side} box={box} width={props.card ? 248 : 60} levels={figureLevels(props.sets, most)} className={whole} />;
  }
  if (!ready) return null;
  return (
    <Figure
      side={at.side}
      viewBox={VIEW_BOX[at.zone]}
      className={whole}
      style={colours(props.sets, most)}
    />
  );
}

/** Front and back of the body with each muscle coloured by the work it got. */
export function BodyMap(props: { sets: Record<string, number>; full: number }) {
  const t = useT();
  const drawn = useDrawn();
  const ready = useFigures(drawn);
  const style = colours(props.sets, props.full);
  const levels = figureLevels(props.sets, props.full);
  if (drawn && !ready) return null;
  return (
    <>
      <div className="bodies">
        {(["front", "back"] as const).map((side) =>
          drawn ? (
            <Figure key={side} side={side} viewBox="0 0 558 1372" style={style} />
          ) : (
            <Rendered key={side} side={side} box={[0, 0, RENDERED.width, RENDERED.height]} width={200} levels={levels} />
          ),
        )}
      </div>
      <div className="scale-note">
        <span>0</span>
        <span className="scale" />
        <span>
          {props.full}+ {t("home.sets")}
        </span>
      </div>
    </>
  );
}
