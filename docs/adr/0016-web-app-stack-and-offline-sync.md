# 0016. Web app stack and offline sync

Date: 2026-12-22 · Status: Accepted

## Context

ADR 0015 makes the logger a web app served by the backend, used on Android and iOS,
installable and usable in a gym with no network. It must stay small enough for AI
agents to maintain and for the maintainer to review, and it must not add a second
server to run.

## Decision

- **Location and build:** a new top-level folder `web/`, built with Vite into static
  files. The backend image builds it in a Node stage and serves the result at `/`, so
  an installation is still one container and one port.
- **Language and UI:** TypeScript (strict) and React. No component library, no CSS
  framework, no state library: plain CSS and React state. Runtime dependencies are
  React and its router only; anything else needs a reason in the PR.
- **Domain logic** (plate maths, workout state, sync merge, rest timing, statistics)
  lives in `web/src/lib/` as pure functions with unit tests (Vitest) beside them. UI
  code does not contain logic that decides what is stored.
- **Storage on the device:** IndexedDB holds the documents of `data-model.md` ("Sync")
  and an outbox of changes not yet sent. The app works from IndexedDB first and talks
  to the server when it can.
- **Sync:** document-level last-write-wins with the server `seq` feed (`api.md`). A
  change is written locally, queued, sent with `PUT`, and retried until the server
  answers; `409` means the server copy is newer and replaces the local one.
- **Offline shell:** a service worker caches the app's own files and the exercise
  catalog; media are cached as they are viewed. The iPhone app, where a page has no service worker, keeps a copy of
  the page itself (`ios.md`).
- **New versions:** an open page asks the server once a minute, while it is on screen, whether
  there is a newer version, and reloads by itself. It does so only on the home page or on the list of
  routines, with no workout in progress and nothing being typed.
- **Authentication:** the per-user bearer token, entered once and kept in the app's
  storage on that device. No cookies, no passwords, no account system.
- **Languages:** Italian and English from message files; no hard-coded UI strings.
- **CI:** a path-filtered job runs the strict type check, the unit tests and the build for `web/`.

## Consequences

- Node becomes a build-time dependency of the backend image and of CI, not of the
  running container.
- Installing the app and the service worker need HTTPS (or `localhost`); over plain
  HTTP on the local network the app still works in a browser tab, online only.
- A token kept in browser storage can be read by any script running on that origin,
  so the app loads no third-party scripts and the backend sends a strict Content
  Security Policy.
- Last-write-wins per document can lose one side of a simultaneous edit. That is
  accepted for a household; routine revisions keep the history.
- The Android app embeds the same web app in a web view (ADR 0015); the bridge it
  offers to the page (for example heart rate during a set) is a later contract.
