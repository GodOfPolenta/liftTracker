# CLAUDE.md — conventions for agents (and humans)

liftTracker is a public monorepo (AGPL-3.0-or-later; hardware designs CERN-OHL-S-2.0): Android app, ESP32 sensor firmware,
Python tools, 3D-printable case, FastAPI backend. Code is written by AI agents; the
maintainer reviews, tests in the gym and decides.

## Golden rules

1. **Nothing personal or secret in the repo.** No keys, tokens, passwords, LAN
   addresses or hostnames, real training data, names of real users. Configuration
   only through environment variables (`.env`, with `.env.example` committed).
   Anonymous sensor sample dumps in `tools/samples/` are allowed.
2. **No third-party protected media.** Only redistributable data
   (`yuhonas/free-exercise-db`, public domain). Third-party exercise GIFs are
   downloaded at install time onto the user's own instance, never committed and
   never baked into Docker images.
3. **No third-party trademarks** (e.g. commercial VBT product names) in project
   names, UI strings or identifiers.
4. **Contracts first.** Interfaces between components live in `docs/` and are
   written or updated *before* the code that implements them. A PR that changes a
   contract updates every component that uses it, in the same PR or linked PRs.
5. **Sensors are optional.** Every app feature must work with manual logging only.
   Sensor data enriches sets; it is never required.
6. **Algorithm parity.** The Kotlin (`android/core`) and Python (`tools/`)
   implementations of the algorithm must produce the same results on the same
   dumps, within the tolerances in `docs/algorithm.md`. Golden tests enforce it in CI.
7. **Authentication is mandatory** on every backend and MCP endpoint (per-user
   tokens), because people will expose their instance to a network.
8. **License headers.** New source files start with an SPDX line:
   `SPDX-License-Identifier: AGPL-3.0-or-later` (in `hardware/`:
   `CERN-OHL-S-2.0`). Only add dependencies whose licenses are compatible with the
   AGPL (no "non-commercial" or proprietary libraries).

## Languages

- Code, identifiers, comments, commit messages, PR titles: **English**.
- Public documentation: **English**; top-level and per-folder READMEs also get an
  Italian version (`README.it.md`) where useful for end users.
- App UI: Italian and English (Android string resources), never hard-coded strings.
- Units: SI in storage and in the data model; conversions only in the UI.

## Tech stack (binding; see `docs/adr/`)

| Area | Choice |
| --- | --- |
| Android | Kotlin, Jetpack Compose, multi-module Gradle (`:core` pure Kotlin/JVM, `:app`, later `:wear`), manual DI (`AppContainer`), Room, Kable for BLE |
| Firmware | PlatformIO, Arduino framework, NimBLE-Arduino, own MPU-6050 register driver |
| Tools / backend / case | Python 3.12, uv, ruff, pytest; FastAPI; build123d |
| CI/CD | GitHub Actions, path-filtered jobs, release on tag `vX.Y.Z`, images on GHCR |

`:core` must not depend on Android: it is shared with Wear OS, tested on the JVM and
kept portable to Kotlin Multiplatform.

## Workflow

- One branch and one PR per unit of work; small, working commits.
- Conventional commit style: `feat(android): …`, `fix(firmware): …`, `docs: …`,
  `chore(ci): …`. PR labels drive the generated changelog (`.github/release.yml`).
- CI must be green before merging. Never skip, disable or weaken a test to get green.
- Every folder has a README explaining how to build, flash or run it **from Windows**
  (PowerShell), assuming nothing is installed yet.
- Algorithms get unit tests on recorded or synthetic dumps.
- When a human action is needed (measuring with calipers, flashing, gym tests,
  GitHub Secrets, NAS setup), stop and write step-by-step instructions.
- New decisions that are hard to reverse get a short ADR in `docs/adr/`.
- Ideas and requests not yet scheduled become GitHub issues labelled `backlog` and a
  priority (`priority-medium`, `priority-low`), summarised in `docs/backlog.md`.

## Where things are

| Path | What |
| --- | --- |
| `docs/adr/` | Architecture decision records |
| `docs/backlog.md` | Roadmap by phase and backlog |
| `docs/data-model.md` | Data model contract (app DB, backend, MCP) |
| `docs/mcp.md` | MCP server contract |
| `docs/ble-protocol.md` | Sensor BLE GATT protocol |
| `docs/recording-format.md` | Raw sensor dump format |
| `docs/algorithm.md` | Rep / set detection and VBT algorithm spec |
| `docs/api.md` | Backend REST API (phase 4) |

Files listed here may not exist yet; they are created by the PR that introduces them.
