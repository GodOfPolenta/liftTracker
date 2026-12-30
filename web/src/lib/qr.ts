// SPDX-License-Identifier: AGPL-3.0-or-later
// QR codes (ISO/IEC 18004) for an address, all 40 versions, error correction level M or L. Bytes, and digits after
// them, which take less room. Written here because the web app takes no other runtime dependency (ADR 0016).

export type Level = "L" | "M";
/** By version: error correction codewords per block, and blocks. */
const PER_BLOCK: Record<Level, number[]> = {
  L: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
};
const BLOCKS: Record<Level, number[]> = {
  L: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
};

/** Codewords of a version, data and corrections together. */
function codewordsOf(version: number): number {
  const n = version > 1 ? Math.floor(version / 7) + 2 : 0;
  const patterns = version > 1 ? (25 * n - 10) * n - 55 + (version > 6 ? 36 : 0) : 0;
  return Math.floor(((16 * version + 128) * version + 64 - patterns) / 8);
}

const capacityOf = (version: number, level: Level) => codewordsOf(version) - PER_BLOCK[level][version - 1]! * BLOCKS[level][version - 1]!;

function alignment(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  return [6, ...Array.from({ length: count - 1 }, (_, i) => version * 4 + 10 - (count - 2 - i) * step)];
}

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

/** The length of the bits before each part is by version: up to 9, up to 26, more. */
const sizes = (version: number) => (version < 10 ? [8, 10] : version < 27 ? [16, 12] : [16, 14]);

/** The version a text and the digits after it need; null when none is large enough. */
export function qrVersion(text: string, digits = "", level: Level = "M"): number | null {
  const bytes = new TextEncoder().encode(text).length;
  for (let version = 1; version <= 40; version++) {
    const [b, d] = sizes(version) as [number, number];
    const bits = 4 + b + bytes * 8 + (digits ? 4 + d + Math.ceil((digits.length * 10) / 3) : 0);
    if (bits <= capacityOf(version, level) * 8) return version;
  }
  return null;
}

/** The codewords in the order they are drawn, and the version they need. */
function codewords(text: string, digits: string, level: Level): { version: number; bytes: number[] } {
  const version = qrVersion(text, digits, level);
  if (version === null) throw new Error("too long for a QR code");
  const data = [...new TextEncoder().encode(text)];
  const [ec, blocks, capacity] = [PER_BLOCK[level][version - 1]!, BLOCKS[level][version - 1]!, capacityOf(version, level)];
  const size = Math.floor(capacity / blocks);
  const longer = capacity % blocks;
  const [b, d] = sizes(version) as [number, number];
  let bits = "0100" + data.length.toString(2).padStart(b, "0");
  for (const byte of data) bits += byte.toString(2).padStart(8, "0");
  if (digits) {
    bits += "0001" + digits.length.toString(2).padStart(d, "0");
    for (const three of digits.match(/\d{1,3}/g)!) bits += Number(three).toString(2).padStart(three.length * 3 + 1, "0");
  }
  bits += "0".repeat(Math.min(4, capacity * 8 - bits.length));
  bits += "0".repeat((8 - (bits.length % 8)) % 8);
  const all = bits.match(/.{8}/g)!.map((x) => parseInt(x, 2));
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
export function qrCode(text: string, digits = "", level: Level = "M"): boolean[][] {
  const { version, bytes } = codewords(text, digits, level);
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
  const centres = alignment(version);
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
    const data = (level === "L" ? 8 : 0) | mask;
    let rest = data;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const bits = ((data << 10) | rest) ^ 0x5412;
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
