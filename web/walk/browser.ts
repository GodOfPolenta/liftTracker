// SPDX-License-Identifier: AGPL-3.0-or-later
// The built demo in a browser, with its invented data (README, "Walk through the app").
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright-core";
import { preview } from "vite";

const WEB = fileURLToPath(new URL("..", import.meta.url));
const DEMO = `${WEB}dist-demo`;

export const SIZES = { phone: { width: 360, height: 740 }, wide: { width: 1280, height: 800 } } as const;
export type Size = keyof typeof SIZES;
export type Language = "it" | "en";
export type Theme = "light" | "dark";

/** Chrome of this computer, or the browser at CHROME_PATH. */
function launch(): Promise<Browser> {
  const path = process.env.CHROME_PATH ?? ["/opt/pw-browsers/chromium"].find(existsSync);
  return chromium.launch(path ? { executablePath: path } : { channel: "chrome" });
}

export interface Demo {
  open(path: string, options?: { size?: Size; language?: Language; theme?: Theme; scale?: number }): Promise<{ page: Page; errors: string[] }>;
  close(): Promise<void>;
}

export async function startDemo(): Promise<Demo> {
  if (!existsSync(`${DEMO}/data.it.json`)) throw new Error("No demo in dist-demo: build it first (README, \"Public demo\").");
  const server = await preview({ root: WEB, configFile: false, build: { outDir: DEMO }, preview: { port: 0, host: "127.0.0.1" }, logLevel: "error" });
  const { port } = server.httpServer.address() as { port: number };
  const browser = await launch();
  return {
    async open(path, { size = "phone", language = "it", theme = "light", scale = 1 } = {}) {
      const context = await browser.newContext({
        viewport: SIZES[size],
        deviceScaleFactor: scale,
        locale: language,
        colorScheme: theme,
        hasTouch: size === "phone",
        reducedMotion: "reduce",
        serviceWorkers: "block",
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      const live = path === "/workout";
      await page.goto(`http://127.0.0.1:${port}/#${live ? pages()[ROUTINE]! : path}`);
      if (live) await page.locator(".stays .primary").click();
      await page.locator(live ? "h1.workout-name" : "h1").first().waitFor({ timeout: 15_000 });
      return { page, errors };
    },
    async close() {
      await browser.close();
      await server.close();
    },
  };
}

type Doc = { id: string; ended_at?: string | null; deleted_at?: string | null };

/** Where the page of a routine is in the list: a workout starts from there. */
const ROUTINE = 5;

/** Every page of the app that the demo can show. A page added to App.tsx goes here, or among those left out. */
export function pages(): string[] {
  const rows = JSON.parse(readFileSync(`${DEMO}/data.it.json`, "utf8")) as { key: string; kind?: string; path?: string; value: any }[];
  const first = (kind: string) => (rows.find((r) => r.key === "doc" && r.kind === kind)!.value as Doc).id;
  const cardio = rows.find((r) => r.path === "/api/v1/cardio")!.value.sessions[0].id as string;
  const exercise = rows.find((r) => r.path?.startsWith("/api/v1/stats/exercises/"))!.path!.split("/").pop()!;
  const routine = `/routines/${first("routine")}`;
  return [
    "/", "/routines", "/history", "/progress", "/people",
    routine, `${routine}/edit`, `${routine}/share`, `${routine}/qr`, "/routine", "/ready", "/ready/machines",
    `/history/${first("workout")}`, `/history/${first("workout")}/routine`, `/cardio/${cardio}`,
    `/exercise/${exercise}`, "/progress/health", "/progress/heart",
    "/assistant", "/people/invite", "/people/code", "/people/copy",
    "/more", "/more/training", `/more/gym/${first("gym")}`, "/more/gym-code", "/more/coach", "/more/about", "/more/look", "/more/pictures",
    "/more/data", "/more/import", "/more/feedback", "/more/assistant", "/more/devices", "/more/people", "/more/people/invite", "/more/people/invite/demo", "/join/demodemodemodemodemo01",
    "/workout",
  ];
}
