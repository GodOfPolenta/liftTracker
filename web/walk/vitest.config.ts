// SPDX-License-Identifier: AGPL-3.0-or-later
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Apart from the unit tests: it needs the built demo and a browser (docs/checks.md).
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  test: { include: ["*.test.ts"], testTimeout: 60_000, hookTimeout: 60_000, maxConcurrency: 4, expect: { poll: { timeout: 10_000 } } },
});
