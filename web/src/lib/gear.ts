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
  gear("bars", "EZ bar", "Bilanciere EZ", "curl sagomato angolato curva barra z"),
  gear("bars", "Trap bar", "Trap bar", "hex esagonale bilanciere"),
  gear("bars", "Safety squat bar", "Bilanciere per squat (safety bar)"),
  gear("plates", "Plates", "Dischi", "weights pesi disc bumper ghisa"),
  gear("dumbbells", "Dumbbells", "Manubri", "weights pesi manubrio"),
  gear("kettlebells", "Kettlebell", "Kettlebell", "ghiria girya weights pesi"),

  gear("cable_stack", "Cable machine", "Macchina a cavi", "cavo ercolina tower torre", WHOLE),
  gear("cable_stack", "Lat pulldown machine", "Lat machine", "cable cavi cavo alto schiena pulley"),
  gear("cable_stack", "Low pulley", "Pulley", "basso cable cavi rowing rematore row"),
  gear("cable_stack", "Double cable machine", "Doppia macchina a cavi", "crossover cavi croci functional trainer"),
  gear("machine", "Machines", "Macchine", "machine macchina", WHOLE),
  gear("machine", "Leg press", "Leg press", "pressa gambe machine macchina"),
  gear("machine", "Leg extension", "Leg extension", "quadricipiti gambe machine macchina"),
  gear("machine", "Leg curl", "Leg curl", "femorali gambe hamstring machine macchina"),
  gear("machine", "Smith machine", "Multipower", "guidato bilanciere macchina"),
  gear("machine", "Hack squat", "Hack squat", "gambe machine macchina"),
  gear("machine", "Chest press machine", "Chest press", "petto distensioni pressa macchina"),
  gear("machine", "Shoulder press machine", "Shoulder press", "spalle distensioni pressa macchina"),
  gear("machine", "Seated row machine", "Macchina per rematore", "rowing schiena"),
  gear("machine", "Pec deck", "Macchina per croci (pectoral machine)", "petto butterfly fly"),
  gear("machine", "Hip adductor machine", "Macchina per adduttori", "gambe"),
  gear("machine", "Hip abductor machine", "Macchina per abduttori", "glutei glute"),
  gear("machine", "Calf raise machine", "Macchina per polpacci", "calf"),
  gear("machine", "Ab crunch machine", "Macchina per addominali", "abs"),
  gear("machine", "Assisted pull-up machine", "Macchina per trazioni assistite", "dip gravitron assistita"),
  gear("machine", "Hip thrust machine", "Macchina per hip thrust", "glutei glute ponte"),
  gear("machine", "Glute kickback machine", "Macchina per slanci dei glutei", "gluteus"),
  gear("machine", "Reverse hyperextension machine", "Macchina per iperestensioni inverse", "glutei lombari"),
  gear("machine", "T-bar row machine", "Macchina T-bar", "rematore schiena"),
  gear("machine", "Lying leg curl", "Leg curl sdraiato", "femorali gambe hamstring prone macchina"),
  gear("bench", "Bench", "Panca", "piana flat", WHOLE),
  gear("bench", "Adjustable bench", "Panca regolabile", "incline inclinata inclinabile"),
  gear("bench", "Preacher bench", "Panca Scott", "curl bicipiti leggio"),
  gear("bench", "Decline bench", "Panca declinata", "addominali ab abs sit-up"),
  gear("rack", "Rack", "Rack", "half power cage gabbia squat stand", WHOLE),
  gear("rack", "Jammer arms", "Jammer arms", "rack bracci leve lever"),
  gear("band", "Bands", "Elastici", "elastico resistance loop fascia fasce", WHOLE),
  gear("cardio", "Cardio machine", "Macchina cardio", undefined, WHOLE),
  gear("cardio", "Treadmill", "Tapis roulant", "cardio tapirulan corsa running camminata walking"),
  gear("cardio", "Exercise bike", "Cyclette", "cardio bici bicicletta spinning"),
  gear("cardio", "Air bike", "Air bike", "cardio fan ventola aria bici"),
  gear("cardio", "Ski machine", "Macchina per sci di fondo", "cardio erg skier"),
  gear("cardio", "Elliptical trainer", "Ellittica", "cardio cross trainer"),
  gear("cardio", "Rower", "Vogatore", "cardio rowing machine remi remoergometro"),
  gear("cardio", "Stair climber", "Macchina per scale", "cardio stepper step mill"),

  gear("other", "Pull-up bar", "Sbarra per trazioni", "chin-up barra", COMMON),
  gear("other", "Dip bars", "Parallele per dip", "station stazione parallel", COMMON),
  gear("other", "Rings", "Anelli", "gymnastic ginnastica ring", COMMON),
  gear("other", "Suspension straps", "Cinghie per sospensione", "trainer allenamento", COMMON),
  gear("other", "Ab wheel", "Ruota per addominali", "roller rullo", COMMON),
  gear("other", "Hyperextension bench", "Panca per iperestensioni", "back extension hyperextension lombari romana roman chair ghd", COMMON),
  gear("other", "Jump box", "Box per salti", "plyo pliometrico cassa", COMMON),
  gear("other", "Medicine ball", "Palla medica", "slam wall medicinale", COMMON),
  gear("other", "Exercise ball", "Palla da ginnastica", "stability gym pilates svizzera swiss", COMMON),
  gear("other", "Foam roller", "Rullo per automassaggio", "massage massaggio", COMMON),
  gear("other", "Jump rope", "Corda per saltare", "skipping salto", COMMON),
  gear("other", "Dip belt", "Cintura per zavorra", "weight pesi catena", COMMON),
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
  gear("other", "Balance board", "Tavoletta propriocettiva", "equilibrio tavola"),
  gear("other", "Wrist roller", "Rullo per avambracci", "polsi"),
  gear("other", "Climbing rope", "Corda per arrampicata", "fune"),
  gear("other", "Chains", "Catene", "chain"),
  gear("other", "Punching bag", "Sacco da boxe", "heavy bag pugilato"),
  gear("other", "Mat", "Tappetino", "yoga materassino tappeto"),
  gear("other", "Bar collars", "Fermadischi", "clips fermi molle collari"),
  gear("other", "Wall bars", "Spalliera", "swedish svedese"),
  gear("other", "Half balance ball", "Mezza sfera per equilibrio", "propriocettiva balance dome"),
  gear("other", "Sliders", "Dischi scorrevoli", "gliding"),
  gear("other", "Captain's chair", "Sedia per alzate delle gambe", "knee raise ginocchia addominali"),
  gear("other", "Gloves", "Guanti"),
  gear("other", "Chalk", "Magnesite", "gesso"),
  gear("other", "Wrist wraps", "Fasce per polsi", "polsiere"),
  gear("other", "Knee sleeves", "Ginocchiere", "ginocchia"),
  gear("other", "Ankle strap for cables", "Cavigliera per cavi", "cable glutei"),
  gear("other", "Rope for cables", "Corda per cavi", "cable tricipiti triceps attachment"),
  gear("other", "Single handle for cables", "Maniglia singola per cavi", "cable attachment"),
  gear("other", "Close-grip handle for cables", "Triangolo per cavi", "cable maniglia v-bar row attachment"),
  gear("other", "Lat bar for cables", "Barra lat per cavi", "cable attachment"),
  gear("other", "Straight bar for cables", "Barra dritta per cavi", "cable attachment"),
];

