// SPDX-License-Identifier: AGPL-3.0-or-later
// Exercises done in turns, in a routine and in a workout: consecutive ones with the same
// `superset_group` (docs/data-model.md). Pure functions; every change keeps the groups whole.

export interface Grouped {
  superset_group?: number | null;
}

/** The list cut into what is done together: a single exercise, or the exercises of one group. */
export function blocksOf<T extends Grouped>(list: T[]): T[][] {
  const blocks: T[][] = [];
  for (const item of list) {
    const last = blocks.at(-1);
    if (last && item.superset_group != null && last[0]!.superset_group === item.superset_group) last.push(item);
    else blocks.push([item]);
  }
  return blocks;
}

/** What a group of exercises is called: a superset, or a circuit from three exercises on. They work the same. */
export const groupKind = (n: number) => (n > 2 ? "circuit" : "superset");

/** Back to one list. An exercise left alone is an ordinary one again, and no two groups share a number. */
export function fromBlocks<T extends Grouped>(blocks: T[][]): T[] {
  const taken = new Set<number>();
  let next = Math.max(0, ...blocks.flat().map((e) => e.superset_group ?? 0)) + 1;
  return blocks.flatMap((block) => {
    let group: number | null = null;
    if (block.length > 1) {
      group = block.find((e) => e.superset_group != null)?.superset_group ?? next++;
      if (taken.has(group)) group = next++;
      taken.add(group);
    }
    return block.map((e) => ((e.superset_group ?? null) === group ? e : { ...e, superset_group: group }));
  });
}

const indexIn = <T>(blocks: T[][], item: T) => blocks.findIndex((b) => b.includes(item));

/** The list with only some of its exercises: groups that become neighbours stay apart. */
export function keep<T extends Grouped>(list: T[], wanted: (item: T) => boolean): T[] {
  return fromBlocks(blocksOf(list).map((b) => b.filter(wanted)).filter((b) => b.length > 0));
}

/** One place up or down inside its group; from the edge of the group the whole group moves, past a whole group. */
export function move<T extends Grouped>(list: T[], item: T, by: 1 | -1): T[] {
  const blocks = blocksOf(list);
  const at = indexIn(blocks, item);
  const block = blocks[at];
  if (!block) return list;
  const inside = block.indexOf(item);
  if (block[inside + by]) {
    blocks[at] = block.map((e, i) => (i === inside ? block[inside + by]! : i === inside + by ? item : e));
  } else {
    const other = blocks[at + by];
    if (!other) return list;
    blocks[at] = other;
    blocks[at + by] = block;
  }
  return fromBlocks(blocks);
}

/** True for an exercise that can take the next one into its group: the last of a group, or one on its own. */
export function canLink<T extends Grouped>(list: T[], item: T): boolean {
  return blocksOf(list).slice(0, -1).some((b) => b.at(-1) === item);
}

/** Puts an exercise, with its group, together with what comes after it. */
export function link<T extends Grouped>(list: T[], item: T): T[] {
  if (!canLink(list, item)) return list;
  const blocks = blocksOf(list);
  const at = indexIn(blocks, item);
  blocks.splice(at, 2, [...blocks[at]!, ...blocks[at + 1]!]);
  return fromBlocks(blocks);
}

/** Holds these exercises together, in the order they have, where the highest of them is; the others keep their groups. */
export function gather<T extends Grouped>(list: T[], members: T[]): T[] {
  const chosen = list.filter((e) => members.includes(e));
  const first = chosen[0];
  if (!first || chosen.length < 2) return list;
  const blocks = blocksOf(list).flatMap((b) => {
    if (!b.includes(first)) return [b.filter((e) => !chosen.includes(e))];
    const at = b.indexOf(first);
    return [b.slice(0, at), chosen, b.slice(at + 1).filter((e) => !chosen.includes(e))];
  });
  return fromBlocks(blocks.filter((b) => b.length > 0));
}

/** How each group is told from the others: a letter in the order they come, and the place inside it ("A1"). */
export function groupTags<T extends Grouped>(list: T[]): Map<T, { index: number; letter: string; tag: string }> {
  const groups = blocksOf(list).filter((b) => b.length > 1);
  return new Map(groups.flatMap((b, index) => b.map((e, i) => {
    const letter = String.fromCharCode(65 + (index % 26));
    return [e, { index, letter, tag: `${letter}${i + 1}` }] as const;
  })));
}

/** Takes an exercise out of its group; the others stay together, and one from the middle follows them. */
export function unlink<T extends Grouped>(list: T[], item: T): T[] {
  const blocks = blocksOf(list);
  const at = indexIn(blocks, item);
  const block = blocks[at];
  if (!block || block.length < 2) return list;
  const alone = [{ ...item, superset_group: null }];
  const others = block.filter((e) => e !== item);
  blocks.splice(at, 1, ...(block[0] === item ? [alone, others] : [others, alone]));
  return fromBlocks(blocks);
}

/**
 * Rests after a change of groups. A rest belongs to the place in the group: before the next exercise,
 * or after the round. The one that now ends a group (or stands alone) takes the rest after the round;
 * one that no longer ends it goes on at once, or takes the place, and the rest, it was swapped with.
 */
export function settleRests<T extends Grouped, R>(
  before: T[],
  after: T[],
  o: { id: (item: T) => unknown; rest: (item: T) => R; none: R; set: (item: T, rest: R) => T },
): T[] {
  const groups = blocksOf(before);
  const formerly = (item: T) => {
    const group = groups.find((b) => b.some((e) => o.id(e) === o.id(item)));
    return group && { last: o.id(group.at(-1)!) === o.id(item), rest: o.rest(group.find((e) => o.id(e) === o.id(item))!), round: o.rest(group.at(-1)!) };
  };
  return blocksOf(after).flatMap((block) => {
    const end = formerly(block.at(-1)!);
    return block.map((item, i) => {
      const old = formerly(item);
      const last = i === block.length - 1;
      if (!old || old.last === last) return item;
      return o.set(item, last ? old.round : end && !end.last ? end.rest : o.none);
    });
  });
}

/** How many rounds a group has, and the one being done once it has begun. */
export function roundsOf(block: { before_group?: number; sets: { set_type: string; completed?: boolean }[] }[]): { n: number; now: number | null } {
  const work = block.map((e) => e.sets.filter((s) => s.set_type !== "warmup").slice(e.before_group ?? 0));
  const n = Math.max(0, ...work.map((sets) => sets.length));
  const begun = block.some((e, i) => (e.before_group ? work[i]! : e.sets).some((s) => s.completed));
  const open = Array.from({ length: n }, (_, i) => i).find((i) => work.some((sets) => sets[i] && !sets[i]!.completed));
  return { n, now: begun && open !== undefined ? open + 1 : null };
}
