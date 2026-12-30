// SPDX-License-Identifier: AGPL-3.0-or-later
// What the search of a gym's page finds, in both languages. A name that is not here can be added all the same, as an accessory.

import type { GymForm, OtherKind } from "./gymform";
import { fold } from "./search";

/** The parts of the page made of lines with a weight: what is found there becomes a new line. */
export type Lines = "bars" | "plates" | "dumbbells" | "kettlebells";

export interface Gear {
  /** Where it goes: a part with lines, a kind of equipment, or `other` for an accessory. */
  to: Lines | OtherKind | "other";
  en: string;
  it: string;
  /** Other words for it, in either language. */
  also?: string;
  /** The whole kind, as its box says, and not one piece of it. */
  whole?: true;
  /** Shown without searching: accessories that the exercises people do most need. */
  common?: true;
}

const gear = (to: Gear["to"], en: string, it: string, also?: string, more?: Pick<Gear, "whole" | "common">): Gear => ({ to, en, it, ...(also && { also }), ...more });
const WHOLE = { whole: true } as const;
const COMMON = { common: true } as const;

export const GEAR: readonly Gear[] = [
  gear("bars", "Barbell", "Bilanciere", "olympic bar olimpico"),
  gear("bars", "EZ bar", "Bilanciere EZ", "curl sagomato angolato"),
  gear("bars", "Trap bar", "Trap bar", "hex esagonale bilanciere"),
  gear("bars", "Safety squat bar", "Bilanciere per squat con impugnature", "safety"),
  gear("plates", "Plates", "Dischi", "weights pesi disc bumper ghisa"),
  gear("dumbbells", "Dumbbells", "Manubri", "weights pesi manubrio"),
  gear("kettlebells", "Kettlebell", "Kettlebell", "ghiria girya weights pesi"),

  gear("cable_stack", "Cable machine", "Macchina a cavi", "cavo ercolina tower torre", WHOLE),
  gear("cable_stack", "Lat pulldown machine", "Lat machine", "cable cavi schiena pulley"),
  gear("cable_stack", "Low pulley", "Pulley basso", "cable cavi rowing rematore row"),
  gear("cable_stack", "Double cable machine", "Doppia macchina a cavi", "crossover cavi croci functional trainer"),
  gear("machine", "Machines", "Macchine", "machine macchina", WHOLE),
  gear("machine", "Leg press", "Leg press", "pressa gambe machine macchina"),
  gear("machine", "Leg extension", "Leg extension", "quadricipiti gambe machine macchina"),
  gear("machine", "Leg curl", "Leg curl", "femorali gambe hamstring machine macchina"),
  gear("machine", "Smith machine", "Multipower", "guidato bilanciere macchina"),
  gear("machine", "Hack squat", "Hack squat", "gambe machine macchina"),
  gear("machine", "Chest press machine", "Chest press", "petto distensioni pressa macchina"),
  gear("machine", "Shoulder press machine", "Shoulder press", "spalle distensioni pressa macchina"),
  gear("machine", "Rowing machine for the back", "Macchina per rematore", "row schiena"),
  gear("machine", "Pec deck", "Pectoral machine", "petto croci butterfly fly macchina"),
  gear("machine", "Hip adductor machine", "Adductor machine", "adduttori gambe macchina"),
  gear("machine", "Hip abductor machine", "Abductor machine", "abduttori glutei macchina"),
  gear("machine", "Calf raise machine", "Macchina per polpacci", "calf"),
  gear("machine", "Ab crunch machine", "Macchina per addominali", "abs"),
  gear("machine", "Assisted pull-up machine", "Macchina per trazioni assistite", "dip gravitron assistita"),
  gear("bench", "Bench", "Panca", "piana flat", WHOLE),
  gear("bench", "Adjustable bench", "Panca regolabile", "incline inclinata inclinabile"),
  gear("bench", "Preacher bench", "Panca Scott", "curl bicipiti leggio"),
  gear("rack", "Rack", "Rack", "power cage gabbia squat stand", WHOLE),
  gear("rack", "Jammer arms", "Jammer arms", "rack bracci leve lever"),
  gear("band", "Bands", "Elastici", "elastico resistance loop fascia", WHOLE),
  gear("cardio", "Cardio machine", "Macchina cardio", undefined, WHOLE),
  gear("cardio", "Treadmill", "Tapis roulant", "cardio corsa running camminata walking"),
  gear("cardio", "Exercise bike", "Cyclette", "cardio bici bicicletta spinning"),
  gear("cardio", "Elliptical trainer", "Ellittica", "cardio cross trainer"),
  gear("cardio", "Rower", "Vogatore", "cardio rowing machine remi"),
  gear("cardio", "Stair climber", "Macchina per scale", "cardio stepper step mill"),

  gear("other", "Pull-up bar", "Sbarra per trazioni", "chin-up barra", COMMON),
  gear("other", "Dip bars", "Parallele per dip", "station stazione parallel", COMMON),
  gear("other", "Rings", "Anelli", "gymnastic ginnastica ring", COMMON),
  gear("other", "Suspension straps", "Cinghie per sospensione", "trainer allenamento", COMMON),
  gear("other", "Ab wheel", "Ruota per addominali", "roller rullo", COMMON),
  gear("other", "Hyperextension bench", "Panca per iperestensioni", "back extension hyperextension lombari romana roman chair", COMMON),
  gear("other", "Jump box", "Box per salti", "plyo pliometrico cassa", COMMON),
  gear("other", "Medicine ball", "Palla medica", "slam wall medicinale", COMMON),
  gear("other", "Exercise ball", "Palla da ginnastica", "stability gym pilates svizzera", COMMON),
  gear("other", "Foam roller", "Rullo per automassaggio", "massage massaggio", COMMON),
  gear("other", "Jump rope", "Corda per saltare", "skipping salto", COMMON),
  gear("other", "Belt for adding plates", "Cintura per zavorra", "dip weight pesi catena", COMMON),
  gear("other", "Weighted vest", "Giubbotto zavorrato", "gilet pesi"),
  gear("other", "Ankle weights", "Cavigliere con pesi", "polsiere wrist"),
  gear("other", "Lifting belt", "Cintura da sollevamento", "powerlifting"),
  gear("other", "Lifting straps", "Lacci da presa", "straps polsi"),
  gear("other", "Landmine", "Landmine", "bilanciere barbell t-bar"),
  gear("other", "Battle ropes", "Corde da allenamento", "battling onde"),
  gear("other", "Sled", "Slitta", "prowler push spinta"),
  gear("other", "Sandbag", "Sacca di sabbia", "sacco"),
  gear("other", "Step", "Step", "gradino rialzo platform pedana"),
  gear("other", "Push-up handles", "Maniglie per piegamenti", "bars flessioni parallele"),
  gear("other", "Parallettes", "Parallele basse", "calisthenics"),
  gear("other", "Balance board", "Tavola per equilibrio", "propriocettiva"),
  gear("other", "Wrist roller", "Rullo per avambracci", "polsi"),
  gear("other", "Climbing rope", "Fune per arrampicata", "corda"),
  gear("other", "Chains", "Catene", "chain"),
  gear("other", "Punching bag", "Sacco da boxe", "heavy bag pugilato"),
  gear("other", "Mat", "Tappetino", "yoga materassino"),
  gear("other", "Ankle strap for cables", "Cavigliera per cavi", "cable glutei"),
  gear("other", "Rope for cables", "Corda per cavi", "cable tricipiti triceps attachment"),
  gear("other", "Single handle for cables", "Maniglia singola per cavi", "cable attachment"),
  gear("other", "Close-grip handle for cables", "Triangolo per cavi", "cable maniglia v-bar row attachment"),
  gear("other", "Lat bar for cables", "Barra lat per cavi", "cable attachment"),
  gear("other", "Straight bar for cables", "Barra dritta per cavi", "cable attachment"),
];

