// SPDX-License-Identifier: AGPL-3.0-or-later
// The English instructions of the catalog are written in pounds, inches, feet and miles. For who chose metric
// units their measures are turned into round metric ones (docs/design.md, "Units"). Texts without them stay as they are.

const WORDS: Record<string, number> = { one: 1, an: 1, two: 2, three: 3, "three and a half": 3.5, four: 4, five: 5, six: 6, eight: 8, ten: 10, twelve: 12 };
const NUMBER = String.raw`\d+(?:\.\d+)?|three and a half|(?:one|an|two|three|four|five|six|eight|ten|twelve)\b`;
const AMOUNT = String.raw`\b(${NUMBER})(?:\s*(?:-|–|to|or)\s*(${NUMBER}))?`;

const value = (text: string) => WORDS[text.toLowerCase()] ?? Number(text);
const near = (n: number, step: number) => Math.round(n / step) * step;

/** As someone would say it: nobody stands 60.96 cm from a bench. */
const roundCm = (cm: number) => (cm < 5 ? near(cm, 0.5) : cm < 14 ? Math.round(cm) : near(cm, 5));
const roundM = (m: number) => (m < 5 ? near(m, 0.5) : Math.round(m));
const roundKg = (kg: number) => (kg < 9 ? near(kg, 2.5) : near(kg, 5));

function said(from: number, to: number | null, round: (n: number) => number, unit: string): string {
  const [a, b] = [round(from), to === null ? null : round(to)];
  return `${a}${b !== null && b !== a ? `–${b}` : ""} ${unit}`;
}

/** Measures without a number: "a few inches". */
const VAGUE: [RegExp, string][] = [
  [/\ba couple (?:of )?inches\b/gi, "about 5 cm"],
  [/\ba few inches\b/gi, "a few centimetres"],
  [/\ba couple (?:of )?feet\b/gi, "about 60 cm"],
  [/\ba few feet\b/gi, "about a metre"],
  [/\bseveral feet\b/gi, "a metre or two"],
  [/\ba yard or two\b/gi, "a metre or two"],
];

export function metricText(text: string): string {
  let out = text;
  for (const [found, words] of VAGUE) out = out.replace(found, words);
  // "about about 5 cm"
  out = out.replace(/\b(about|around) about\b/gi, "$1");
  const turn = (unit: string, words: (from: number, to: number | null) => string) => {
    out = out.replace(new RegExp(`${AMOUNT}[\\s-]*(?:${unit})\\b`, "gi"), (_, a: string, b?: string) => words(value(a), b ? value(b) : null));
  };
  turn("lbs?|pounds?", (a, b) => said(a * 0.4536, b && b * 0.4536, roundKg, "kg"));
  turn("inch(?:es)?", (a, b) => said(a * 2.54, b && b * 2.54, roundCm, "cm"));
  turn("miles? per hour|mph", (a, b) => said(a * 1.609, b && b * 1.609, (n) => near(n, 0.5), "km/h"));
  turn("yards?", (a, b) => said(a * 0.9144, b && b * 0.9144, roundM, "m"));
  // "one foot" is one of the two that stand on the floor: only digits are a measure.
  out = out.replace(/\b(\d+)(?:\s*(?:-|–|to)\s*(\d+))?[\s-]*(?:feet|foot|ft)\b/gi, (_, a: string, b?: string) => {
    const [from, to] = [Number(a), b ? Number(b) : null];
    return (to ?? from) <= 3 ? said(from * 30, to && to * 30, near10, "cm") : said(from * 0.3048, to && to * 0.3048, roundM, "m");
  });
  return out;
}

const near10 = (n: number) => near(n, 10);
