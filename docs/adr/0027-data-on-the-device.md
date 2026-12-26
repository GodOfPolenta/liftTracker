# 0027. Data on the device, without a server

Date: 2026-12-27 · Status: Accepted

## Context

Until now the app needed a server: without one nothing could be logged. Most people who want to try it have no server
and will not install one.

| Option | Why not, or why |
| --- | --- |
| A server of the project for everybody | Costs, health data of strangers, duties towards them. Against the idea of the project |
| A second, simpler app | Two apps to keep the same |
| The backend compiled to run in the browser | Tens of MB, and a second place where data live |
| **The same web app, answered by a module inside the page** | One app. The rules of the statistics exist in Python and in TypeScript |

## Decision

1. **One app, two places for the data.** `npm run build:local` builds the web app that keeps everything on the device
   ([`docs/local-mode.md`](../local-mode.md)). The pages do not know where the answers come from: `web/src/local/`
   answers the requests of `docs/api.md` that make sense without a server, and the others are not shown.
2. **The rules of the statistics are written twice, on purpose**, in Python and in TypeScript. One file of
   examples (`web/src/lib/stats-examples.json`) is checked by the tests of both: a rule changed on one side only
   fails there. This replaces "never computed in two places" in `docs/stats.md`.
3. **A backup is a file of the person's**, and the same file moves the data to another phone or to a server. The
   app on a server reads it and sends the documents like any other change, so there is no new endpoint.
4. **No account, no request to anybody**, apart from the files of the app itself and its animations.
5. The first version runs in the browser from a static site. The Android and iPhone apps will carry the same build
   inside; until then the page they show is still the one of the server.

## Consequences

- Deleting the data of the browser deletes the workouts. The app asks the browser to keep them, reminds of
  the backup, and says so before the first start.
- A static page over HTTPS cannot reach a server on a home network over plain HTTP. Moving to a server therefore
  goes through the file, not through an address typed in.
- What needs a server stays there: several people, devices kept the same, an assistant through MCP, health data,
  recorded cardio, events for home automations.
