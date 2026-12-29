// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/**
 * Writes dist/sw.js from src/sw.template.js with the list of built files, so the app shell
 * works with no network after the first visit (ADR 0016).
 */
function serviceWorker(): Plugin {
  let outDir = "dist";
  return {
    name: "lifttracker-service-worker",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const path = join(dir, entry.name);
          if (entry.isDirectory()) walk(path);
          else if (entry.name !== "sw.js") files.push("./" + relative(outDir, path).split("\\").join("/"));
        }
      };
      walk(outDir);
      files.sort();
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const urls = ["./", ...files.filter((f) => f !== "./index.html")];
      const template = readFileSync("src/sw.template.js", "utf8");
      writeFileSync(
        join(outDir, "sw.js"),
        template.replace("__VERSION__", hash.digest("hex").slice(0, 16)).replace('"__FILES__"', JSON.stringify(urls)),
      );
    },
  };
}

const CATALOG = fileURLToPath(new URL("../backend/src/lifttracker_backend/catalog.json", import.meta.url));

/** The exercises of the backend as a file of the site, for the app without a server. */
function catalog(): Plugin {
  return {
    name: "lifttracker-catalog",
    configureServer(server) {
      server.middlewares.use("/catalog.json", (_, response) => response.end(readFileSync(CATALOG)));
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "catalog.json", source: readFileSync(CATALOG) });
    },
  };
}

/** The page where a Garmin watch is connected to a server (docs/garmin.md): a file of the public site, on its own. */
function garminPage(): Plugin {
  return {
    name: "lifttracker-garmin-page",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "garmin/index.html", source: readFileSync("demo/garmin/index.html") });
    },
  };
}

/** `--mode serverless`: the app without a server (docs/local-mode.md), served from a folder of a site. */
const local = () => ({
  base: "./",
  build: { outDir: "dist-local" },
  define: {
    "import.meta.env.VITE_CATALOG": JSON.stringify(createHash("sha256").update(readFileSync(CATALOG)).digest("hex").slice(0, 16)),
    // The public site has them beside the app, where the demo uses them too.
    "import.meta.env.VITE_ANIMATIONS": JSON.stringify(process.env.ANIMATIONS_URL ?? "../animations/"),
  },
});

/** `--mode demo`: the public demo (demo/), served from a folder of a site, with its storage in memory. */
const demo = {
  base: "./",
  build: { outDir: "dist-demo" },
  resolve: { alias: [{ find: /^\.\/idb$/, replacement: fileURLToPath(new URL("demo/idb.ts", import.meta.url)) }] },
};

/** The page of a server: one script, because the iPhone app keeps the page as one file (docs/ios.md). */
const served = { build: { rolldownOptions: { output: { codeSplitting: false } } } };

/** Shown in the settings, under "About". */
const version = { "import.meta.env.VITE_VERSION": JSON.stringify(JSON.parse(readFileSync(new URL("package.json", import.meta.url), "utf8")).version) };

export default defineConfig(({ mode }) => {
  const kind = mode === "demo" ? demo : mode === "serverless" ? local() : served;
  return {
    ...kind,
    define: { ...("define" in kind ? kind.define : {}), ...version },
    plugins: mode === "demo" ? [react(), garminPage()] : [react(), serviceWorker(), ...(mode === "serverless" ? [catalog()] : [])],
    server: { proxy: { "/api": "http://127.0.0.1:8000" } },
    test: { include: ["src/**/*.test.ts"] },
  };
});
