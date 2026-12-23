// SPDX-License-Identifier: AGPL-3.0-or-later
// Which side of the body stands for a workout: the one whose muscles worked most.

export type Side = "front" | "back";

/** Where each catalog muscle is seen on the figure; a muscle seen from both sides counts half on each. */
const PLACE: Record<string, Side | "both"> = {
  abdominals: "front",
  abductors: "back",
  adductors: "front",
  biceps: "front",
  calves: "back",
  chest: "front",
  forearms: "both",
  glutes: "back",
  hamstrings: "back",
  lats: "back",
  "lower back": "back",
  "middle back": "back",
  neck: "both",
  quadriceps: "front",
  shoulders: "both",
  traps: "back",
  triceps: "both",
};

/** The side of the body with the most sets, or null when no muscle is known. */
export function mainSide(sets: Record<string, number>): Side | null {
  let front = 0;
  let back = 0;
  for (const [muscle, count] of Object.entries(sets)) {
    const side = PLACE[muscle];
    if (!side) continue;
    if (side !== "back") front += side === "both" ? count / 2 : count;
    if (side !== "front") back += side === "both" ? count / 2 : count;
  }
  if (front + back === 0) return null;
  return front >= back ? "front" : "back";
}

/** Size of the rendered figure. */
export const RENDERED = { width: 664, height: 1371 };
