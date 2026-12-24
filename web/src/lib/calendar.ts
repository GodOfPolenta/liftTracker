// SPDX-License-Identifier: AGPL-3.0-or-later
// The year of training as a grid of days (docs/design.md, "Pictures"). Pure functions.

import { monday } from "./plan";

export interface CalendarDay {
  date: Date;
  /** Local date, as the server writes it: "2026-12-24". */
  key: string;
  value: number;
  /** 0 is nothing, 4 the days that count most. */
  level: number;
}

export interface Calendar {
  /** One column a week, oldest first, each from Monday; the days still to come are left out. */
  weeks: CalendarDay[][];
  /** Where each month starts, for the labels above the columns. */
  months: { week: number; date: Date }[];
}

export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** The three values that split the days with training into four groups of the same size: each person has their own scale. */
export function quartiles(values: number[]): [number, number, number] {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)] ?? 0;
  return [at(0.25), at(0.5), at(0.75)];
}

export function levelOf(value: number, limits: readonly number[]): number {
  return value > 0 ? 1 + limits.filter((limit) => value > limit).length : 0;
}

/** `back` moves the 53 weeks shown that many years of 52 weeks into the past. */
export function calendar(values: Map<string, number>, today: Date, back = 0): Calendar {
  const weeks = 53;
  const first = monday(today, weeks - 1 + 52 * back);
  const last = dayKey(today);
  const grid: CalendarDay[][] = [];
  for (let w = 0; w < weeks; w++) {
    const column: CalendarDay[] = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + 7 * w + d);
      const key = dayKey(date);
      if (key > last) break;
      column.push({ date, key, value: values.get(key) ?? 0, level: 0 });
    }
    grid.push(column);
  }
  const limits = quartiles(grid.flat().map((day) => day.value));
  for (const day of grid.flat()) day.level = levelOf(day.value, limits);
  const months = grid.flatMap((column, week) => {
    const start = column.find((day) => day.date.getDate() === 1);
    return start ? [{ week, date: start.date }] : [];
  });
  return { weeks: grid, months };
}
