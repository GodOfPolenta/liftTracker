# 0015. One data hub: external logger first, native Android, web app elsewhere

Date: 2026-12-22 · Status: Proposed

## Context

The goal of the project, restated by the maintainer: own all the training data, keep it
on hardware he controls, let an AI assistant coach from it, and see data from several
sources (strength workouts, watch, treadmill, scale, other sports) in one place. Two
athletes share one home gym; one uses Android with a Wear OS watch, the other an iPhone.

What was tried and learned:

- Building a full manual logger first (ADR 0003, backlog #25–#31) competes with mature
  tracking apps on the part they do best. Both athletes currently log their strength
  sessions in a third-party tracking app and are satisfied with it for logging.
- Adopting a third-party self-hosted tracker as the logging base was tried in early
  December 2026 and dropped: too many features that are not needed and exercise media
  the maintainer does not like.
- The third-party tracking app in use exposes workouts through an API, but only with
  the start and end of the whole workout: no time per set, no heart rate, and cardio as
  distance and duration only. These are exactly the data the maintainer wants to review
  (where time is lost between sets, heart rate per set, treadmill sessions).
- A web app cannot read Health Connect or Apple Health, cannot use Bluetooth on iOS and
  cannot run in the background. Reading Health Connect, writing to it, reading another
  app's exercise route (consent per route, in the foreground), the watch and the
  treadmill all need a native Android app, which this repository already has.
- A native iOS app needs a paid developer membership to stay installed for more than a
  few days. A web app installed to the home screen needs neither, but needs HTTPS.

## Decision

1. **The backend is the hub.** Every source ends up in the backend on the user's own
   server, per user, and the MCP server reads from there. Storage stays SI and
   source-tagged, so the same quantity from two sources can be told apart.
2. **Logging stays in the external tracking app for now.** The backend syncs workouts
   from it periodically, with the deterministic ids of the one-off import
   (`data-model.md`), so a re-sync replaces instead of duplicating. Our own logger is no
   longer a goal in itself; it is built only if and when it records something the
   external app cannot (first candidate: time per set).
3. **Android is native.** The existing app becomes the collector on Android: it reads
   Health Connect (body mass and composition, heart rate, sleep, exercise sessions of
   other apps, routes when the user grants them), records the treadmill and the watch,
   and uploads to the backend. No third-party bridge app is needed on Android.
4. **Every other platform gets the web app.** The backend serves an installable web
   app that shows the hub's data to both users. On iOS, health data, if wanted, comes
   through a third-party export app that posts to the backend; nothing native is built
   for iOS.
5. **No screen is built twice until a logger of our own exists.** While logging is
   external, the Android app has collection screens only and the web app has review
   screens only.
6. **Set timing without a logger of our own:** the watch records motion and heart rate
   for the whole session (ADR 0013); set start and end times are reconstructed after
   the fact and matched to the synced workout. This is analysis done at review time,
   not an in-app feature, until it proves reliable.

This narrows ADR 0003: sensors stay optional and every feature still works without
them, but "manual logging first" is replaced by "external logging first".

## Consequences

- Backlog items #25, #26, #27, #29, #31 (logger features) stay paused; #10 (iOS app) is
  replaced by the web app.
- New contracts are needed before code: periodic sync from the external app and a
  per-user credential for it (`api.md`), health samples and externally recorded
  exercise sessions (`data-model.md`, `api.md`), MCP tools for them (`mcp.md`).
- The web app needs HTTPS on the server; on a private network this means a VPN or a
  reverse proxy with a certificate. Golden rule 7 applies to it as to every endpoint.
- The assistant can read the hub only from a client on the same network as the server,
  unless the instance is exposed to the internet (`mcp.md`).
- The data depends on the external app's API staying available and on its terms. If it
  goes away, the history already synced stays in the hub and the logger of point 2
  becomes necessary.
- Reconstructing set times from the wrist is unproven; if it does not work, time per
  set needs either our own logger or a manual marker on the watch.
- Exercise media remain an open point (#36): no redistributable set of realistic
  clips was found, so media stay user-provided, on the user's own instance.