/** Words without accents, and without the s of an English plural. */
const words = (text: string) => fold(text).replace(/'/g, "").split(/[^a-z0-9]+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
const joined = (text: string) => words(text).join("");
const NAMES = new Map(GEAR.map((g) => [g, words(`${g.en} ${g.it}`)]));
const ALL = new Map(GEAR.map((g) => [g, words(`${g.en} ${g.it} ${g.also ?? ""}`)]));

/** One letter wrong, missing or too many. */
function nearly(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y;
}

const starts = (list: string[], word: string) => list.some((x) => x.startsWith(word));
const starting = (list: string[], word: string) => starts(list, word) || (word.length >= 5 && list.some((x) => nearly(word, x)));

/** What is called so, in English or Italian: every word typed starts one of its words. Without any, what comes closest. */
export function searchGear(query: string): Gear[] {
  const typed = words(query);
  if (typed.length === 0) return [];
  const whole = joined(query);
  const has = (list: string[]) => typed.every((w) => starts(list, w));
  const found = GEAR.filter((g) => has(ALL.get(g)!) || (whole.length >= 4 && [g.en, g.it].some((n) => joined(n).startsWith(whole))));
  if (found.length > 0) return [...found.filter((g) => has(NAMES.get(g)!)), ...found.filter((g) => !has(NAMES.get(g)!))];
  const score = (g: Gear) => typed.filter((w) => w.length >= 3 && starting(ALL.get(g)!, w)).length;
  const most = Math.max(...GEAR.map(score));
  return most === 0 ? [] : GEAR.filter((g) => score(g) === most);
}

/** Whether what was typed is written in full in something found, so that it needs no accessory of its own. */
export function known(query: string): boolean {
  const typed = words(query);
  return GEAR.some((g) => typed.every((w) => ALL.get(g)!.includes(w)) || [g.en, g.it].some((n) => joined(n) === joined(query)));
}

const same = (a: string, b: string) => fold(a).trim() === fold(b).trim();

/** Whether a name written by anybody, in either language, is this one. */
export const isCalled = (g: Pick<Gear, "en" | "it">, name: string): boolean => same(g.en, name) || same(g.it, name);

/** The accessories of a gym that are not among those shown without searching. */
export const moreAccessories = (form: GymForm): GymForm["accessories"] => form.accessories.filter((a) => !GEAR.some((g) => g.common && g.to === "other" && isCalled(g, a.name)));
