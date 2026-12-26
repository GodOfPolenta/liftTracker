// SPDX-License-Identifier: AGPL-3.0-or-later
// Numbers added and rounded as the backend does, so that both sides show the same.

/** Rounds as Python does: an exact half goes to the even digit. */
export function round(value: number, digits = 0): number {
  const twice = value * 2 ** (digits + 1);
  if (Number.isInteger(twice) && twice % 2 !== 0) {
    const below = Math.floor(value * 10 ** digits);
    return (below % 2 === 0 ? below : below + 1) / 10 ** digits;
  }
  return Number(value.toFixed(digits));
}

/** Adds as Python's `sum` does, without losing the small digits. */
export function sum(values: Iterable<number>): number {
  let total = 0;
  let lost = 0;
  for (const v of values) {
    const next = total + v;
    lost += Math.abs(total) >= Math.abs(v) ? total - next + v : v - next + total;
    total = next;
  }
  return total + lost;
}
