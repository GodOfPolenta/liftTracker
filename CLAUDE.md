# CLAUDE.md — conventions for agents (and humans)

liftTracker is a public monorepo (AGPL-3.0-or-later; hardware designs CERN-OHL-S-2.0): web app (the logger), Android app,
ESP32 sensor firmware, Python tools, 3D-printable case, FastAPI backend. Code is written by AI agents; the
maintainer reviews, tests in the gym and decides.

## Golden rules

1. **Nothing personal or secret in the repo.** No keys, tokens, passwords, LAN
   addresses or hostnames, real training data, names of real users. The same holds
   for commit messages, issues, PR titles and bodies and release notes: no "requested
   by" line, no first names, no details about the people who use the maintainer's
   instance. Their gym equipment is described by type (rack, treadmill), without
   brands or models. Configuration
   only through environment variables (`backend/.env`, with `backend/.env.example` committed).
   Anonymous sensor sample dumps in `tools/samples/` are allowed.
2. **No third-party protected media.** Only data and artwork that may be
   redistributed, kept with their licence and credit: the exercise data of
   `yuhonas/free-exercise-db` (public domain). Icons and animations are the project's own. Third-party exercise GIFs and clips are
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
   dumps, within the tolerances in `docs/algorithm.md`. Golden tests enforce it in CI. Rules ported to Swift (`ios/Core`) change
   together with the Kotlin ones, with their tests.
7. **Authentication is mandatory** on every backend and MCP endpoint (per-user
   tokens), because people will expose their instance to a network.
8. **License headers.** New source files start with an SPDX line:
   `SPDX-License-Identifier: AGPL-3.0-or-later` (in `hardware/`:
   `CERN-OHL-S-2.0`). Only add dependencies whose licenses are compatible with the
   AGPL (no "non-commercial" or proprietary libraries; the only exception is in ADR 0040).

## Languages

- Code, identifiers, comments, commit messages, PR titles: **English**.
- Public documentation: **English**; top-level and per-folder READMEs also get an
  Italian version (`README.it.md`) where useful for end users.
- App UI: Italian and English (Android string resources), never hard-coded strings.
- Units: SI in storage and in the data model; conversions only in the UI.

## Tech stack (binding; see `docs/adr/`)

| Area | Choice |
| --- | --- |
| Android | Kotlin, Jetpack Compose, multi-module Gradle (`:core` pure Kotlin/JVM, `:app`, `:wear`), manual DI (`AppContainer`), Room, Kable for BLE |
| iPhone, Apple Watch (`ios/`, ADR 0022) | Swift, SwiftUI, no third-party code; rules in the package `ios/Core`, tested on Linux too; project made by XcodeGen; built unsigned in CI, signed there only for TestFlight (ADR 0034) |
| Garmin watches (`garmin/`, ADR 0033 and 0036, on trial) | Monkey C, Connect IQ; no Garmin library in the Android app; logic tested with Node.js, app built on a PC with Garmin's kit |
| Firmware | PlatformIO, Arduino framework, NimBLE-Arduino, own MPU-6050 register driver |
| Tools / backend / case | Python 3.12, uv, ruff, pytest; FastAPI; build123d |
| Web app (`web/`, ADR 0016) | TypeScript (strict), React, Vite, Vitest; no other runtime dependency; logic in `web/src/lib` with tests; served by the backend |
| CI/CD | GitHub Actions, path-filtered jobs, release on tag `vX.Y.Z`, images on GHCR |

`:core` must not depend on Android: it is shared with Wear OS, tested on the JVM and
kept portable to Kotlin Multiplatform.

## Workflow

- One branch and one PR per unit of work; small, working commits.
- Conventional commit style: `feat(android): …`, `fix(firmware): …`, `docs: …`,
  `chore(ci): …`. PR labels drive the generated changelog (`.github/release.yml`).
- `docs/checks.md` says what is checked on a change, by which test or reviewer, and how many times. Follow it for every
  change without being asked. A remark of the maintainer that holds for more than one page becomes a test or a written rule in the same PR.
- CI must be green before merging. Never skip, disable or weaken a test to get green.
- Every folder has a README explaining how to build, flash or run it **from Windows**
  (PowerShell), assuming nothing is installed yet.
- Algorithms get unit tests on recorded or synthetic dumps.
- When a human action is needed (measuring with calipers, flashing, gym tests,
  GitHub Secrets, NAS setup), stop and write step-by-step instructions.
- New decisions that are hard to reverse get a short ADR in `docs/adr/`.
- Ideas and requests not yet scheduled become GitHub issues labelled `backlog` and a
  priority (`priority-medium`, `priority-low`), linked from `docs/backlog.md`.

## Delegation and model choice ("Delega e scelta del modello")

The main session is the orchestrator: it talks with the maintainer, plans, writes
contracts and ADRs, commits, opens and merges PRs. It delegates work to the
subagents in `.claude/agents/`:

