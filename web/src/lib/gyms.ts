// SPDX-License-Identifier: AGPL-3.0-or-later
// Whose a gym is, and what that allows (docs/data-model.md, "Equipment"). The server applies the same rule.

import { nowIso, uuidv7 } from "./ids";
import { getState, save } from "./store";
import { isUnlimited } from "./plates";
import type { Equipment, Gym } from "./types";

/** Without a server a gym has no owner: it belongs to whoever holds the device. */
export function isMine(gym: Gym, userId: string | undefined): boolean {
  return gym.owner_user_id === undefined || gym.owner_user_id === userId;
}

export function canEdit(gym: Gym, userId: string | undefined): boolean {
  return isMine(gym, userId) || gym.others_can_edit === true;
}

/** A gym of one's own that starts from someone else's, seen by nobody else. */
export function copyOf({ notes, stations, equipment }: GymContents, id: string, name: string, now: string): Gym {
  return { id, name, ...(notes && { notes }), stations, equipment, shared: false, others_can_edit: false, updated_at: now, deleted_at: null };
}

/** The name, with a number after it when another gym already has it. */
export function freeName(name: string, taken: string[]): string {
  let free = name;
  for (let n = 2; taken.includes(free); n++) free = `${name} ${n}`;
  return free;
}

type WithGyms = Pick<ReturnType<typeof getState>, "profile" | "gyms"> & { me?: { id: string } | null };

/** The gym this person trains in: the one they chose, else the only one of their own. Never someone else's without a choice. */
export function gymInUse(s: WithGyms): Gym | undefined {
  const chosen = s.profile.default_gym_id ? s.gyms.get(s.profile.default_gym_id) : undefined;
  if (chosen && !chosen.deleted_at) return chosen;
  const own = [...s.gyms.values()].filter((g) => !g.deleted_at && isMine(g, s.me?.id));
  return own.length === 1 ? own[0] : undefined;
}

/** Those of other people, to choose from. */
export function sharedGyms(s: WithGyms): Gym[] {
  return [...s.gyms.values()].filter((g) => !g.deleted_at && !isMine(g, s.me?.id));
}

export function chooseGym(id: string | null): void {
  save("profile", { ...getState().profile, default_gym_id: id, updated_at: nowIso() });
}

/** What a gym holds, as a code gives it: without whose it is. */
export type GymContents = Pick<Gym, "name" | "notes" | "stations" | "equipment">;

/** Keeps a copy as the gym this person uses from now on. Returns its id. */
export function saveCopy(gym: GymContents, name: string): string {
  const copy = copyOf(gym, uuidv7(), freeName(name, [...getState().gyms.values()].filter((g) => !g.deleted_at).map((g) => g.name)), nowIso());
  save("gym", copy);
  chooseGym(copy.id);
  return copy.id;
}

/** A piece of equipment in one line: how many, what, how heavy. `endless` says that nobody counts them. */
export function itemText(item: Equipment, load: (kg: number) => string, endless: string): string {
  const { attributes: a, name } = item;
  const kg = (key: string) => (typeof a[key] === "number" ? load(a[key]) : null);
  const [from, to, step] = [kg("min_kg"), kg("max_kg"), kg("increment_kg")];
  const weight = from && to ? `${from} – ${to}${step ? ` (+${step})` : ""}` : (kg("bar_kg") ?? kg("mass_kg") ?? kg("handle_kg") ?? kg("resistance_kg") ?? to);
  const most = kg("max_plates_kg");
  const kettlebell = a.subkind === "kettlebell" && !/kettlebell/i.test(name) ? "kettlebell" : null;
  const what = [name, kettlebell, weight, most && `max ${most}`, isUnlimited(item) && endless].filter((x, i, all) => x && all.indexOf(x) === i).join(" · ");
  // Dumbbells with a range are a pair by nature: the number would only confuse.
  return item.quantity > 1 && !isUnlimited(item) && item.kind !== "adjustable_dumbbell" ? `${item.quantity} × ${what}` : what;
}
