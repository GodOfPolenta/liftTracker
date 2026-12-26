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
          else if (entry.name !== "sw.js") files.push("/" + relative(outDir, path).split("\\").join("/"));
        }
      };
      walk(outDir);
      files.sort();
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const urls = ["/", ...files.filter((f) => f !== "/index.html")];
      const template = readFileSync("src/sw.template.js", "utf8");
      writeFileSync(
        join(outDir, "sw.js"),
        template.replace("__VERSION__", hash.digest("hex").slice(0, 16)).replace('"__FILES__"', JSON.stringify(urls)),
      );
    },
  };
}

/** `--mode demo`: the public demo (demo/), served from a folder of a site, with its storage in memory. */
const demo = {
  base: "./",
  build: { outDir: "dist-demo" },
  resolve: { alias: [{ find: /^\.\/idb$/, replacement: fileURLToPath(new URL("demo/idb.ts", import.meta.url)) }] },
};

export default defineConfig(({ mode }) => ({
  ...(mode === "demo" ? demo : {}),
  plugins: mode === "demo" ? [react()] : [react(), serviceWorker()],
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
  test: { include: ["src/**/*.test.ts"] },
}));
