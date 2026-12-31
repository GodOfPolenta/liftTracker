// SPDX-License-Identifier: AGPL-3.0-or-later
// The simple equipment form of the app, mapped to and from a gym document. Equipment the form does not
// know (written by another client or by hand) is kept as it is.

import { uuidv7 } from "./ids";
import { type Gear, isCalled } from "./gear";
import { isKettlebell, isUnlimited } from "./plates";
import type { Equipment, Gym } from "./types";
import { markedIn, type System, unitsOf } from "./units";

export const OTHER_KINDS = ["cable_stack", "machine", "bench", "rack", "band", "cardio"] as const;
export type OtherKind = (typeof OTHER_KINDS)[number];

/** Written as the quantity of plates that never run out, for older versions of the app, which only count them. */
const ENOUGH = 8;

/** What has a step that the form asks. */
export const STEPPED = ["cable_stack", "machine"] as const;
export type Stepped = (typeof STEPPED)[number];

/** The parts of a gym that each have their own unit: 45 lb plates can lie beside dumbbells in kg. */
export type Part = "bars" | "plates" | "dumbbells" | "kettlebells" | Stepped;

/** The sizes most gyms have, offered with a tap, in the unit they are marked in. */
const SIZES: Record<System, number[]> = { metric: [25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5], imperial: [55, 45, 35, 25, 10, 5, 2.5, 1.25] };

