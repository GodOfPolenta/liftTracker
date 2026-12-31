// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { blocksOf, canLink, fromBlocks, gather, groupTags, keep, link, move, roundsOf, unlink } from "./groups";

type Item = { id: string; superset_group?: number | null };
/** "a b1 c1": exercise a on its own, b and c in group 1. */
const list = (text: string): Item[] => text.split(" ").map((x) => ({ id: x[0]!, superset_group: x[1] ? Number(x[1]) : null }));
const text = (items: Item[]) => items.map((e) => `${e.id}${e.superset_group ?? ""}`).join(" ");
const on = (from: string, id: string, f: (items: Item[], item: Item) => Item[]) => {
  const items = list(from);
  return text(f(items, items.find((e) => e.id === id)!));
};

test("exercises in a row with the same group are done together, two groups in a row are two", () => {
  expect(blocksOf(list("a b1 c1 d2 e2 f")).map(text)).toEqual(["a", "b1 c1", "d2 e2", "f"]);
});

test("an exercise alone has no group, and no two groups share a number", () => {
  expect(text(fromBlocks([list("a1"), list("b2 c2"), list("d2 e2")]))).toBe("a b2 c2 d3 e3");
});

test("moving keeps the groups whole", () => {
  const up = (from: string, id: string) => on(from, id, (l, e) => move(l, e, -1));
  const down = (from: string, id: string) => on(from, id, (l, e) => move(l, e, 1));
  expect(down("a1 b1 c", "a")).toBe("b1 a1 c");
  // From the edge the whole group moves, and a single exercise jumps over a group.
  expect(down("a1 b1 c2 d2", "b")).toBe("c2 d2 a1 b1");
  expect(down("a b1 c1", "a")).toBe("b1 c1 a");
  expect(up("a b1 c1", "b")).toBe("b1 c1 a");
  expect(up("a1 b1 c", "a")).toBe("a1 b1 c");
  // Two groups with one number, from an imported list, stay two when they meet.
  expect(up("a1 b1 c d1 e1", "c")).toBe("c a1 b1 d2 e2");
});

test("a superset takes the next exercise or the next superset", () => {
  const add = (from: string, id: string) => on(from, id, link);
  expect(add("a b c", "a")).toBe("a1 b1 c");
  expect(add("a1 b1 c", "b")).toBe("a1 b1 c1");
  expect(add("a1 b1 c2 d2", "b")).toBe("a1 b1 c1 d1");
  expect(add("a b1 c1", "a")).toBe("a1 b1 c1");
  const items = list("a1 b1 c");
  expect(items.map((e) => canLink(items, e))).toEqual([false, true, false]);
});

test("the exercises left stay together when one is taken out", () => {
  const out = (from: string, id: string) => on(from, id, unlink);
  expect(out("a1 b1 c1 d", "a")).toBe("a b1 c1 d");
  expect(out("a1 b1 c1 d", "b")).toBe("a1 c1 b d");
  expect(out("a1 b1 c1", "c")).toBe("a1 b1 c");
  expect(out("a1 b1", "a")).toBe("a b");
  expect(text(keep(list("a1 b1 c2 d2"), (e) => e.id !== "b"))).toBe("a c2 d2");
  expect(text(keep(list("a1 b1 c d1 e1"), (e) => e.id !== "c"))).toBe("a1 b1 d2 e2");
});

test("the round being done is the first with a working set left", () => {
  const sets = (...done: boolean[]) => ({ sets: [{ set_type: "warmup", completed: done.includes(true) }, ...done.map((completed) => ({ set_type: "normal", completed }))] });
  expect(roundsOf([sets(false, false), sets(false, false, false)])).toEqual({ n: 3, now: null });
  expect(roundsOf([sets(true, false), sets(false, false)])).toEqual({ n: 2, now: 1 });
  expect(roundsOf([sets(true, false), sets(true, false)])).toEqual({ n: 2, now: 2 });
  expect(roundsOf([sets(true, true), sets(true, true)])).toEqual({ n: 2, now: null });
});

test("the chosen ones come together where the highest of them is", () => {
  const list = [{ id: "a" }, { id: "b" }, { id: "c", superset_group: 1 }, { id: "d", superset_group: 1 }, { id: "e", superset_group: 1 }, { id: "f" }] as Item[];
  const pick = (ids: string) => list.filter((x) => ids.includes(x.id));
  expect(gather(list, pick("bf")).map((x) => x.id).join("")).toBe("abfcde");
  // One taken from another group leaves it whole.
  const taken = gather(list, pick("bd"));
  expect(blocksOf(taken).map((b) => b.map((x) => x.id).join(""))).toEqual(["a", "bd", "ce", "f"]);
  expect([...groupTags(taken).values()].map((x) => x.tag)).toEqual(["A1", "A2", "B1", "B2"]);
  expect(gather(list, pick("b"))).toBe(list);
});
