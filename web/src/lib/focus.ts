// SPDX-License-Identifier: AGPL-3.0-or-later
// Which part of the body figure stands for a workout: the icon shows the area that worked most.

export type Side = "front" | "back";
export type Zone = "upper" | "lower" | "full";

/** Where each catalog muscle is seen on the figure; a muscle seen from both sides counts half on each. */
const PLACE: Record<string, [Side | "both", "upper" | "lower"]> = {
  abdominals: ["front", "upper"],
  abductors: ["back", "lower"],
  adductors: ["front", "lower"],
  biceps: ["front", "upper"],
  calves: ["back", "lower"],
  chest: ["front", "upper"],
  forearms: ["both", "upper"],
  glutes: ["back", "lower"],
  hamstrings: ["back", "lower"],
  lats: ["back", "upper"],
  "lower back": ["back", "upper"],
  "middle back": ["back", "upper"],
  neck: ["both", "upper"],
  quadriceps: ["front", "lower"],
  shoulders: ["both", "upper"],
  traps: ["back", "upper"],
  triceps: ["both", "upper"],
};

/** The muscles that lead decide: secondary work spread over the body must not pull the icon to the whole figure. */
const SPREAD = 0.35;

/** View and area with the most sets, the whole figure when upper and lower body share the work, null with no known muscle. */
export function focus(sets: Record<string, number>): { side: Side; zone: Zone } | null {
  const sum = { upper: { front: 0, back: 0 }, lower: { front: 0, back: 0 } };
  for (const [muscle, count] of Object.entries(sets)) {
    const place = PLACE[muscle];
    if (!place) continue;
    const [side, zone] = place;
    if (side !== "back") sum[zone].front += side === "both" ? count / 2 : count;
    if (side !== "front") sum[zone].back += side === "both" ? count / 2 : count;
  }
  const upper = sum.upper.front + sum.upper.back;
  const lower = sum.lower.front + sum.lower.back;
  if (upper + lower === 0) return null;
  const spread = Math.min(upper, lower) / (upper + lower) >= SPREAD;
  const zone: Zone = spread ? "full" : upper >= lower ? "upper" : "lower";
  const front = spread ? sum.upper.front + sum.lower.front : sum[zone as "upper" | "lower"].front;
  const back = spread ? sum.upper.back + sum.lower.back : sum[zone as "upper" | "lower"].back;
  return { side: front >= back ? "front" : "back", zone };
}

/** Part of the 558 × 1372 figure each area shows, as an SVG viewBox. */
export const VIEW_BOX: Record<Zone, string> = {
  upper: "9 150 540 540",
  lower: "9 640 540 540",
  full: "-407 0 1372 1372",
};
