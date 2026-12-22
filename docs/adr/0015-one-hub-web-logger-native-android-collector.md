# 0015. One data hub: our own logger as a web app, native Android as collector

Date: 2026-12-22 · Status: Proposed

## Context

The goal of the project, restated by the maintainer: own all the training data, keep it
on hardware he controls, let an AI assistant coach from it, and see data from several
sources (strength workouts, watch, treadmill, scale, other sports) in one place. Two
athletes share one home gym; one uses Android with a Wear OS watch, the other an iPhone.

What was tried and learned:

- Both athletes currently log their strength sessions in a third-party tracking app.
  Letting an assistant write routines into it needs its paid tier for each athlete,
  which the maintainer wants to stop paying. Its free export (CSV) is enough to seed
  the history.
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
2. **The logger is ours and is built once, as a web app.** The backend serves an
   installable, offline-capable web app with routines, the live workout and history.
   Both athletes use the same one, on Android and on iOS. Every set stores its own
   start and end time (`data-model.md`), so time lost between sets can be reviewed
   afterwards without any in-app feature.
3. **Routines are written through the MCP server** (`mcp.md`, proposals validated
   against the shared equipment), not through a third-party app.
4. **History is seeded by a one-off import** from the other app's export or API
   (`data-model.md`, "Import from another app"). There is no continuous sync.
5. **Android stays native for what the web cannot do.** The existing app is the
   collector: it reads Health Connect (body mass and composition, heart rate, sleep,
   exercise sessions of other apps, routes when the user grants them), records
   treadmill sessions with heart rate, talks to the watch and the sensors, and uploads
   to the backend. It shows the web logger in a web view instead of having logging
   screens of its own; the Compose workout screens already written are retired once
   the web logger covers them.
6. **Nothing native is built for iOS.** Health data from an iPhone, if wanted, comes
   through a third-party export app that posts to the backend. Equipment that needs
   Bluetooth (treadmill, sensors) is recorded by an Android device, for either
   athlete's profile.
7. **Exercise media are fetched onto the user's own instance**, never committed
   (golden rule 2). The catalog can take metadata from sources whose licence allows
   redistribution; clips come from the user's own recordings or from a media pack the
   user has licensed.

This supersedes the "manual logger in the Android app" part of ADR 0003. Its principle
stays: sensors are optional and every feature works with manual logging only.

## Consequences

- Backlog items #25, #26, #27, #29, #31 are reopened, to be done in the web app; #10
  (iOS app) is replaced by the web app.
- A new component, `web/`, with its own stack decision (a later ADR) and CI job.
- Contracts come first: routines, catalog and equipment on the backend (`api.md`),
  MCP write tools (`mcp.md`), offline sync rules for the web app, health samples and
  cardio sessions (`data-model.md`).
- Replacing a mature logger is the largest piece of work in the project. Until the web
  logger is good enough in the gym, the athletes keep the other app; the switch is
  their call, per athlete.
- The web app needs HTTPS on the server; on a private network this means a VPN or a
  reverse proxy with a certificate. Golden rule 7 applies to it as to every endpoint.
- On iOS a web app has no vibration and no background execution: a rest timer cannot
  alert reliably with the screen locked unless the server sends a push notification.
- The assistant can read and write the hub only from a client on the same network as
  the server, unless the instance is exposed to the internet (`mcp.md`).
- The treadmill model tested so far accepts start, stop and incline over FTMS but
  refuses speed; its heart-rate-controlled program needs a BLE strap, which the watch
  can emulate (ADR 0014, untested on the treadmill).
