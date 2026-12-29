# 0029. The page without a server inside the phone apps

Date: 2026-12-27 · Status: Accepted

## Context

The app without a server (ADR 0027) runs from a static site. In a browser there is no watch, no treadmill and no rest
notification, and the browser may delete the data of a page not used for some time. The Android and iPhone apps have
all three, but show only the page of a server.

| Option | Why not, or why |
| --- | --- |
| The apps open the public site | The first start needs the network, and the site could change the app after the stores have checked it |
| A native copy of the pages | The same app written three times |
| **The same build inside the app, shown from an address of its own** | One app, works with no network from the first start |

## Decision

1. The apps carry the output of `npm run build:local`, made during their build.
2. At the first start the person chooses: **only this phone**, or **connect a server**. The choice can be changed later.
3. **The address of the page never changes**, because the browser files the data under it: `https://lifttracker.localhost`
   on Android, `lifttracker-app://local` on the iPhone, whose web view does not let an app answer for `https`.
   Nothing listens there: the app answers those requests itself, from its own files.
4. The page gets the host object of `docs/app-host.md` exactly as the page of a server does.
5. Connecting a server does not delete what the phone holds: going back finds it. The workouts move with the
   backup file, as between any two devices. *(Since 2026-12-29 the app carries that file by itself, after asking:
   `docs/app-host.md`, "Moving between the phone and a server".)*
6. The animations are not in the app (over 400 MB): they come from the public site one at a time, as in the browser.

## Consequences

- A new version of the page arrives with a new version of the app.
- The size of the app grows by about 7 MB, most of it the drawings of the exercises.
- Deleting the app, or its data, deletes the workouts: the reminder of the backup stays, and the app saves
  the file with the phone's own page for it.
- Cardio sessions stay in the app's own files and are listed on its treadmill page. Showing them in the page's
  progress is a later step.
