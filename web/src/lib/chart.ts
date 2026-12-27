// SPDX-License-Identifier: AGPL-3.0-or-later
// Geometry for the small charts: pure numbers in, positions out.

/** Three to five round axis values that cover [min, max]; a bar chart passes fromZero. */
export function ticks(min: number, max: number, fromZero = false): number[] {
  let low = fromZero ? Math.min(0, min) : min;
  let high = max;
  if (high === low) {
    high += 1;
    low = fromZero ? low : low - 1;
  }
  const rough = (high - low) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power;
  const first = Math.floor(low / step) * step;
  const result: number[] = [];
  for (let v = first; v < high + step - 1e-9; v += step) result.push(Math.round(v * 1000) / 1000);
  return result;
}

export interface Scale {
  ticks: number[];
  /** Vertical position of a value, 0 at the top of the plot and `height` at the bottom. */
  y(value: number): number;
  /** Horizontal centre of the item at `index` out of `count`, spread evenly. */
  x(index: number): number;
}

/** `span` is the least the axis covers, so that a difference of nothing is not drawn as a cliff. */
export function scale(values: number[], width: number, height: number, fromZero = false, span = 0): Scale {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const more = Math.max(0, span - (max - min)) / 2;
  // Never below zero for values that are not.
  const down = min >= 0 ? Math.min(more, min) : more;
  const marks = fromZero ? ticks(min, max, true) : ticks(min - down, max + more);
  const low = marks[0]!;
  const high = marks[marks.length - 1]!;
  const slot = width / Math.max(1, values.length);
  return {
    ticks: marks,
    y: (value) => height - ((value - low) / (high - low)) * height,
    x: (index) => slot * (index + 0.5),
  };
}
