# The app without a server

Version 0.7. The web app built with `npm run build:local` keeps everything on the device and needs no server
(ADR 0027). It is the same app: same pages, same documents (`data-model.md`), same rules (`stats.md`).

## What works

| Works | Needs a server |
| --- | --- |
| Workouts, with rests, supersets, warm-ups and timed sets | Several people, groups, friends, coach |
| Routines, own exercises, the gym and its equipment | The same data on several devices |
| Records, progress, calendar, muscles, held load | Health data, heart rate, recorded cardio sessions |
| Backup to a file, and back | An assistant through MCP, its notes and comments |
| A routine shared or received with a link or QR code (`shared-routine.md`) | Sending it to a friend |
| Routines written by one's own AI, by copy and paste (`shared-routine.md`) | |
| Use with no network | Earlier versions of a routine, import from other apps |

**In the phone apps** (ADR 0029) the same page is inside each app and has also the watch, the treadmill for a set of a workout
and the rest notification (`app-host.md`). The iPhone app does the same. Cardio sessions stay in the app's own files, are listed on its
treadmill page and go to a server if one is connected later.

## First start

The first page explains where the data are and has two ways on: **begin**, or **load a backup**. A name is optional.
Ready routines (`shared-routine.md`) work here too.
Inside the phone apps there is a third, **connect a server** (`serverOpen` in `app-host.md`): the page is also what one sees after
"Delete everything", when the app no longer asks where to keep the data. The same line is in Settings, so nothing has to be deleted
first: the app offers to upload the workouts of the phone to the server ("To a server and back"). In a browser the page says to open the server's address.
On an iPhone the page first says to add the app to the Home Screen: Safari keeps the data of a page and those of the
app on the Home Screen apart, and may delete the data of a page not opened for some time.

The app asks the browser to keep its storage (`navigator.storage.persist()`); the browser may refuse.

## Where the data are

In IndexedDB, in the same stores as with a server: `docs`, `outbox` (always empty here) and `kv`. The token is the word
`local`, which is never sent anywhere. The person has a random id made on the device.

Requests of the app (`api.md`) are answered inside the page by `web/src/local/server.ts`:

| Request | Answer |
| --- | --- |
| `GET /api/v1/me` | The person and the profile kept on the device |
| `GET /api/v1/stats/workouts/{id}` | `records` and `previous_same_routine` |
| `GET /api/v1/stats/exercises/{id}`, `periods`, `progress`, `activity`, `lifts` | As in `stats.md`, without recorded cardio sessions and health data |
| Anything else | `404` with the code `needs_server` |

`GET /api/v1/media/{id}` is answered with the animations below, and the profile's `animation_styles` are `["3d"]`.

**One window at a time.** Two pages open together would write over each other. The page in use holds a lock
(`navigator.locks`); another one says so and offers to take its place, and the first then stops.

**Nothing fails in silence.** If the storage cannot be read at the start, the app says so and only offers to try again: beginning
or loading a backup there could cover data that exist. If something cannot be saved, a message stays on every
page. A backup is loaded whole or not at all.

The catalog of exercises is a file of the site (`catalog.json`), the same as the backend's.

**A second copy inside the phone apps.** A phone short of space may empty the storage of a web view. The page therefore hands
its backup file (below) to the app after every change (`copyKeep` in `app-host.md`), and the app keeps it among its own
files. A page that starts with nothing and finds that copy offers to take it back;
one that finds there newer documents, because a save of its own had failed, takes them by itself before it writes the copy again. "Delete everything" empties the copy too.
It is no replacement for the backup: deleting the app deletes both. On the iPhone it is part of the phone's own backup.

## To a server and back

Inside the phone apps nobody has to touch a file (`app-host.md`, "Moving between the phone and a server"):

- **Connecting a server** asks once whether to upload what is on the phone, to which server and in whose profile. "Not now" leaves a line in
  "Data and copies". The upload goes on by itself after a lost connection. The phone's own data stay where they were.
- **"Disconnect from the server"**, in the settings, syncs, asks, and leaves workouts, routines, gym, own exercises and body weights on
  the phone. Health data, recorded cardio sessions and notes stay on the server.
- **From one server to another** is the two in a row.
- **Animations:** connecting frees the ones downloaded, which a server gives by itself. Coming back, the page asks once whether to download those of the routines.

In a browser the way is the backup file.

## Animations

Taken from the site one file at a time, about 1 MB for each exercise and side, and kept on the device (Cache Storage
`animations`, or a database of the same name where a web view has no Cache Storage). Only the `3d` style, with the man or the woman. The index and the choice between them follow `api.md`, "Exercise media".

- **In advance:** the main side of the exercises in the routines, one after the other, unless turned off on this device or the
  phone says that it is on mobile data or saving data. An iPhone does not say.
- **When opened:** any other exercise, and the other side when it is asked for. From then on they work with no network.
- **Corrected ones** are noticed by `versions.json`, a mark for each file, read once after each start; a file kept with another
  mark is taken again and shown the next time.
- Settings, Exercise pictures, show how much space they take and can free it. Icons are part of the app.

The address is `ANIMATIONS_URL` when the app is built; by default `../animations/`, next to the app. The phone apps use the
public site.

## Backup

One JSON file, `lifttracker-<date>.json`:

```json
{
  "schema": "lifttracker.backup/1",
  "created_at": "2026-12-27T10:00:00.000Z",
  "name": "Alex",
  "profile": {},
  "workouts": [], "routines": [], "gyms": [], "exercises": [], "measurements": []
}
```

- `measurements` are the body weights typed on this device. The files made before 0.5 do not have the list, and are still read.
- The lists hold whole documents as in `data-model.md`, own exercises only. The workout in progress and deleted documents are left out.
- **Loading** adds to what is there. Of two copies of the same document the one with the newer `updated_at` stays; a
  document deleted here and present in the file comes back. The profile is taken only on a device that has just
  started.
- The workout in progress, or being corrected, is not replaced.
- A file with another `schema`, or with a document without `id` or `updated_at`, is refused as a whole.
- **On a server** the same two buttons are in the settings of the app, so the way goes in both directions. The app
  syncs first and then saves what the device holds. If the sync does not work it saves all the same and says so.
  Health data, cardio sessions, notes and the sharing of a gym stay on the server.
- **Loading on a server:** the documents are loaded on the device and then sent
  like any change made there (`PUT`, `api.md`). The profile and `group_ids` of a gym are not taken.
- The app reminds of the backup on the first page when at least 3 workouts have been finished since the last one, the
  first of them more than 7 days ago.

## Versions

| Version | Change |
| --- | --- |
| 0.1 | First version, in the browser: <https://polentalabs.github.io/liftTracker/app/> |
| 0.2 | Inside the Android app; corrected animations noticed by one list |
| 0.3 | Inside the iPhone app; a second copy kept by the apps |
| 0.6 | "Connect a server" on the first page and in Settings of the phone apps |
| 0.7 | To a server and back without files, inside the phone apps |
