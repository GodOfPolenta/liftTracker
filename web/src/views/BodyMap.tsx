// SPDX-License-Identifier: AGPL-3.0-or-later
import { type CSSProperties, useEffect, useState } from "react";
import { focus, type Side, VIEW_BOX } from "../lib/focus";
import { figureLevels } from "../lib/muscles";
import { useT } from "../ui";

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

function useFigures(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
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
  }, []);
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
export function FocusFigure(props: { sets: Record<string, number>; className?: string }) {
  const ready = useFigures();
  const at = focus(props.sets);
  if (!at || !ready) return null;
  return (
    <Figure
      side={at.side}
      viewBox={VIEW_BOX[at.zone]}
      className={`${props.className ?? ""} ${at.zone === "full" ? "whole" : ""}`}
      style={colours(props.sets, Math.max(...Object.values(props.sets)))}
    />
  );
}

/** Front and back of the body with each muscle coloured by the work it got. */
export function BodyMap(props: { sets: Record<string, number>; full: number }) {
  const t = useT();
  const ready = useFigures();
  const style = colours(props.sets, props.full);
  if (!ready) return null;
  return (
    <>
      <div className="bodies">
        <Figure side="front" viewBox="0 0 558 1372" style={style} />
        <Figure side="back" viewBox="0 0 558 1372" style={style} />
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