| Subagent | Model | Use it for |
| --- | --- | --- |
| `Explore` | haiku | Read-only search across more than 3 files or unfamiliar folders |
| `android-dev` | sonnet | Any change in `android/` larger than a trivial one-file edit |
| `algorithm-dev` | sonnet | Rep/set detection and VBT, Kotlin–Python parity, golden tests |
| `rules-checker` | haiku | Once per PR, before opening or updating it |
| `screen-reviewer` | sonnet | New or changed screens, before the maintainer sees them |
| `text-reader` | sonnet | New or changed texts of the apps |

Rules:

1. **Search:** delegate to `Explore` whenever answering needs more than 3 files or a
   folder not opened yet in this session. Read directly when you already know the
   path.
2. **Implementation:** delegate to the component subagent when the change spans
   more than one file or needs lint/test runs. Do trivial edits (one file, a few
   lines, docs typos) yourself.
3. **Do not delegate:** talking with the maintainer, decisions, contracts in
   `docs/`, ADRs, `CLAUDE.md`, CI workflows, commits, pushes, PRs and merges.
   Python in `tools/`, `backend/`, the web app in `web/` and the build123d case in
   `hardware/` also stay in the main session until a Python subagent is added with the first real code there.
4. **Before every PR:** run `rules-checker` on the branch. Fix every FAIL or
   explain it in the PR description.
5. **Escalate on a poor result:** retry the same task once with the next model up
   (haiku → sonnet → opus), passing `model` in the subagent call, when the result:
   - names files, symbols or commands that do not exist;
   - leaves lint or tests red after its own 2 attempts;
   - is incomplete, ignores part of the request, or breaks a golden rule;
   - for `algorithm-dev`, misses parity tolerances or contradicts the spec.

   Give the stronger model the previous attempt's report and what was wrong. If
   opus also fails, stop and ask the maintainer.
6. **Opus only through escalation:** no subagent defaults to opus.
7. **Replies stay short:** subagents answer with files touched, lint/test outcome
   and open problems, without code unless asked; ask for code explicitly when you
   need it.
8. **Do not set `CLAUDE_CODE_SUBAGENT_MODEL`:** each subagent's `model` field is the
   default, and escalation happens per call.

## Where things are

| Path | What |
| --- | --- |
| `.claude/agents/` | Subagents for delegated work (see above) |
| `.claude/hooks/` | Hook scripts used by subagents |
| `docs/adr/` | Architecture decision records |
| `docs/backlog.md` | Roadmap: what works, what is on trial, what may come |
| `docs/data-model.md` | Data model contract (app DB, backend, MCP) |
| `docs/mcp.md` | MCP server contract |
| `backend/src/lifttracker_backend/routine_guide.md` | Rules for assistants that write routines, served by the MCP server. Update it when the app reads routines differently |
| `docs/ble-protocol.md` | Sensor BLE GATT protocol |
| `docs/recording-format.md` | Raw sensor dump format |
| `docs/algorithm.md` | Rep / set detection and VBT algorithm spec |
| `docs/push-speed.md` | How the watch measures the speed of barbell pushes (on trial) |
| `docs/stats.md` | Rules for records, volume, e1RM and session timing |
| `docs/checks.md` | What is checked on a change: by itself, by reviewers, and how many times. Read it before any UI work |
| `docs/design.md` | Look and behaviour of every screen: web, Android, watch. Read it before any UI work |
| `docs/health-summary.md` | Rules for daily health data, trends and heart rate per workout |
| `docs/shared-routine.md` | Routines given to a friend or to anybody: link, QR code, what travels, loads, with an assistant |
| `docs/api.md` | Backend REST API (phase 4) |
| `docs/local-mode.md` | The app without a server: what works, where the data are, the backup file |
| `docs/app-host.md` | What the Android app gives the web app it shows |
| `docs/test-mode.md` | Test mode: what the apps write down during a test, and where |
| `docs/treadmill.md` | Treadmill in the Android app: automatic recording, heart rate held with the incline |
| `docs/cardio-machines.md` | Bikes, ellipticals, rowers, stair climbers: protocols, what the app reads and changes |
| `docs/ios.md` | iPhone and Apple Watch apps: what differs from Android |
| `docs/assistant.md` | The assistant inside the app: who can use it, what it may do, protections, spending limits |
| `docs/automations.md` | Events for home automations: one webhook, example with a smart plug |
| `docs/watch-protocol.md` | Workout on the watch: snapshots, events, Bluetooth |
| `docs/privacy.md` | What the apps keep, where, and who sees it; the stores link to it. Update it with any new data, permission or recipient |
| `docs/garmin.md` | Garmin watches: how they reach the Android app or the server, form of the messages, what differs from the other watches |

Files listed here may not exist yet; they are created by the PR that introduces them.
