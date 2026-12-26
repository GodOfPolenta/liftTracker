# The app without a server

Version 0.1. The web app built with `npm run build:local` keeps everything on the device and needs no server
(ADR 0027). It is the same app: same pages, same documents (`data-model.md`), same rules (`stats.md`).

## What works

| Works | Needs a server |
| --- | --- |
| Workouts, with rests, supersets, warm-ups and timed sets | Several people, groups, friends, coach |
| Routines, own exercises, the gym and its equipment | The same data on several devices |
| Records, progress, calendar, muscles, held load | Health data, heart rate, recorded cardio sessions |
| Backup to a file, and back | An assistant through MCP, its notes and comments |
| Use with no network | Earlier versions of a routine, import from other apps |

Watch and treadmill come with the Android and iPhone apps, in a later version.

## First start

The first page explains where the data are and has two ways on: **begin**, or **load a backup**. A name is optional.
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

The catalog of exercises is a file of the site (`catalog.json`), the same as the backend's.

## Backup

One JSON file, `lifttracker-<date>.json`:

```json
{
  "schema": "lifttracker.backup/1",
  "created_at": "2026-12-27T10:00:00.000Z",
  "name": "Alex",
  "profile": {},
  "workouts": [], "routines": [], "gyms": [], "exercises": []
}
```

- The lists hold whole documents as in `data-model.md`, own exercises only. The workout in progress and deleted documents are left out.
- **Loading** adds to what is there. Of two copies of the same document the one with the newer `updated_at` stays; a
  document deleted here and present in the file comes back. The profile is taken only on a device that has just
  started.
- A file with another `schema`, or with a document without `id` or `updated_at`, is refused as a whole.
- **On a server** the same button is in the settings of the app: the documents are loaded on the device and then sent
  like any change made there (`PUT`, `api.md`). The profile and `group_ids` of a gym are not taken.
- The app reminds of the backup on the first page when at least 3 workouts have been finished since the last one, the
  first of them more than 7 days ago.

## Versions

| Version | Change |
| --- | --- |
| 0.1 | First version, in the browser |
