// SPDX-License-Identifier: AGPL-3.0-or-later
// The simple equipment form of the app, mapped to and from a gym document. Equipment the form does not
// know (written by another client or by hand) is kept as it is.

import { uuidv7 } from "./ids";
import type { Equipment, Gym } from "./types";

export const OTHER_KINDS = ["cable_stack", "machine", "bench", "rack", "band", "cardio", "other"] as const;
export type OtherKind = (typeof OTHER_KINDS)[number];

export interface GymForm {
  name: string;
  shared: boolean;
  othersCanEdit: boolean;
  groups: string[] | undefined;
  bars: { id: string; name: string; kg: number | null }[];
  plates: { id: string; kg: number | null; count: number | null }[];
  dumbbells: { id: string; from: number | null; to: number | null; step: number | null }[];
  others: OtherKind[];
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

const FLAG = "form_flag";

export function toForm(gym: (Pick<Gym, "name" | "equipment"> & Partial<Gym>) | undefined): GymForm {
  const eq = gym?.equipment ?? [];
  return {
    name: gym?.name ?? "",
    shared: gym?.shared ?? false,
    othersCanEdit: gym?.others_can_edit ?? false,
    groups: gym?.group_ids,
    bars: eq.filter((e) => e.kind === "barbell").map((e) => ({ id: e.id, name: e.name, kg: num(e.attributes.bar_kg) })),
    plates: eq
      .filter((e) => e.kind === "plate")
      .map((e) => ({ id: e.id, kg: num(e.attributes.mass_kg), count: e.quantity }))
      .sort((a, b) => (b.kg ?? 0) - (a.kg ?? 0)),
    dumbbells: eq
      .filter((e) => e.kind === "adjustable_dumbbell")
      .map((e) => ({ id: e.id, from: num(e.attributes.min_kg), to: num(e.attributes.max_kg), step: num(e.attributes.increment_kg) })),
    others: OTHER_KINDS.filter((k) => eq.some((e) => e.kind === k)),
  };
}

export function fromForm(form: GymForm, previous: Gym | undefined, id: string, updatedAt: string, names: Record<OtherKind, string>, load: (kg: number) => string): Gym {
  const old = previous?.equipment ?? [];
  const byId = new Map(old.map((e) => [e.id, e]));
  const keep = (e: Equipment) =>
    !["barbell", "plate", "adjustable_dumbbell"].includes(e.kind) &&
    !(e.attributes[FLAG] === true && !form.others.includes(e.kind as OtherKind));
  const equipment: Equipment[] = old.filter(keep);
  for (const b of form.bars) {
    if (b.kg === null) continue;
    const prev = byId.get(b.id);
    equipment.push({ id: b.id, kind: "barbell", name: b.name.trim() || load(b.kg), quantity: 1, station_id: prev?.station_id ?? null, attributes: { ...prev?.attributes, bar_kg: b.kg } });
  }
  for (const p of form.plates) {
    if (p.kg === null || !p.count) continue;
    const prev = byId.get(p.id);
    equipment.push({ id: p.id, kind: "plate", name: prev?.attributes.mass_kg === p.kg ? prev.name : load(p.kg), quantity: p.count, station_id: null, attributes: { ...prev?.attributes, mass_kg: p.kg } });
  }
  for (const d of form.dumbbells) {
    if (d.from === null || d.to === null || !d.step) continue;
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
  for (const kind of form.others) {
    if (equipment.some((e) => e.kind === kind)) continue;
    equipment.push({ id: uuidv7(), kind, name: names[kind], quantity: 1, station_id: null, attributes: { [FLAG]: true } });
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
