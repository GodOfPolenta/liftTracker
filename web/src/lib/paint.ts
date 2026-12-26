// SPDX-License-Identifier: AGPL-3.0-or-later
// Colours the muscles of the rendered figure (`src/assets/figure-*.webp`): the map picture beside it
// holds, for each pixel, the number of its muscle, CLOTH higher where dark clothes cover it. Pure functions.

/** Muscles of the map by number, from 1; 0 is no muscle. */
export const MUSCLES = [
  "adductors",
  "biceps",
  "biceps-femoris",
  "brachialis",
  "brachioradialis",
  "deltoid-ant",
  "deltoid-lat",
  "deltoid-post",
  "erector-spinae",
  "forearm-extensors",
  "forearm-flexors",
  "gastrocnemius",
  "gluteus-maximus",
  "gluteus-medius",
  "infraspinatus",
  "latissimus",
  "neck",
  "obliques",
  "pectoralis",
  "peroneus",
  "rectus-abdominis",
  "rectus-femoris",
  "sartorius",
  "semitendinosus",
  "serratus",
  "soleus",
  "tensor-fasciae",
  "teres-major",
  "tibialis-anterior",
  "trapezius",
  "triceps",
  "vastus-lateralis",
  "vastus-medialis",
] as const;

/** Added to the number of a muscle under the clothes of the woman. */
const CLOTH = 100;
/** Dark clothes are lightened where a muscle worked, or its colour would stay almost black: added to and share kept of a pixel. */
const LIFT = { add: 70, keep: 0.9 };

type Rgb = readonly [number, number, number];

/** The accent colour of each theme, and how bright the body stays: on a dark page it steps back. */
export const THEMES: Record<"light" | "dark", { accent: Rgb; body: number }> = {
  light: { accent: [236, 58, 28], body: 1 },
  dark: { accent: [250, 72, 46], body: 0.6 },
};

/** The figure is a light grey: without this a full colour would come out dull. */
const GAIN = 1.12;

/**
 * Multiplies the pixels (RGBA) of a figure by the colour of their muscle, so its fibres stay visible.
 * `map` is RGBA too, with the number of the muscle in the red channel; `levels` go from 0 to 1.
 */
export function paint(pixels: Uint8ClampedArray, map: Uint8ClampedArray, levels: Record<string, number>, theme: "light" | "dark"): void {
  const { accent, body } = THEMES[theme];
  const factor = [0, ...MUSCLES].map((name) => {
    const level = name === 0 ? 0 : (levels[name] ?? 0);
    if (level <= 0) return [body, body, body];
    const share = 0.35 + 0.65 * Math.min(1, level);
    return accent.map((c) => GAIN * (body * (1 - share) + (c / 255) * share));
  });
  for (let i = 0; i < pixels.length; i += 4) {
    const muscle = map[i]! % CLOTH;
    const f = factor[muscle] ?? factor[0]!;
    const lift = map[i]! > CLOTH && (levels[MUSCLES[muscle - 1]!] ?? 0) > 0;
    for (let c = 0; c < 3; c++) {
      const value = pixels[i + c]!;
      pixels[i + c] = (lift ? LIFT.add + LIFT.keep * value : value) * f[c]!;
    }
  }
}
