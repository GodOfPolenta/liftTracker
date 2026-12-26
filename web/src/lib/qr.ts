// SPDX-License-Identifier: AGPL-3.0-or-later
// QR codes (ISO/IEC 18004) for an address: bytes, error correction level M, versions 1 to 10. Written here
// because the web app takes no other runtime dependency (ADR 0016).

/** By version: error correction codewords per block, blocks, data codewords of the shorter blocks, blocks one longer. */
const BLOCKS = [
  [10, 1, 16, 0], [16, 1, 28, 0], [26, 1, 44, 0], [18, 2, 32, 0], [24, 2, 43, 0],
  [16, 4, 27, 0], [18, 4, 31, 0], [22, 4, 38, 2], [22, 5, 36, 2], [26, 5, 43, 1],
] as const;
const ALIGNMENT = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

/** Product in GF(256) with the polynomial of QR codes. */
function times(a: number, b: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) z = (z << 1) ^ ((z >>> 7) * 0x11d) ^ (((b >>> i) & 1) * a);
  return z;
}

function corrections(data: number[], count: number): number[] {
  const divisor = [...Array<number>(count - 1).fill(0), 1];
  let root = 1;
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < count; j++) divisor[j] = times(divisor[j]!, root) ^ (divisor[j + 1] ?? 0);
    root = times(root, 2);
  }
  const rest = Array<number>(count).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift()!;
    rest.push(0);
    divisor.forEach((d, i) => (rest[i]! ^= times(d, factor)));
  }
  return rest;
}

/** The codewords in the order they are drawn, and the version they need. */
function codewords(text: string): { version: number; bytes: number[] } {
  const data = [...new TextEncoder().encode(text)];
  const version = BLOCKS.findIndex(([, blocks, size, longer], i) => data.length + (i < 9 ? 2 : 3) <= blocks * size + longer) + 1;
  if (version === 0) throw new Error("too long for a QR code");
  const [ec, blocks, size, longer] = BLOCKS[version - 1]!;
  const capacity = blocks * size + longer;
  let bits = "0100" + data.length.toString(2).padStart(version < 10 ? 8 : 16, "0");
  for (const b of data) bits += b.toString(2).padStart(8, "0");
  bits += "0".repeat(Math.min(4, capacity * 8 - bits.length));
  bits += "0".repeat((8 - (bits.length % 8)) % 8);
  const all = bits.match(/.{8}/g)!.map((b) => parseInt(b, 2));
  for (let pad = 0xec; all.length < capacity; pad ^= 0xec ^ 0x11) all.push(pad);

  const parts: number[][] = [];
  for (let i = 0, at = 0; i < blocks; i++) {
    const length = size + (i >= blocks - longer ? 1 : 0);
    parts.push(all.slice(at, at + length));
    at += length;
  }
  const checks = parts.map((p) => corrections(p, ec));
  const bytes: number[] = [];
  for (let i = 0; i <= size; i++) for (const p of parts) if (i < p.length) bytes.push(p[i]!);
  for (let i = 0; i < ec; i++) for (const c of checks) bytes.push(c[i]!);
  return { version, bytes };
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** How hard a pattern is to read, with the four rules of the standard: the lowest mask is used. */
function penalty(m: boolean[][]): number {
  const n = m.length;
  let score = 0;
  const lines = [...m, ...m.map((_, x) => m.map((row) => row[x]!))].map((l) => l.map((d) => (d ? "1" : "0")).join(""));
  for (const line of lines) {
    for (const run of line.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
    for (let i = 0; i + 11 <= n; i++) if (["10111010000", "00001011101"].includes(line.slice(i, i + 11))) score += 40;
  }
  for (let y = 1; y < n; y++) {
    for (let x = 1; x < n; x++) {
      const c = m[y]![x];
      if (c === m[y - 1]![x] && c === m[y]![x - 1] && c === m[y - 1]![x - 1]) score += 3;
    }
  }
  const dark = m.flat().filter(Boolean).length / (n * n);
  return score + 10 * Math.floor(Math.abs(dark * 100 - 50) / 5);
}

/** Rows of modules, true where dark, without the quiet zone of 4 modules around them. */
export function qrCode(text: string): boolean[][] {
  const { version, bytes } = codewords(text);
  const n = version * 4 + 17;
  const m = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const fixed = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const put = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= n || y >= n) return;
    m[y]![x] = dark;
    fixed[y]![x] = true;
  };
  for (let i = 0; i < n; i++) {
    put(6, i, i % 2 === 0);
    put(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]] as const) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        put(cx + dx, cy + dy, ring !== 2 && ring !== 4);
      }
    }
  }
  const centres = ALIGNMENT[version - 1]!;
  const last = centres.length - 1;
  centres.forEach((cy, i) =>
    centres.forEach((cx, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) put(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }),
  );
  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const bits = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      put(n - 11 + (i % 3), Math.floor(i / 3), dark);
      put(Math.floor(i / 3), n - 11 + (i % 3), dark);
    }
  }
  const format = (mask: number) => {
    // Level M is 00, so the data are the mask alone.
    let rest = mask;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const bits = ((mask << 10) | rest) ^ 0x5412;
    const bit = (i: number) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) put(8, i, bit(i));
    put(8, 7, bit(6));
    put(8, 8, bit(7));
    put(7, 8, bit(8));
    for (let i = 9; i < 15; i++) put(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) put(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) put(8, n - 15 + i, bit(i));
    put(8, n - 8, true);
  };
  format(0);

  // Two columns at a time from the right, up and down in turn, over what is not fixed.
  let at = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < n; k++) {
      const y = ((right + 1) & 2) === 0 ? n - 1 - k : k;
      for (const x of [right, right - 1]) {
        if (fixed[y]![x]) continue;
        m[y]![x] = (((bytes[at >>> 3] ?? 0) >>> (7 - (at & 7))) & 1) === 1;
        at++;
      }
    }
  }
  const flip = (mask: number) => {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y]![x] && MASKS[mask]!(x, y)) m[y]![x] = !m[y]![x];
  };
  let best = 0;
  let lowest = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    flip(mask);
    format(mask);
    const score = penalty(m);
    if (score < lowest) [best, lowest] = [mask, score];
    flip(mask);
  }
  flip(best);
  format(best);
  return m;
}

/** The dark modules as one SVG path, a unit per module, inside the quiet zone. */
export function qrPath(m: boolean[][], quiet = 4): string {
  return m.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x + quiet} ${y + quiet}h1v1h-1z` : ""))).join("");
}