const words = (text: string) => fold(text).split(/[^a-z0-9]+/).filter(Boolean);
const NAMES = new Map(GEAR.map((g) => [g, words(`${g.en} ${g.it}`)]));
const ALL = new Map(GEAR.map((g) => [g, words(`${g.en} ${g.it} ${g.also ?? ""}`)]));

/** What is called so, in English or Italian: every word typed starts one of its words. Names come before other words for it. */
export function searchGear(query: string): Gear[] {
  const typed = words(query);
  if (typed.length === 0) return [];
  const starts = (list: string[]) => typed.every((w) => list.some((x) => x.startsWith(w)));
  const found = GEAR.filter((g) => starts(ALL.get(g)!));
  return [...found.filter((g) => starts(NAMES.get(g)!)), ...found.filter((g) => !starts(NAMES.get(g)!))];
}

const same = (a: string, b: string) => fold(a).trim() === fold(b).trim();

/** Whether a name written by anybody, in either language, is this one. */
export const isCalled = (g: Pick<Gear, "en" | "it">, name: string): boolean => same(g.en, name) || same(g.it, name);

/** Whether somebody typed exactly the name of something found. */
export const named = (query: string): boolean => GEAR.some((g) => isCalled(g, query));

/** The accessories of a gym that are not among those shown without searching. */
export const moreAccessories = (form: GymForm): GymForm["accessories"] => form.accessories.filter((a) => !GEAR.some((g) => g.common && g.to === "other" && isCalled(g, a.name)));
