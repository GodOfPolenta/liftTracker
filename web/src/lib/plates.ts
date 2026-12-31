// SPDX-License-Identifier: AGPL-3.0-or-later
// Loads a gym's inventory can make (same rules as backend/src/lifttracker_backend/loads.py).

import type { Equipment, Exercise, Gym } from "./types";
import { markedIn, SAME_KG } from "./units";

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function round(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

function items(gym: Gym, kind: string): Equipment[] {
  return gym.equipment.filter((e) => e.kind === kind);
}

/** Of plates that never run out, the most a side can hold (docs/data-model.md, "Equipment"). */
const MAX_SIDE_KG = 250;
const SMALLEST_KG = 0.1;

export function isUnlimited(plate: Equipment): boolean {
  return plate.attributes.unlimited === true;
}

export function isKettlebell(item: Equipment): boolean {
  if (item.kind !== "fixed_weight") return false;
  // Some assistants write only the name.
  return item.attributes.subkind ? item.attributes.subkind === "kettlebell" : /kettlebell/i.test(item.name ?? "");
}

/** Kinds of equipment in a gym, for `possibleWith`: kettlebells count apart from the dumbbells of one weight. */
export function kindsIn(gym: Gym): Set<string> {
  return new Set(gym.equipment.map((e) => (isKettlebell(e) ? "kettlebell" : e.kind)));
}

/** An exercise that needs a kettlebell has `fixed_weight` alone; one with dumbbells names all their kinds, and `kettlebell` when that does too. */
export const withKettlebell = (exercise: Exercise) => exercise.equipment_kinds.length === 1 && exercise.equipment_kinds[0] === "fixed_weight";

/** Whether an exercise can be done with these kinds of equipment. */
export function possibleWith(kinds: ReadonlySet<string>, exercise: Exercise): boolean {
  if (withKettlebell(exercise)) return kinds.has("kettlebell");
  return exercise.equipment_kinds.length === 0 || exercise.equipment_kinds.some((k) => kinds.has(k));
}

interface SidePlate {
  mass: number;
  /** How many there are for one side: half of them, or Infinity. */
  count: number;
}

/** The plates for one side, heaviest first. */
function sidePlates(gym: Gym): SidePlate[] {
  const plates: SidePlate[] = [];
  for (const p of items(gym, "plate")) {
    const mass = num(p.attributes.mass_kg);
    if (mass === null || mass <= 0) continue;
    if (!isUnlimited(p)) plates.push({ mass, count: Math.floor((p.quantity || 1) / 2) });
    else if (mass >= SMALLEST_KG) plates.push({ mass, count: Infinity });
  }
  return plates.sort((a, b) => b.mass - a.mass);
}

const inPounds = (plate: SidePlate) => markedIn(plate.mass) === "imperial";

/** Nobody mixes the two units on a bar where plates never run out: what one unit makes, and what the other does. */
function kits(plates: SidePlate[]): SidePlate[][] {
  const counted = plates.filter((p) => p.count !== Infinity);
  const endless = plates.filter((p) => p.count === Infinity);
  const units = [endless.filter((p) => !inPounds(p)), endless.filter(inPounds)].filter((k) => k.length > 0);
  return units.length === 0 ? [counted] : units.map((k) => [...counted, ...k].sort((a, b) => b.mass - a.mass));
}

function sums(plates: SidePlate[]): number[] {
  let set = new Set<number>([0]);
  for (const { mass, count } of plates) {
    if (count === Infinity) continue;
    for (let i = 0; i < count; i++) {
      const next = new Set(set);
      for (const s of set) next.add(round(s + mass));
      set = next;
    }
  }
  const all = [...set].sort((a, b) => a - b);
  const endless = plates.filter((p) => p.count === Infinity);
  if (endless.length === 0) return all;
  // By hundredth of a kg: what is already there has been, or will be, followed from there on.
  const key = (v: number) => Math.round(v * 100);
  const reached = new Map(all.map((s) => [key(s), s]));
  for (const { mass } of [...endless].reverse())
    for (const start of [...reached.values()])
      for (let v = round(start + mass); v <= MAX_SIDE_KG + 1e-6 && !reached.has(key(v)); v = round(v + mass)) reached.set(key(v), v);
  // Pounds are rounded in kg: the same plates in another order must not count as another load.
  const kept: number[] = [];
  for (const v of [...reached.values()].sort((a, b) => a - b)) if (kept.length === 0 || v - kept.at(-1)! >= SAME_KG) kept.push(v);
  return kept;
}

function sideSums(gym: Gym): number[] {
  return [...new Set(kits(sidePlates(gym)).flatMap(sums))].sort((a, b) => a - b);
}

export function barbells(gym: Gym): { id: string; name: string; bar_kg: number }[] {
  return items(gym, "barbell").flatMap((b) => {
    const bar = num(b.attributes.bar_kg);
    return bar === null ? [] : [{ id: b.id, name: b.name, bar_kg: bar }];
  });
}

export function barbellTotals(gym: Gym, barKg?: number): number[] {
  const side = sideSums(gym);
  const bars = barKg === undefined ? barbells(gym).map((b) => b.bar_kg) : [barKg];
  const totals = new Set<number>();
  for (const bar of bars) for (const s of side) totals.add(round(bar + 2 * s));
  return [...totals].sort((a, b) => a - b);
}

export function plateSideLoads(gym: Gym): number[] {
  return sideSums(gym);
}

export function dumbbellLoads(gym: Gym): number[] {
  const loads = new Set<number>();
  for (const d of items(gym, "fixed_weight")) {
    const mass = num(d.attributes.mass_kg);
    if (mass !== null && !isKettlebell(d)) loads.add(round(mass));
  }
  for (const d of items(gym, "adjustable_dumbbell")) {
    const low = num(d.attributes.min_kg);
    const high = num(d.attributes.max_kg);
    const step = num(d.attributes.increment_kg);
    if (low === null || high === null || step === null || step <= 0) continue;
    for (let v = low; v <= high + SAME_KG; v += step) loads.add(round(v));
  }
  for (const d of items(gym, "dumbbell_handle")) {
    const handle = num(d.attributes.handle_kg);
    if (handle === null) continue;
    for (const s of sideSums(gym)) loads.add(round(handle + 2 * s));
  }
  return [...loads].sort((a, b) => a - b);
}

/**
 * Plates to put on each side to reach `total` on a bar of `barKg`, heaviest first,
 * or null when the inventory cannot make it exactly.
 */
export function platesPerSide(gym: Gym, total: number, barKg: number): number[] | null {
  const target = (total - barKg) / 2;
  if (target < -SAME_KG) return null;
  for (const plates of kits(sidePlates(gym))) {
    const found = pickPlates(plates, target);
    if (found) return found;
  }
  return null;
}

function pickPlates(plates: SidePlate[], target: number): number[] | null {
  // What cannot be made from here on, so that it is not tried again.
  const failed = new Set<string>();
  const pick = (index: number, left: number): number[] | null => {
    if (Math.abs(left) < SAME_KG) return [];
    const plate = plates[index];
    if (left < 0 || !plate) return null;
    const key = `${index} ${left.toFixed(3)}`;
    if (failed.has(key)) return null;
    for (let n = Math.min(plate.count, Math.floor((left + SAME_KG) / plate.mass)); n >= 0; n--) {
      const rest = pick(index + 1, left - n * plate.mass);
      if (rest) return [...Array<number>(n).fill(plate.mass), ...rest];
    }
    failed.add(key);
    return null;
  };
  return pick(0, target);
}

/** The next achievable load above (`direction` 1) or below (-1) `current`; falls back to a fixed step. */
export function stepLoad(loads: number[], current: number | null, direction: 1 | -1, fallbackStep = 2.5): number {
  const value = current ?? 0;
  if (loads.length === 0) return Math.max(0, round(value + direction * fallbackStep));
  if (direction === 1) return loads.find((l) => l > value + SAME_KG) ?? value;
  return [...loads].reverse().find((l) => l < value - SAME_KG) ?? value;
}

/** The step of the machine or cable an exercise uses, when the gym says one; null otherwise. */
export function machineStep(gym: Gym | undefined, exercise: Exercise | undefined): number | null {
  const kinds = ["cable_stack", "machine"].filter((k) => exercise?.equipment_kinds.includes(k));
  const steps = new Set(gym?.equipment.filter((e) => kinds.includes(e.kind)).map((e) => num(e.attributes.increment_kg)));
  const step = steps.size === 1 ? [...steps][0]! : null;
  return step !== null && step > 0 ? step : null;
}

/** The most that machine or cable can hold, when the gym says it. */
export function machineTop(gym: Gym | undefined, exercise: Exercise): number {
  const tops = gym?.equipment.filter((e) => ["cable_stack", "machine"].includes(e.kind) && exercise.equipment_kinds.includes(e.kind)).flatMap((e) => num(e.attributes.max_kg) ?? []);
  return tops?.length ? Math.max(...tops) : Infinity;
}

const DUMBBELL = ["fixed_weight", "dumbbell_handle", "adjustable_dumbbell"];

/** With two kettlebells the load is written for both, or for one: the weights there are do not say it. */
const TWO_KETTLEBELLS = /^(Double|Alternating|Two-Arm)_|Two_Kettlebells|Seesaw|Thruster/;

function kettlebellLoads(gym: Gym): number[] {
  const loads = gym.equipment.filter(isKettlebell).flatMap((e) => num(e.attributes.mass_kg) ?? []);
  return [...new Set(loads)].sort((a, b) => a - b);
}

/** The loads the gym can make for an exercise, in the exercise's own load mode; empty when unknown. */
export function loadsFor(gym: Gym | undefined, exercise: Exercise | undefined): number[] {
  if (!gym || !exercise) return [];
  const mode = exercise.default_load_mode;
  if (mode === "total" && exercise.equipment_kinds.includes("barbell")) return barbellTotals(gym);
  if (mode === "total" && withKettlebell(exercise) && !TWO_KETTLEBELLS.test(exercise.source_ref ?? "")) return kettlebellLoads(gym);
  if (mode === "per_hand" && withKettlebell(exercise) && gym.equipment.some(isKettlebell)) return kettlebellLoads(gym);
  if (mode === "per_hand" && exercise.equipment_kinds.some((k) => DUMBBELL.includes(k))) return dumbbellLoads(gym);
  if (mode === "per_side") return plateSideLoads(gym);
  return [];
}