export interface GymForm {
  name: string;
  shared: boolean;
  othersCanEdit: boolean;
  groups: string[] | undefined;
  bars: { id: string; name: string; kg: number | null }[];
  plates: { id: string; kg: number | null; count: number | null; unlimited: boolean }[];
  /** Plates are counted one by one, or there are as many as one needs; null until it is said. */
  counted: boolean | null;
  dumbbells: { id: string; from: number | null; to: number | null; step: number | null }[];
  kettlebells: { id: string; kg: number | null; count: number | null }[];
  accessories: { id: string; name: string }[];
  others: OtherKind[];
  /** Ids of the equipment this page knows: what another device or an assistant adds meanwhile is not in it, and stays. */
  seen: string[];
  /** Single pieces chosen in the page: a leg press, a treadmill. */
  added: Equipment[];
  /** Ids of equipment written one by one, by an assistant, that the person takes away. */
  removed: string[];
  /** The step of all the cables, or machines; `several` when they are not alike, which the form leaves alone. */
  steps: Record<Stepped, { kg: number | null; several: boolean }>;
  units: Record<Part, System>;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

const FLAG = "form_flag";

const unitOf = (weights: (number | null)[], usual: System): System => {
  const units = weights.flatMap((kg) => (kg ? (markedIn(kg) ?? []) : []));
  return units.length === 0 ? usual : units.filter((x) => x === "imperial").length * 2 > units.length ? "imperial" : "metric";
};

/** `usual` is the unit of what is not written yet. */
export function toForm(gym: (Pick<Gym, "name" | "equipment"> & Partial<Gym>) | undefined, usual: System = "metric"): GymForm {
  const eq = gym?.equipment ?? [];
  const weights = (kind: string, key: string) => eq.filter((e) => e.kind === kind).map((e) => num(e.attributes[key]));
  const plates = eq.filter((e) => e.kind === "plate");
  // What has no weight yet is likely marked as the plates are.
  usual = unitOf(weights("plate", "mass_kg"), usual);
  const stepOf = (kind: Stepped) => {
    const found = [...new Set(weights(kind, "increment_kg"))];
    return { kg: found.length === 1 ? found[0]! : null, several: found.length > 1 };
  };
  return {
    name: gym?.name ?? "",
    shared: gym?.shared ?? false,
    othersCanEdit: gym?.others_can_edit ?? false,
    groups: gym?.group_ids,
    bars: eq.filter((e) => e.kind === "barbell").map((e) => ({ id: e.id, name: e.name, kg: num(e.attributes.bar_kg) })),
    counted: plates.length === 0 ? null : !plates.some(isUnlimited),
    plates: plates
      .map((e) => ({ id: e.id, kg: num(e.attributes.mass_kg), count: isUnlimited(e) ? 2 : e.quantity, unlimited: isUnlimited(e) }))
      .sort((a, b) => (b.kg ?? 0) - (a.kg ?? 0)),
    dumbbells: eq
      .filter((e) => e.kind === "adjustable_dumbbell")
      .map((e) => ({ id: e.id, from: num(e.attributes.min_kg), to: num(e.attributes.max_kg), step: num(e.attributes.increment_kg) })),
    kettlebells: eq
      .filter(isKettlebell)
      .map((e) => ({ id: e.id, kg: num(e.attributes.mass_kg), count: e.quantity ?? 1 }))
      .sort((a, b) => (a.kg ?? 0) - (b.kg ?? 0)),
    accessories: eq.filter((e) => e.kind === "other").map((e) => ({ id: e.id, name: e.name || "?" })),
    seen: eq.map((e) => e.id),
    added: [],
    removed: [],
    others: OTHER_KINDS.filter((k) => eq.some((e) => e.kind === k)),
    steps: { cable_stack: stepOf("cable_stack"), machine: stepOf("machine") },
    units: {
      bars: unitOf(weights("barbell", "bar_kg"), usual),
      plates: unitOf(weights("plate", "mass_kg"), usual),
      dumbbells: unitOf(weights("adjustable_dumbbell", "max_kg"), usual),
      kettlebells: unitOf(eq.filter(isKettlebell).map((e) => num(e.attributes.mass_kg)), usual),
      cable_stack: unitOf(weights("cable_stack", "increment_kg"), usual),
      machine: unitOf(weights("machine", "increment_kg"), usual),
    },
  };
}

export const usualBar = (unit: System) => (unit === "metric" ? 20 : unitsOf({ unit_system: unit }, "en").storedLoad(45));

const goodPlate = (p: GymForm["plates"][number]) => p.kg !== null && p.kg > 0 && (p.unlimited || !!p.count);
const goodRange = (d: GymForm["dumbbells"][number]) => d.from !== null && d.to !== null && d.from <= d.to && !!d.step;

const goodKettlebell = (k: GymForm["kettlebells"][number]) => !!k.kg && !!k.count;

/** Equipment written one by one, which the form shows by name: a leg press, two cable towers, dumbbells of one weight. */
export function written(gym: Gym | undefined, form: GymForm, part: OtherKind | "dumbbells"): Equipment[] {
  const old = gym?.equipment ?? [];
  const there = [...old, ...form.added.filter((a) => !old.some((e) => e.id === a.id))].filter((e) => !form.removed.includes(e.id));
  if (part === "dumbbells") return there.filter((e) => e.kind === "dumbbell_handle" || (e.kind === "fixed_weight" && !isKettlebell(e)));
  const items = there.filter((e) => e.kind === part);
  return items.some((e) => e.attributes[FLAG] !== true) ? items : [];
}

/** Takes one of those away; with the last one its kind is no longer there. */
export function takeAway(gym: Gym | undefined, form: GymForm, item: Equipment): GymForm {
  const old = gym?.equipment ?? [];
  const next = { ...form, removed: [...form.removed, item.id] };
  const left = [...old, ...form.added].some((e) => e.kind === item.kind && !next.removed.includes(e.id));
  // Chosen and taken back before saving: the kind is as it was.
  const unknown = old.some((e) => e.id === item.id) ? [] : old.filter((e) => e.kind === item.kind && e.attributes[FLAG] === true).map((e) => e.id);
  if (!left && unknown.length > 0) return { ...next, removed: next.removed.filter((id) => !unknown.includes(id)) };
  return left ? next : { ...next, others: form.others.filter((k) => k !== item.kind) };
}

/** Whether what the search found is in the gym, whoever wrote it and in either language. */
export function hasGear(gym: Gym | undefined, form: GymForm, gear: Gear): boolean {
  if (gear.to === "other") return form.accessories.some((a) => isCalled(gear, a.name));
  const kind = OTHER_KINDS.find((k) => k === gear.to);
  if (!kind) return false;
  return gear.whole ? form.others.includes(kind) : written(gym, form, kind).some((e) => isCalled(gear, e.name));
}

/** Puts it in the gym, called `name`, or takes it away. Parts with lines have their own buttons for that. */
export function toggleGear(gym: Gym | undefined, form: GymForm, gear: Gear, name: string): GymForm {
  const there = hasGear(gym, form, gear);
  if (gear.to === "other") {
    return { ...form, accessories: there ? form.accessories.filter((a) => !isCalled(gear, a.name)) : [...form.accessories, { id: uuidv7(), name }] };
  }
  const kind = OTHER_KINDS.find((k) => k === gear.to);
  if (!kind) return form;
  if (gear.whole) return { ...form, others: there ? form.others.filter((k) => k !== kind) : [...form.others, kind] };
  if (there) return written(gym, form, kind).filter((e) => isCalled(gear, e.name)).reduce((f, e) => takeAway(gym, f, e), form);
  // "Machines" with nothing else known gives way to the machines there are.
  const unknown = (gym?.equipment ?? []).filter((e) => e.kind === kind && e.attributes[FLAG] === true).map((e) => e.id);
  return {
    ...form,
    others: form.others.includes(kind) ? form.others : [...form.others, kind],
    removed: [...form.removed, ...unknown],
    added: [...form.added, { id: uuidv7(), kind, name, quantity: 1, station_id: null, attributes: {} }],
  };
}

/** Which parts have a line that cannot be saved as it is. */
export function incomplete(form: GymForm): Part[] {
  const parts: [Part, boolean][] = [
    ["bars", form.bars.some((b) => b.kg === null)],
    ["plates", !form.plates.every(goodPlate)],
    ["dumbbells", !form.dumbbells.every(goodRange)],
    ["kettlebells", !form.kettlebells.every(goodKettlebell)],
  ];
  return parts.flatMap(([part, wrong]) => (wrong ? [part] : []));
}

/** A line for the dumbbells that come after those already there. */
export function nextRange(form: GymForm): GymForm["dumbbells"][number] {
  const last = form.dumbbells.at(-1);
  if (last?.to && last.step) return { id: uuidv7(), from: Math.round((last.to + last.step) * 1e5) / 1e5, to: null, step: last.step };
  const u = unitsOf({ unit_system: form.units.dumbbells }, "en");
  const [from, to, step] = u.system === "imperial" ? [5, 50, 5] : [2, 30, 2];
  return { id: uuidv7(), from: u.storedLoad(from!), to: u.storedLoad(to!), step: u.storedLoad(step!) };
}

/** The same numbers of a part, read in the other unit: whoever wrote 45 for a plate in pounds does not write it again. */
export function inUnit(form: GymForm, part: Part, unit: System): GymForm {
  const [from, to] = [unitsOf({ unit_system: form.units[part] }, "en"), unitsOf({ unit_system: unit }, "en")];
  const again = (kg: number | null) => (kg === null || from.system === unit ? kg : to.storedLoad(from.shownLoad(kg)));
  // What is still empty follows: a gym all in pounds is said once.
  const empty: Record<Part, boolean> = {
    bars: form.bars.length === 0,
    plates: form.counted === null,
    dumbbells: form.dumbbells.length === 0,
    kettlebells: form.kettlebells.length === 0,
    cable_stack: form.steps.cable_stack.kg === null,
    machine: form.steps.machine.kg === null,
  };
  const units = Object.fromEntries(Object.entries(form.units).map(([p, now]) => [p, p === part || empty[p as Part] ? unit : now])) as Record<Part, System>;
  const next = { ...form, units };
  // The bar the form starts from is 20 kg in one unit and 45 lb in the other, not 20 lb.
  const bar = (kg: number | null) => (kg === usualBar(from.system) ? usualBar(unit) : again(kg));
  if (part === "bars") return { ...next, bars: form.bars.map((b) => ({ ...b, kg: bar(b.kg) })) };
  if (part === "plates") return { ...next, plates: form.plates.map((p) => ({ ...p, kg: again(p.kg) })) };
  if (part === "dumbbells") return { ...next, dumbbells: form.dumbbells.map((d) => ({ ...d, from: again(d.from), to: again(d.to), step: again(d.step) })) };
  if (part === "kettlebells") return { ...next, kettlebells: form.kettlebells.map((k) => ({ ...k, kg: again(k.kg) })) };
  return { ...next, steps: { ...form.steps, [part]: { ...form.steps[part], kg: again(form.steps[part].kg) } } };
}

/** Counted, or as many as one needs. The sizes stay, and so do the numbers already written. */
export function countPlates(form: GymForm, counted: boolean): GymForm {
  return { ...form, counted, plates: form.plates.filter((p) => counted || p.kg !== null).map((p) => ({ ...p, unlimited: !counted })) };
}

/** The sizes to choose from, heaviest first: the usual ones of the unit and those this gym has. */
export function plateSizes(form: GymForm): number[] {
  const u = unitsOf({ unit_system: form.units.plates }, "en");
  const here = form.plates.flatMap((p) => (p.kg === null ? [] : [p.kg]));
  const usual = SIZES[u.system].map((v) => u.storedLoad(v, here));
  return [...new Set([...usual, ...here])].sort((a, b) => b - a);
}

/** Puts a size in the gym, or takes it away. */
export function togglePlate(form: GymForm, kg: number): GymForm {
  const there = form.plates.some((p) => p.kg === kg);
  return { ...form, plates: there ? form.plates.filter((p) => p.kg !== kg) : [...form.plates, { id: uuidv7(), kg, count: 2, unlimited: true }] };
}

const inForm = (form: GymForm) => [form.bars, form.plates, form.dumbbells, form.kettlebells, form.accessories, form.added].flatMap((list) => list.map((x) => x.id));

/** The form goes on after saving: what it has just written is its own from now on. */
export function afterSaving(form: GymForm, saved: Gym): GymForm {
  const boxes = saved.equipment.filter((e) => e.attributes[FLAG] === true && form.others.includes(e.kind as OtherKind)).map((e) => e.id);
  return { ...form, seen: [...new Set([...form.seen, ...inForm(form), ...boxes])] };
}

export function fromForm(form: GymForm, previous: Gym | undefined, id: string, updatedAt: string, names: Record<OtherKind, string>, load: (kg: number) => string): Gym {
  const old = previous?.equipment ?? [];
  const byId = new Map(old.map((e) => [e.id, e]));
  const known = new Set([...form.seen, ...inForm(form)]);
  const keep = (e: Equipment) => {
    if (form.removed.includes(e.id)) return false;
    if (!known.has(e.id)) return true;
    if (["barbell", "plate", "adjustable_dumbbell", "other"].includes(e.kind) || isKettlebell(e)) return false;
    return e.attributes[FLAG] !== true || form.others.includes(e.kind as OtherKind);
  };
  const equipment: Equipment[] = old.filter(keep);
  equipment.push(...form.added.filter((e) => !byId.has(e.id) && !form.removed.includes(e.id)));
  for (const b of form.bars) {
    if (b.kg === null) continue;
    const prev = byId.get(b.id);
    equipment.push({ id: b.id, kind: "barbell", name: b.name.trim() || load(b.kg), quantity: 1, station_id: prev?.station_id ?? null, attributes: { ...prev?.attributes, bar_kg: b.kg } });
  }
  for (const p of form.plates) {
    if (p.kg === null || !goodPlate(p)) continue;
    const prev = byId.get(p.id);
    const { unlimited: _, ...known } = prev?.attributes ?? {};
    equipment.push({ id: p.id, kind: "plate", name: prev?.attributes.mass_kg === p.kg ? prev.name : load(p.kg), quantity: p.unlimited ? ENOUGH : p.count!, station_id: null, attributes: { ...known, mass_kg: p.kg, ...(p.unlimited && { unlimited: true }) } });
  }
  for (const d of form.dumbbells) {
    if (d.from === null || d.to === null || !d.step || !goodRange(d)) continue;
    const prev = byId.get(d.id);
    equipment.push({
      id: d.id,
      kind: "adjustable_dumbbell",
      name: prev && prev.attributes.min_kg === d.from && prev.attributes.max_kg === d.to ? prev.name : `${load(d.from)} – ${load(d.to)}`,
      quantity: 2,
      station_id: null,
      attributes: { ...prev?.attributes, min_kg: d.from, max_kg: d.to, increment_kg: d.step },
    });
  }
  for (const k of form.kettlebells) {
    const prev = byId.get(k.id);
    if (!goodKettlebell(k)) {
      // Written without its weight by somebody else: not ours to throw away.
      if (prev) equipment.push(prev);
      continue;
    }
    equipment.push({ id: k.id, kind: "fixed_weight", name: prev?.name ?? "Kettlebell", quantity: k.count!, station_id: prev?.station_id ?? null, attributes: { ...prev?.attributes, mass_kg: k.kg, subkind: "kettlebell" } });
  }
  for (const a of form.accessories) {
    const prev = byId.get(a.id);
    // Taken away meanwhile on another device.
    if (!prev && form.seen.includes(a.id)) continue;
    equipment.push(prev ?? { id: a.id, kind: "other", name: a.name, quantity: 1, station_id: null, attributes: {} });
  }
  for (const kind of form.others) {
    if (equipment.some((e) => e.kind === kind)) continue;
    equipment.push({ id: uuidv7(), kind, name: names[kind], quantity: 1, station_id: null, attributes: { [FLAG]: true } });
  }
  for (const kind of STEPPED) {
    const { kg, several } = form.steps[kind];
    if (several) continue;
    equipment.forEach((e, i) => {
      if (e.kind !== kind || num(e.attributes.increment_kg) === (kg || null)) return;
      const { increment_kg: _, ...rest } = e.attributes;
      equipment[i] = { ...e, attributes: kg ? { ...rest, increment_kg: kg } : rest };
    });
  }
  return {
    ...previous,
    id,
    name: form.name.trim(),
    shared: form.shared,
    others_can_edit: form.shared && form.othersCanEdit,
    group_ids: form.groups,
    stations: previous?.stations ?? [],
    equipment,
    updated_at: updatedAt,
    deleted_at: null,
  };
}
