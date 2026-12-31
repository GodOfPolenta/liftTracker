// SPDX-License-Identifier: AGPL-3.0-or-later
// Every setting, once: the list of the settings and its search both come from here (docs/design.md, "Layout").

import { en, it, type MessageKey } from "./messages";
import { fold, startsWords, wordsOf } from "./search";

/** What decides which settings a person has. */
export interface Who {
  /** The app without a server. */
  local: boolean;
  /** A real server, with other people on it. */
  server: boolean;
  /** The public demo. */
  demo: boolean;
  admin: boolean;
  /** Can read what people say of the app. */
  reads: boolean;
  /** How many styles of animations there are. */
  styles: number;
  /** Subjects of the phone app around the page (docs/app-host.md, `settingsSubjects`). */
  app: ReadonlySet<string>;
  /** The phone app can beep on vibrate or silent. */
  beeps: boolean;
  /** An older phone app: all its settings are behind one line. */
  oldApp: boolean;
  /** The phone app has a screen for the address of the server. */
  serverScreen: boolean;
  /** Not the Android app, which has its own way to a Garmin watch. */
  garmin: boolean;
  /** The phone app can go on without the server. */
  leaves: boolean;
  /** This phone holds data that are not on the server. */
  waits: boolean;
}

interface Entry {
  title: MessageKey;
  /** What people call it when they do not find our word, in both languages. */
  words: string;
  when?: (who: Who) => boolean;
}

/** `path`: a page of the web app. `subject`: a screen of the phone app. Neither: a line of the list, or the app's server screen. */
interface PageEntry extends Entry {
  /** Missing for a page that only the search leads to: it is not a setting. */
  group?: Group;
  path?: string;
  subject?: string;
}

export const GROUPS = ["training", "app", "data", "admin", "about"] as const;
export type Group = (typeof GROUPS)[number];

const onServer = (who: Who) => who.server;
const has = (subject: string) => (who: Who) => who.app.has(subject);

const pages = {
  training: { group: "training", title: "more.training", path: "/more/training", words: "gym palestra" },
  watch: { group: "training", title: "more.watch", subject: "watch", words: "garmin apple watch wear os galaxy smartwatch wrist polso sensor sensore bluetooth", when: has("watch") },
  machines: { group: "training", title: "more.machines", subject: "machines", words: "treadmill tapis roulant bike bici cyclette rower vogatore elliptical ellittica stepper incline pendenza bluetooth", when: has("machines") },
  health: { group: "training", title: "more.health", subject: "health", words: "health connect apple salute heart rate battito cardio sleep sonno steps passi weight peso permissions permessi", when: (who) => who.server && who.app.has("health") },
  phone: { group: "training", title: "more.app", subject: "", words: "garmin apple watch bluetooth treadmill tapis roulant salute health heart battito server version versione test mode", when: (who) => who.oldApp },
  words: { group: "app", title: "more.look", path: "/more/look", words: "" },
  pictures: { group: "app", title: "more.pictures", path: "/more/pictures", words: "look aspetto video" },
  friends: { title: "nav.people", path: "/people", words: "friends amici coach share condividi condivisione copy copia trainer allenatore group gruppo privacy who sees chi vede", when: onServer },
  assistant: { group: "app", title: "assistant.title", path: "/more/assistant", words: "ai ia claude chatgpt chat artificial intelligence intelligenza artificiale", when: (who) => !who.local },
  ownai: { title: "ownai.title", path: "/ownai", words: "assistant assistente ia claude chatgpt gemini artificial intelligence intelligenza artificiale", when: (who) => who.local },
  connect: { group: "data", title: "local.connect", words: "sync sincronizza account address indirizzo qr code codice another phone altro telefono", when: (who) => who.local && who.serverScreen },
  devices: { group: "data", title: "devices.title", path: "/more/devices", words: "phones telefoni computer lost perso new nuovo account profile profilo log out logout sign out esci disconnect scollega disconnetti", when: onServer },
  data: { group: "data", title: "more.data", path: "/more/data", words: "" },
  people: { group: "admin", title: "people.server", path: "/more/people", words: "add aggiungi invite invita user utente administrator amministratore", when: (who) => who.server && who.admin },
  feedback: { group: "admin", title: "said.title", path: "/more/feedback", words: "problems problemi ideas idee bug", when: (who) => who.reads },
  vitals: { title: "health.title", path: "/progress/health", words: "weight peso sleep sonno steps passi heart battito measurements misure", when: (who) => !who.local },
  disconnect: { title: "phone.leave", words: "log out logout sign out esci disconnetti remove rimuovi change cambia only this phone solo questo telefono", when: (who) => who.leaves },
  about: { group: "about", title: "about.title", path: "/more/about", words: "help aiuto info" },
} satisfies Record<string, PageEntry>;

export type PageId = keyof typeof pages;
export const PAGES: Readonly<Record<PageId, PageEntry>> = pages;

