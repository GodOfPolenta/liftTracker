// SPDX-License-Identifier: AGPL-3.0-or-later
// Metric or imperial (docs/design.md, "Units"). Everything is stored and computed in kg, metres and m/s: only here
// a number is turned into what a person reads or types. A value that is only shown is never written back.

import { kg as written } from "./format";
import type { Profile } from "./types";

export type System = "metric" | "imperial";

const KG_PER_LB = 0.45359237;
const M_PER_MILE = 1609.344;
/** Two loads closer than this are the same plates on the bar: pounds are never whole in kg. */
export const SAME_KG = 0.005;

const to = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

/** Pounds as they are written on plates: quarters when the load is one of them (47.5, 6.25), else one decimal. */
function pounds(kg: number): number {
  const lb = kg / KG_PER_LB;
  const quarter = Math.round(lb * 4) / 4;
  return Math.abs(lb - quarter) < 0.02 ? quarter : to(lb, 1);
}

/** Kilograms as stored; a load made in pounds has more decimals than anyone reads. */
function kilograms(kg: number): number {
  return Math.abs(kg - to(kg, 3)) < 1e-9 ? kg : to(kg, 2);
}

/** The unit a weight is marked in, told from its value: round in kg, or a quarter of a pound. Null when it is neither. */
export function markedIn(kg: number): System | null {
  if (Math.abs(kg - to(kg, 2)) < 1e-6) return "metric";
  const quarters = (kg / KG_PER_LB) * 4;
  return Math.abs(quarters - Math.round(quarters)) < 1e-3 ? "imperial" : null;
}

export interface Units {
  system: System;
  locale: string;
  /** Names of the units: "kg" or "lb", "km" or "mi", "km/h" or "mph". */
  mass: string;
  distance: string;
  speed: string;
  /** A plain number, in the way the language writes it. */
  number(value: number): string;
  /** A stored load in the unit it is shown and typed in, and back. `makes` are the loads the gym can make: one that
   *  reads like the number typed is meant exactly. */
  shownLoad(kg: number): number;
  storedLoad(value: number, makes?: readonly number[]): number;
  shownDistance(metres: number): number;
  storedDistance(value: number): number;
  shownSpeed(mps: number): number;
  /** A mass nobody put on a bar: body weight, an estimated 1RM. */
  shownWeight(kg: number): number;
  weight(kg: number): string;
  /** "60 kg", "135 lb"; `total` for volumes, where decimals say nothing. */
  load(kg: number): string;
  /** A piece of equipment as it is marked, whatever the person reads: "45 lb" for a plate in pounds. */
  marked(kg: number): string;
  shownTotal(kg: number): number;
  total(kg: number): string;
  /** The volume of several weeks, short enough for a small space: "86.4 t", "190k lb". */
  sum(kg: number): string;
  far(metres: number): string;
  fast(mps: number): string;
  /** A climb: "120 m", "394 ft". */
  high(metres: number): string;
  /** How much a load changes at a time when the gym does not say which ones it can make, in kg. */
  stepKg: number;
}

export function unitsOf(profile: Pick<Profile, "unit_system">, locale: string): Units {
  const imperial = profile.unit_system === "imperial";
  const mass = imperial ? "lb" : "kg";
  const distance = imperial ? "mi" : "km";
  const speed = imperial ? "mph" : "km/h";
  const number = (value: number) => written(value, locale);
  const shownLoad = (kg: number) => (imperial ? pounds(kg) : kilograms(kg));
  const shownWeight = (kg: number) => (imperial ? to(kg / KG_PER_LB, 1) : kg);
  const shownTotal = (kg: number) => Math.round(imperial ? kg / KG_PER_LB : kg);
  const shownDistance = (m: number) => to(m / (imperial ? M_PER_MILE : 1000), 2);
  const shownSpeed = (mps: number) => to((mps * 3600) / (imperial ? M_PER_MILE : 1000), 1);
  return {
    system: imperial ? "imperial" : "metric",
    locale,
    mass,
    distance,
    speed,
    number,
    shownLoad,
    storedLoad: (value, makes = []) =>
      makes.find((kg) => Math.abs(shownLoad(kg) - value) < 0.001) ?? (imperial ? to(value * KG_PER_LB, 5) : value),
    shownDistance,
    storedDistance: (value) => Math.round(value * (imperial ? M_PER_MILE : 1000)),
    shownSpeed,
    shownWeight,
    weight: (kg) => `${number(shownWeight(kg))} ${mass}`,
    load: (kg) => `${number(shownLoad(kg))} ${mass}`,
    marked: (kg) => {
      const pounded = (markedIn(kg) ?? (imperial ? "imperial" : "metric")) === "imperial";
      return `${number(pounded ? pounds(kg) : kilograms(kg))} ${pounded ? "lb" : "kg"}`;
    },
    shownTotal,
    total: (kg) => `${number(shownTotal(kg))} ${mass}`,
    sum: (kg) => {
      const total = shownTotal(kg);
      if (total < 10_000) return `${number(total)} ${mass}`;
      return imperial ? `${number(to(total / 1000, total < 100_000 ? 1 : 0))}k lb` : `${number(to(total / 1000, 1))} t`;
    },
    far: (metres) => `${number(shownDistance(metres))} ${distance}`,
    fast: (mps) => `${number(shownSpeed(mps))} ${speed}`,
    high: (metres) => (imperial ? `${number(Math.round(metres / 0.3048))} ft` : `${number(Math.round(metres))} m`),
    stepKg: imperial ? to(5 * KG_PER_LB, 5) : 2.5,
  };
}
