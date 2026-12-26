// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { FIGURE } from "./muscles";
import { MUSCLES, paint } from "./paint";

const grey = () => new Uint8ClampedArray([200, 200, 200, 255, 200, 200, 200, 255, 200, 200, 200, 90]);
const chest = MUSCLES.indexOf("pectoralis") + 1;
const map = new Uint8ClampedArray([chest, chest, chest, 255, 0, 0, 0, 255, 2, 2, 2, 255]);

test("only the muscles that worked take the colour, and transparency stays", () => {
  const p = grey();
  paint(p, map, { pectoralis: 1 }, "light");
  expect(p[0]).toBeGreaterThan(200);
  expect(p[1]).toBeLessThan(70);
  expect([...p.slice(4)]).toEqual([200, 200, 200, 255, 200, 200, 200, 90]);
});

test("more work, more colour; on a dark page the body steps back", () => {
  const little = grey();
  const much = grey();
  paint(little, map, { pectoralis: 0.2 }, "dark");
  paint(much, map, { pectoralis: 1 }, "dark");
  expect(little[0]! - little[1]!).toBeLessThan(much[0]! - much[1]!);
  expect(much[4]).toBe(120);
});

test("a muscle under dark clothes takes a visible colour, clothes elsewhere stay dark", () => {
  const cloth = new Uint8ClampedArray([40, 40, 40, 255, 40, 40, 40, 255]);
  paint(cloth, new Uint8ClampedArray([100 + chest, 0, 0, 255, 102, 0, 0, 255]), { pectoralis: 1 }, "light");
  expect(cloth[0]).toBeGreaterThan(100);
  expect(cloth[1]).toBeLessThan(60);
  expect([...cloth.slice(4)]).toEqual([40, 40, 40, 255]);
});

test("every muscle the catalog colours is on the map", () => {
  for (const part of Object.values(FIGURE).flat()) expect(MUSCLES as readonly string[]).toContain(part);
});
