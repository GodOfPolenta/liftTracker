// SPDX-License-Identifier: AGPL-3.0-or-later
// The exercises shown in two ways, on the machine of a gym or on other equipment, and which one a person sees
// (docs/data-model.md, `animation_gears`). Only pictures and points change: loads and records are of the exercise.
import type { AnimationGear, Profile } from "./types";

/** What stands beside the machine, by `source_ref`: it names the two choices (`version.*` in the texts). */
export const VERSIONS: Record<string, "jammer" | "bench" | "floor" | "uphill"> = {
  Leverage_Chest_Press: "jammer",
  Leverage_Incline_Chest_Press: "jammer",
  Leverage_Shoulder_Press: "jammer",
  Leverage_Iso_Row: "jammer",
  Leg_Press: "jammer",
  Leg_Extensions: "bench",
  Lying_Leg_Curls: "bench",
  Seated_Cable_Rows: "floor",
  Walking_Treadmill: "uphill",
};

/** The version chosen for the exercise, else the one of the whole profile. */
export function gearOf(profile: Pick<Profile, "animation_gear" | "animation_gears">, exercise?: { source_ref?: string | null }): AnimationGear {
  return (exercise?.source_ref && profile.animation_gears?.[exercise.source_ref]) || profile.animation_gear || "home";
}