/** What stands inside the pages. Each has its mark in its page: `at("units")`. */
const settings = {
  gym: { page: "training", title: "more.gym", words: "equipment attrezzi bars bilancieri plates dischi dumbbells manubri owner proprietario share condividi" },
  gymCode: { page: "training", title: "gym.have", words: "qr gym palestra scan inquadra", when: onServer },
  rest: { page: "training", title: "more.defaultRest", words: "timer pause pausa seconds secondi riposo" },
  beep: { page: "training", title: "more.beep", words: "bip cicalino avviso audio sound suono suoneria ring volume vibrate vibrazione silent silenzioso alarm sveglia timer riposo watch orologio", when: (who) => who.beeps },
  language: { page: "words", title: "more.language", words: "english inglese italiano italian translation traduzione" },
  names: { page: "words", title: "more.exerciseNames", words: "english inglese italiano italian" },
  units: { page: "words", title: "more.units", words: "kg lb pounds libbre miles miglia km metric metrico imperial imperiale weight peso distance distanza" },
  figure: { page: "pictures", title: "more.figure", words: "3d drawn disegnata muscles muscoli icons" },
  model: { page: "pictures", title: "more.model", words: "man uomo woman donna female male" },
  animations: { page: "pictures", title: "more.animations", words: "video gif 3d drawn disegnate", when: (who) => who.styles > 1 },
  space: { page: "pictures", title: "space.title", words: "download scarica video offline space spazio memory memoria storage free libera", when: (who) => who.local },
  notes: { page: "assistant", title: "coach.notes", words: "goals obiettivi limitations limitazioni injury infortunio memory memoria notes note" },
  connectAi: { page: "assistant", title: "assistant.connect", words: "claude chatgpt mcp key chiave api permissions permessi", when: onServer },
  connectDevice: { page: "devices", title: "devices.connect", words: "phone telefono computer qr code codice pair abbina" },
  garmin: { page: "devices", title: "garmin.title", words: "watch orologio smartwatch wrist polso forerunner", when: (who) => who.garmin },
  address: { page: "devices", title: "devices.address", words: "address indirizzo url token remove rimuovi change cambia", when: (who) => who.serverScreen && !who.oldApp },
  sync: { page: "data", title: "more.sync", words: "synchronize sincronizza server send invia pending", when: (who) => !who.local },
  upload: { page: "data", title: "phone.title", words: "upload carica server move sposta transfer trasferisci sync sincronizza", when: (who) => who.waits },
  import: { page: "data", title: "import.title", words: "csv another app altra history storico", when: onServer },
  download: { page: "data", title: "data.title", words: "zip export esporta download scarica spreadsheet foglio privacy gdpr", when: onServer },
  leave: { page: "data", title: "leave.action", words: "account delete cancella remove rimuovi", when: (who) => who.server && !who.admin },
  backup: { page: "data", title: "backup.title", words: "save salva restore ripristina load carica file export esporta new nuovo phone telefono change cambio", when: (who) => !who.demo },
  erase: { page: "data", title: "backup.erase", words: "reset delete elimina remove rimuovi", when: (who) => who.local },
  addPerson: { page: "people", title: "people.title", words: "add aggiungi invite invita invitation invito qr link poster sign cartello member membro delete elimina" },
  groups: { page: "people", title: "people.groups", words: "friends amici family famiglia coach" },
  version: { page: "about", title: "about.versionTitle", words: "update aggiornamento number numero" },
  privacy: { page: "about", title: "about.privacy", words: "gdpr policy informativa data dati" },
  licences: { page: "about", title: "about.licences", words: "source sorgente github agpl font typeface carattere open" },
  phoneApp: { page: "about", title: "about.phone", words: "test mode modalità log version versione problem problema app", when: has("app") },
} satisfies Record<string, Entry & { page: PageId }>;

export type SettingId = keyof typeof settings;
export const SETTINGS: Readonly<Record<SettingId, Entry & { page: PageId }>> = settings;

/** The mark of a setting in its page: where the search arrives. */
export function at(id: SettingId): { "data-setting": SettingId; tabIndex: -1 } {
  return { "data-setting": id, tabIndex: -1 };
}

export const shown = (entry: Entry, who: Who): boolean => entry.when?.(who) ?? true;

export interface Found {
  page: PageId;
  /** Missing when the page itself was found. */
  setting?: SettingId;
  title: MessageKey;
}

const both = (key: MessageKey) => fold(`${en[key]} ${it[key]}`);

/** The settings this person has whose name, page or other words have a word beginning with each one typed; those named so first. */
export function searchSettings(query: string, who: Who): Found[] {
  const words = wordsOf(query).filter((w) => /[a-z0-9]/.test(w));
  if (words.length === 0) return [];
  const found: { rank: number; hit: Found }[] = [];
  const look = (hit: Found, entry: Entry, page: PageEntry | null) => {
    const title = both(entry.title);
    const own = `${title} ${fold(entry.words)}`;
    const begins = [en, it].some((of) => fold(of[entry.title]).startsWith(words.join(" ")));
    const rank = begins ? 0 : startsWords(title, words) ? 1 : startsWords(own, words) ? 2 : page && startsWords(`${own} ${both(page.title)}`, words) ? 3 : null;
    if (rank !== null) found.push({ rank, hit });
  };
  for (const page of Object.keys(PAGES) as PageId[]) {
    if (!shown(PAGES[page], who)) continue;
    look({ page, title: PAGES[page].title }, PAGES[page], null);
    for (const setting of Object.keys(SETTINGS) as SettingId[]) {
      const entry = SETTINGS[setting];
      if (entry.page === page && shown(entry, who)) look({ page, setting, title: entry.title }, entry, PAGES[page]);
    }
  }
  return found.sort((a, b) => a.rank - b.rank).map((f) => f.hit);
}
