// SPDX-License-Identifier: AGPL-3.0-or-later
import { type CSSProperties, useEffect, useState } from "react";
import { figureLevels } from "../lib/muscles";
import { useT } from "../ui";

let figures: Promise<[string, string]> | null = null;
/** The drawings are large: fetched once, only when a map is shown. */
function loadFigures(): Promise<[string, string]> {
  figures ??= Promise.all([import("../assets/body-front.svg?raw"), import("../assets/body-back.svg?raw")]).then(
    ([front, back]) => [front.default, back.default],
  );
  return figures;
}

/** Front and back of the body with each muscle coloured by the work it got. `full` sets or more give the full colour. */
export function BodyMap(props: { sets: Record<string, number>; full: number }) {
  const t = useT();
  const [svg, setSvg] = useState<[string, string] | null>(null);
  useEffect(() => {
    let alive = true;
    loadFigures().then(
      (f) => alive && setSvg(f),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);
  if (!svg) return null;
  const style: Record<string, string> = {};
  for (const [part, level] of Object.entries(figureLevels(props.sets, props.full))) {
    if (level > 0) style[`--m-${part}`] = `color-mix(in srgb, var(--accent) ${Math.round(25 + 75 * level)}%, var(--muscle))`;
  }
  return (
    <figure className="bodymap" style={style as CSSProperties}>
      <div className="bodies" aria-hidden="true">
        <div dangerouslySetInnerHTML={{ __html: svg[0] }} />
        <div dangerouslySetInnerHTML={{ __html: svg[1] }} />
      </div>
      <figcaption className="muted">
        <span>0</span>
        <span className="scale" />
        <span>
          {props.full}+ {t("home.sets")}
        </span>
      </figcaption>
    </figure>
  );
}
