// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { qrCode, qrPath, qrVersion } from "./qr";

const print = (m: boolean[][]) => m.map((r) => r.map((d) => (d ? "#" : ".")).join("")).join("\n");
const mark = (text: string) => createHash("sha256").update(print(qrCode(text))).digest("hex").slice(0, 16);

// These codes were read back with a QR reader (jsQR) when they were written, as were all lengths from 1 to 213 bytes.
test("codes that a reader has read", () => {
  expect(["http://192.168.1.5:8000/#/pair/ABCD-EFGH", "x".repeat(120), "è".repeat(100)].map(mark)).toMatchInlineSnapshot(`
    [
      "9035f415bb1c7ada",
      "9d284324e97f5964",
      "18d80e8098de526d",
    ]
  `);
});

test("size grows with the text, up to version 40", () => {
  expect([1, 14, 15, 106, 107, 213].map((n) => qrCode("a".repeat(n)).length)).toEqual([21, 21, 25, 41, 45, 57]);
  expect([qrVersion("a".repeat(2331)), qrVersion("a".repeat(2332)), qrVersion("a".repeat(2953), "", "L"), qrVersion("a".repeat(2954), "", "L")]).toEqual([40, null, 40, null]);
  expect(() => qrCode("a".repeat(2332))).toThrow("too long");
});

// Read back with a reader too (zxing), with every version from 1 to 40 in both levels.
test("digits after the text take less room", () => {
  const digits = "0123456789".repeat(80);
  expect([qrVersion("a".repeat(50) + digits), qrVersion("a".repeat(50), digits), qrVersion("a".repeat(50), digits, "L")]).toEqual([23, 15, 13]);
});

test("the path has a square per dark module, after the quiet zone", () => {
  const m = qrCode("a");
  expect(qrPath(m).startsWith("M4 4h1v1h-1z")).toBe(true);
  expect(qrPath(m).match(/M/g)).toHaveLength(m.flat().filter(Boolean).length);
});
