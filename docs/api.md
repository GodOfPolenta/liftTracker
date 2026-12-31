# Backend REST API

Version 0.35. Interface between the web app, the Android app, tools and the self-hosted
backend: workouts and sensor recordings (0.1), and since 0.3 the exercise catalog,
gyms, routines, proposals and the sync feed the web app (ADR 0015) works from. The MCP
server is described in `mcp.md`.

Field names, units, enumerations and identifiers follow `data-model.md`.

## Transport and authentication

- JSON over HTTP; the base path is `/api/v1`. Run it behind HTTPS (reverse proxy or
  tunnel) whenever it is reachable from outside the local network.
- Every endpoint under `/api/v1`, except the three marked "no token" in "Access", needs a per-user bearer token:
  `Authorization: Bearer <token>`. A missing or unknown token gets `401`.
- A token sees only its own user's data. Another user's object gets `404`, never
  `403`, so ids of other users cannot be probed.
- Tokens are random, at least 32 bytes, shown once when created and stored only as a
  SHA-256 hash. A device gets one through the first run or a pairing code ("Access" below);
  those of assistants are created in the app, with the admin command line (see
  `backend/README.md`), or by a sign-in (`mcp.md`, "Connecting with a sign-in").
- A token without the right to read health data (`mcp.md`, "Health data") opens only `/mcp`; here it gets `403`.
- A token has a `scope` (`read` or `read_write`) and an `actor` (`user` or `ai`).
  Writing with a `read` token gets `403` `forbidden`. Tokens created before 0.3 are
  `read_write` / `user`.
- An `ai` token cannot change the profile, decide a proposal, or store a routine
  directly unless the user's `ai_can_apply` is on (`403`): an assistant must not be
  able to widen its own rights.
- `GET /healthz` needs no token, for the container health check. It returns
  `{"status": "ok"}` and nothing else.
- The web app's own files (HTML, scripts, styles, icons) under `/` are served without
  a token: they contain no user data. The app keeps its token on the device.

### Limits and headers

Since backend 0.14:

- A request body is at most 10 MB, 20 MB for an import; larger ones get `413`
  `too_large`. Recordings and exercise media have their own limits (below), counted
  while they are written to disk. The sign-in of assistants (`/oauth/`) takes 64 KB.
- Numbers must be finite: `NaN` and `Infinity` get `400` `invalid_document`.
- Answers under `/api` and `/mcp` carry `X-Content-Type-Options: nosniff` and, except
  media, `Cache-Control: no-store`, so training and health data stay out of shared caches.
- What an `ai` token writes through these endpoints is kept in the change log of
  `mcp.md` (`tool` = `rest`) with the previous document. Routines have revisions instead.
- The server notes when a token was last used, to the hour (`lifttracker-admin
  list-tokens`).

Errors are `{"error": "<snake_case_code>", "message": "<text>"}` with a 4xx or 5xx
status.

## Access

First run, devices and people (ADR 0024). A **pairing code** is 8 characters of
`0-9 A-Z` without `I L O U`, written `ABCD-EFGH`. The server accepts lower case, spaces and
dashes, and reads `O` as `0`, `I` and `L` as `1`. It works once, and is stored only as a hash.
A new code for a person cancels the one before it.

| Endpoint | Who | Meaning |
| --- | --- | --- |
| `GET /setup` | no token | `{"needed": bool, "code_required": bool}`. `needed` only while the server has no user |
| `POST /setup` | no token | `{"name", "label", "setup_code"?}` creates the first user, an administrator, and returns `{"token", "user": {"id", "name"}}`. `409` `already_set_up` afterwards, `403` `wrong_setup_code` when `LIFTTRACKER_SETUP_CODE` is set and does not match |
| `POST /pairings/claim` | no token | `{"code", "label"}` returns `{"token", "user"}` as above. `404` `wrong_code` when unknown, used or expired |
| `POST /pairings` | the user | A code for another device of the same user, valid 10 minutes: `{"code", "expires_at"}` |
| `GET /devices` | the user | `{"devices": [{"id", "label", "scope", "actor", "created_at", "last_used_at", "current"}]}` of this user |
| `DELETE /devices/{id}` | the user | Revokes that device's token |
| `POST /assistants` | the user | `{"label", "write"?, "health"?, "coached"?}` returns `{"token"}`, a token with `actor` `ai`, shown this once. It is listed among the devices. `write` and `health` are `true` unless given, `coached` is `false`: whether it may work for the people the user coaches (`mcp.md`, "For a coach") |
| `GET /connections` | the user | `{"url"}`: the address to give to an assistant that signs in, `null` when the server has no public address |
| `GET /connections/requests/{id}` | the user | Who asks to connect: `{"name", "host", "on_this_computer", "says"}`. `name` only for addresses the server knows, `says` is what the assistant calls itself. `404` when it is over |
| `POST /connections/requests/{id}` | the user | `{"allow", "write", "health", "coached"?}` answers it and returns `{"redirect"}`, where the browser goes next |
| `GET /people` | administrator | `{"people": [{"id", "name", "role", "group_ids", "created_at", "devices", "assistant"}]}`. `assistant` is `{"enabled", "used_usd"}`, or `null` on a server without one (`assistant.md`) |
| `PUT /people/{id}/assistant` | administrator | `{"enabled": bool}`: the assistant inside the app for that person. `403 not_available` without a key on the server |
| `POST /people` | administrator | `{"name", "group_id"?}` creates a user, in the first group unless told otherwise, and returns `{"id", "name", "code", "expires_at"}`, a code valid 24 hours. `409` `name_taken` |
| `POST /people/{id}/pairings` | administrator | A new code, valid 24 hours, for someone who has no connected device left |

- The chat with the assistant inside the app (`/assistant`, `/assistant/choices`, `/assistant/messages`, `/assistant/feedback`, `/assistant/gym-changes`) and the feedback on the app (`/feedback`) are described in `assistant.md`, "API".
- "The user" and "administrator" mean a `read_write` token with `actor` `user`: an assistant cannot
  connect devices or add people.
- Names and labels are 1 to 60 characters. Bodies must be `application/json` (`415` otherwise), so a
  page of another site cannot send them.
- After 10 wrong codes in a minute every attempt gets `429` `too_many_attempts` until the minute is over.
- `role` is `admin` or `member`. The first user is the administrator; on a server older than 0.32, the
  user created first. It gives no access to the data of others through the API.

**QR code and link.** `<server address>/#/pair/<code>`, to scan or to send. The page asks before it uses the code. On a phone it also
offers the app, through `lifttracker://pair?server=<server address, percent-encoded>&code=<code>`: the app shows the address, says what
connecting means and uses the code only after a yes. A malformed link is ignored.

**A Garmin watch** gets its token with `POST /garmin/connect`, outside `/api/v1`, from the same kind of code (`garmin.md`, "Connecting"). Its `actor` is `watch`
and it opens only `/garmin/1`. It is listed among the devices.

### Invitations

One link or QR code gives a profile on this server and, if whoever invites chose so, a gym and a group (ADR 0044). The address is
`<server address>/#/join/<secret>`: the page says what comes with it and asks for one yes. The secret has 22 characters of `A-Z a-z 0-9 _ -`. It is after the `#`, so it is
not in the logs, and the page sends it in the body.

| Endpoint | Who | Meaning |
| --- | --- | --- |
| `GET /invitations` | administrator | `{"invitations": [invitation]}`: the open ones, and those over with somebody in `people` |
| `POST /invitations` | administrator | `{"many"?, "gym_id"?, "group_id"?}` creates one and returns it. The gym must be the administrator's own. `many` false: one person, once, 7 days. True: 100 people, 90 days |
| `GET /invitations/{id}` | administrator | One invitation |
| `PATCH /invitations/{id}` | administrator | `{"max_people"?, "days"?}` for one with `many`: 2 to 1000 people, 1 to 365 days from now. The secret stays. `409` `not_changeable` |
| `DELETE /invitations/{id}` | administrator | Closes it, for good. Who came in stays |
| `DELETE /invitations/{id}/people/{user id}` | administrator | Takes away the gym and the group, only if this invitation gave them. The profile stays, and this invitation does not work again for that person |
| `POST /invitations/read` | no token | `{"secret"}` returns `{"from", "many", "gym": name or null, "group": {"name", "coach": bool} or null}`. `from` is the gym when `many`, else the person who invites. Changes nothing |
| `POST /invitations/gym` | no token | `{"secret"}` returns `{"gym": {"name", "notes", "stations", "equipment"}}`, for who takes a copy |
| `POST /invitations/accept` | no token | `{"secret", "name", "key", "group"?, "again"?}` creates the profile and returns `{"code", "expires_at", "user": {"id", "name"}, "iphone_app"}`. The code works as any other (`POST /pairings/claim`), for 24 hours. `group` (false unless given): whether to join it too |
| `POST /me/invitations` | the user | As `read`, for someone with a profile here, with `has_gym` and `has_group` |
| `POST /me/invitations/accept` | the user | `{"secret", "group"?}` adds what is missing. Returns `{"gym_id"}` |

- An invitation is `{"id", "secret", "max_people", "used", "created_at", "expires_at", "open", "gym": {"id", "name"}, "group": {"id", "name"}, "people": [{"id", "name", "arrived_at"}]}`.
- `404` `not_valid`: unknown, expired, closed or used up. `429` `too_many_today`: 100 new people in 24 hours with the same one.
- `key` is made by the page, at least 20 characters, and kept there. The same key gives the same profile with a new code, also after the invitation is over,
  until a device is connected: then `409` `already_in`. With `again` true, which the page sends when it is only opened again, an unknown key is `404` `unknown_key` and makes nobody.
- An invitation gives its gym only while the gym belongs to who made it. When a gym passes to another owner, who had it from an invitation loses it.
- It is no way back: who was taken out of the group does not join again with the same one.
- A new person is in no group unless the invitation gives one. A name already taken gets a number after it.
- `iphone_app` is `LIFTTRACKER_IPHONE_APP`, the page that installs the iPhone app, or null.
- Opened from the phone app of another server, or of none, the page passes `lifttracker://join/<data>`: `z`, then base64url without padding of the raw deflate of
  `[1, secret, server address, gym]`. The app reads it as written by anybody, and offers a copy of the gym.

### Groups

People who share something belong to the same **group** (ADR 0025). A person can be in several groups, or in
none. Being in a group shows nothing of a person by itself: not their data, and not even their name.

| Endpoint | Who | Meaning |
| --- | --- | --- |
| `GET /groups` | administrator | `{"groups": [{"id", "name", "coach_id"}]}`. `name` is empty for the first group until someone names it |
| `POST /groups` | administrator | `{"name"}` creates a group and returns it |
| `PATCH /groups/{id}` | administrator | `{"name"?, "coach_id"?}`: the coach is anyone of the server, `null` for none. Returns the group |
| `DELETE /groups/{id}` | administrator | Only an empty one (`409` `not_empty`) |
| `PUT`, `DELETE /groups/{id}/members/{user id}` | administrator | A person joins or leaves. Who leaves takes along the gyms they had shared with that group; copies stay on the devices that already had them |
| `GET /me/groups` | the user | `{"groups": [{"id", "name", "friends"}], "friends_see": {"heart_rate", "routine_notes", "session_notes"}, "friends": [{"id", "name", "last"}], "coaches": [{"id", "name", "accepted", "accepted_at", "invited"}], "athletes": [{"id", "name", "accepted", "accepted_at", "invited", "last"}], "others": bool}` |
| `PUT /me/groups/{id}` | the user | `{"friends": bool}`: shares as a friend with that group, or stops. Answers like `GET /me/groups` |
| `PUT /me/friends-see` | the user | `{"heart_rate"?, "routine_notes"?, "session_notes"?}`, each true or false: what friends see besides workouts and routines (below). Answers like `GET /me/groups` |
| `PUT /me/coaches/{user id}` | the user | `{"accepted": bool}`: the answer to a coach of theirs, which can be changed at any time. Answers like `GET /me/groups` |
| `DELETE /me/athletes/{user id}` | the coach | Stops coaching someone who had accepted an invitation; `404` for the others. Answers like `GET /me/groups` |
| `POST /me/coach-invitations` | the coach | `{"code", "expires_at"}`: an invitation, for one person and 7 days. With more than 20 open the oldest ends |
| `DELETE /me/coach-invitations/{code}` | the coach | Cancels it |
| `POST /coach-invitations` | the user | `{"code"}`: who invites, `{"coach": {"id", "name"}}`. Changes nothing. Errors: `404` `wrong_code`, `409` `own_invitation`, `429` `too_many_attempts` (ten wrong codes of the same person in a minute) |
| `POST /coach-invitations/accept` | the user | `{"code"}`: accepts, and the code ends. Answers like `GET /me/groups`. Same errors |

There are two levels of sharing, both off until the person turns them on.

- **Friends** see each other: two people who both share as friends with the same group. Who does not share does not
  see the others either, so everyone sees who can look at them.
  Each person chooses, for all their friends, three things more. What is off is taken out by the server from every answer:
  - `heart_rate` (on at first): heart rate of workouts and cardio sessions, with the range that was held.
  - `routine_notes` (on at first): notes of a routine and of its exercises, also in the workouts done with it.
  - `session_notes` (off at first): notes of a workout, of its sets and of a cardio session, `session_notes` of an exercise, and
    `notes` of an exercise that comes from no routine.
- **Coach.** A group has at most one. The coach sees a person of the group who has accepted, and writes their
  routines. The answer holds as long as the two have a group in common with that coach; afterwards the person is
  asked again. `athletes` are the people the user is the coach of.
- **Coach by invitation** (ADR 0038). Anyone with a profile can invite someone, who accepts: the same level, with no group and no administrator. `invited` is true. It holds
  until one of the two ends it. The link is `https://<server>/#/coach/<code>`. To a phone app it goes as `lifttracker://coach/<code>-<server>`, with the
  address of the server in base64url without padding.

`others` says whether anybody else has a profile on this server.

`last` is what the person did last, a finished workout or a cardio session recorded on its own: `{"name", "started_at", "kind",
"sets_per_muscle", "exercise"}`, null when there is nothing or the person has not accepted. `kind` is the machine of a cardio session,
else null. `exercise` (`name`, `name_it`, `source_ref`) is there when the workout had one exercise only, or no known muscles.

### Seeing someone else

A friend or a coach sends their own token and `X-Person: <user id>`. The endpoint then answers as for that person (an empty value is oneself),
whose id and name `GET /me` returns, within these limits; the rest is `403` `forbidden`.

| | Friend | Coach |
| --- | --- | --- |
| Workouts, cardio sessions, statistics | read | read |
| Their heart rate, notes of the routines, notes of the session | what the person chose (above) | read |
| Feedback of a workout (effort, energy, pain) | no | read |
| Routines, folders, own exercises | read | read and write |
| Gyms, exercise catalog and media | read | read |
| Proposals, comments on workouts | no | read and write |
| Profile | only what the pages need to be shown | read |
| Body measurements, health records and summary, resting heart rate, coach notes | no | read |

- Without a consent, or after it ends, every request is `403` `not_shared`.
- What a coach writes has `author` `coach`; what the assistant of a coach writes has `ai` (`mcp.md`, "For a coach").
  The assistant of a friend is refused.
- The administrator has no other way in: they choose the coach of a group, and only the person can accept.

### Copy to another server

A person can have a profile on two servers, for example one at home and one shared with friends. The first can
send copies to the second and show the friends the person has there (ADR 0026). The first one opens every
connection; the second never can, and nothing it holds changes the data of the first. It is off unless the environment variable
`LIFTTRACKER_COPY_URL` of the sending server names the other one, with `https://`. The receiving server needs no
setting and never learns the address of the first one from it.

| Endpoint (the user, never an assistant) | Meaning |
| --- | --- |
| `GET /me/copy` | `{"server": url or null, "connected": null or {"name", "copied_at", "problem"}}`; `name` is the profile over there |
| `PUT /me/copy` | `{"code", "label"}`: uses a pairing code of the other server and starts from the whole history. Errors: `409` `copy_off`, `404` `wrong_code`, `429` `too_many_attempts`, `502` `unreachable` |
| `GET /me/copy/friends` | `{"friends": [{"id", "name", "last"}]}` who shares with that profile over there; empty without a connection. `last` is null while that server is older than 0.64. `502` `unreachable` |
| `DELETE /me/copy` | Stops and forgets the key. What was copied stays over there |

- Within about a minute of a change the server sends, with the ordinary `PUT` of each document: finished workouts
  as a friend sees them (no `feedback`) and without sensor recordings, cardio sessions, routines, folders, the
  person's own exercises (without their clips) and gyms. Never the profile, measurements, health records or notes.
- A deletion is sent as an empty deleted document.
- A gym arrives without `shared` and `others_can_edit`: with whom it is shared, and who changes it, is decided over there.
- A document the other server refuses is skipped. So a copy changed over there stays as it is until the original
  changes again.
- `problem`: `unreachable` (tried again every minute), `disconnected` (the key was revoked there) or
  `sends_copies`; the last two wait for a new code.
- The `id` of a friend over there is `away:` and a UUID. Sent as `X-Person` by a device of the user it works as in
  "Seeing someone else", always at the friend level: the request is passed on, if it is one a friend may make, and
  the answer comes back as JSON whatever it is. `403` `not_shared` when the copies are off, `502` `unreachable` when
  the other server is silent. Clips of their own exercises are not passed on.
- Whoever is administrator on both servers also gets the feedback on the app of the other one (`assistant.md`): the home server reads
  `GET /feedback` there and passes on `PUT /feedback/{id}`, the only other thing it writes there.
- Every copy carries `X-Copy: 1`. A profile that sends copies itself refuses them with `409` `sends_copies`, so two
  servers cannot copy to each other for ever.

### Leaving

Everyone can take their data away and leave. The same tokens as above: never an assistant.

| Endpoint | Who | Meaning |
| --- | --- | --- |
| `GET /me/export` | the user | `application/zip` with everything the server holds of this user |
| `DELETE /me` | the user | `{"name"}` deletes this user and all their data |
| `DELETE /people/{id}` | administrator | `{"name"}` does the same for another person |

The ZIP file holds:

- `data.json` (`schema` `lifttracker.export/1`): `user`, `devices`, `coaching`, `copies`, `workouts`, `documents` (by kind: `routine`, `gym`,
  `exercise`, `measurement`, `profile`, `cardio`, `coach_note`, …), `routine_revisions`, `proposals`, `changes`,
  `health_records` and the list of `recordings`, written as the rest of this API writes them, deleted ones included.
  No token and no hash. A gym shared by someone else is not in it;
- `sets.csv`: one row per completed set, to open in a spreadsheet;
- `recordings/` and `media/`: the sensor recordings and the clips the user added.

Deleting:

- There is no way back, so `name` must be the exact name of the person (`400` `wrong_name`).
- It removes the user, tokens, codes, documents, health records and files at once, and rewrites the database
  file so that nothing deleted stays in it. Backups and snapshots of the server are not touched: they go when the administrator deletes them.
- A gym the person had **shared** stays for the others and passes to one of them.
- The people they coached have no coach any more.
- The administrator cannot be deleted (`409` `administrator`): to end a server, delete its data folder.
- Other devices of the person get `401` and keep their local copy until they are disconnected.

## Workouts

### `PUT /api/v1/workouts/{workout_id}`

Creates or replaces a workout with its exercises and sets (idempotent: the app may
send the same workout again after any change). When it is finished and its routine was made
for one workout (`once`, `data-model.md`), the server deletes that routine. The body is a **workout document**:

```json
{
  "schema": "lifttracker.workout/1",
  "id": "0192f3a4-…",
  "name": "Workout 2026-12-01",
  "started_at": "2026-12-01T18:02:11Z",
  "ended_at": "2026-12-01T19:10:40Z",
  "time_zone": "Europe/Rome",
  "notes": null,
  "source": "app",
  "app_version": "0.0.1",
  "exercises": [
    {
      "id": "0192f3a4-…",
      "position": 1,
      "exercise": {"id": "0192f3a4-…", "name": "Bench press", "source": "custom", "source_ref": null},
      "notes": null,
      "sets": [
        {
          "id": "0192f3a4-…",
          "position": 1,
          "set_type": "normal",
          "load_kg": 60.0,
          "load_mode": "total",
          "reps": 8,
          "reps_left": null,
          "reps_right": null,
          "rpe": null,
          "completed": true,
          "started_at": "2026-12-01T18:05:02Z",
          "ended_at": "2026-12-01T18:05:31Z",
          "origin": "manual",
          "sensor_config": "wrist"
        }
      ]
    }
  ],
  "recordings": [
    {"id": "0192f3a4-…", "sha256": "…", "started_at": "…", "ended_at": "…"}
  ],
  "updated_at": "2026-12-01T19:10:41Z"
}
```

- Set fields not listed above (`duration_s`, `duration_left_s`, `duration_right_s`, `distance_m`, `rir`, `notes`,
  `planned`, `rest_planned_s`) may be present with the meaning in `data-model.md`.
- The exercise is embedded by value (id, name, source, catalog reference), so the
  server does not need the app's catalog. An optional `name_it` carries the Italian
  name when the writer knows it; `name` is the English (or only) name.
- A workout exercise may carry `superset_group` (integer): exercises with the same value
  were performed as a superset.
- An optional `feedback` says how it went (`data-model.md`, "workout").
- `recordings` lists the sensor recordings taken during the workout; their files are
  uploaded separately. A workout without sensors has an empty list.
- Answers `200` with `{"id": …, "updated_at": …}`. If the stored copy has a later
  `updated_at`, the server keeps it and answers `409` with the stored `updated_at`.
- The app writes the same document when the user exports a workout to a file
  (`<workout_id>.lt-workout.json`).

### `GET /api/v1/workouts?since=<instant>&limit=<n>`

Lists the user's workouts, newest first: `{"workouts": [{"id", "name", "started_at",
"ended_at", "updated_at", "exercise_count", "set_count", "recording_count"}]}`.
`since` filters on `updated_at`; `limit` defaults to 50 (maximum 500).

### `GET /api/v1/workouts/{workout_id}`

Returns the stored workout document.

### Downloading history into the app

The app can pull the user's workouts from the server into a local profile (for example
after a one-off import, `data-model.md`): it lists `GET /api/v1/workouts?limit=500`,
fetches each workout it does not have yet and stores it under the profile the user
picks, creating any exercise it does not know from the embedded reference (same id).
Workouts already present locally are left untouched. A downloaded workout keeps its
`source`; the app does not upload it again unless the user edits it.

## Recordings

### `PUT /api/v1/recordings/{recording_id}`

Uploads a sensor recording (`.lt-rec.zip`, `recording-format.md`) as the raw request
body, `Content-Type: application/zip`, with headers:

- `X-Sha256`: hex SHA-256 of the body; the server rejects a mismatch with `400`.
- `X-Workout-Id` (optional): the workout the recording belongs to.

Idempotent: the same id with the same hash answers `200` without storing it again; the
same id with a different hash answers `409`. Maximum size 200 MB.

### `GET /api/v1/recordings?workout_id=<id>`

Lists recordings: `{"recordings": [{"id", "workout_id", "sha256", "size_bytes",
"uploaded_at"}]}`.

### `GET /api/v1/recordings/{recording_id}`

Downloads the recording file.

## Sync

Every endpoint below that stores a document follows the same rules as workouts:
`PUT` is idempotent, the document carries `id` (same as the path) and `updated_at`,
and a stored copy with a later `updated_at` answers `409` `stale_document` with the
stored `updated_at`. A document with `deleted_at` set is a delete; it stays readable
so other devices learn about it.

### `GET /api/v1/changes?since=<seq>&limit=<n>`

The feed a device pulls to catch up: `{"changes": [{"seq", "kind", "id", "updated_at",
"deleted"}], "next": <seq>, "more": <bool>}`, oldest first, for everything the user can
see. `kind` is `workout`, `routine`, `folder`, `exercise`, `gym`, `proposal`, `profile`,
`measurement`, `cardio`, `coach_note` or `coach_comment`. `since` defaults to 0; `limit` defaults to 500 (maximum 1000). The
device fetches each changed document from its own endpoint and stores `next` as its
cursor. A device that only writes may ignore the feed.

## Profile

`GET /api/v1/me` returns `{"id", "name", "role", "token": {"scope", "actor"}, "profile":
{…}, "animation_styles": ["drawn"]}` (the last one lists the styles of exercise animation
this server ships, see "Exercise media"); `PUT /api/v1/me/profile` stores the profile document (fields of `user` in
`data-model.md` except `id`, plus `updated_at`).

Without a server the web app answers some of these requests itself: `local-mode.md`.

## Exercise catalog

### `GET /api/v1/exercises`

`{"catalog_version": "…", "exercises": [ … ]}`: every built-in exercise plus the
user's custom ones, with the fields of `exercise` in `data-model.md`. Supports
`If-None-Match` with the `ETag` it returns, so a device downloads the catalog once.
The built-in catalog ships inside the backend image (public-domain data only).

### `PUT /api/v1/exercises/{exercise_id}`

Creates or replaces a **custom** exercise. A built-in id answers `403`.

### Exercise media

`GET /api/v1/media/{media_ref}` returns the image or clip an exercise's `media_ref`
names, from the instance's media folder (`<data>/media/`), or `404`. The backend ships
no media and does not care where the files come from: a media set is a folder of
files plus an optional `media.json` mapping exercise ids to file names, installed on
the user's own instance (golden rule 2). A user can also upload their own clip for one
exercise with `PUT /api/v1/exercises/{exercise_id}/media` (raw body, image or video,
at most 50 MB); it is private to that user and wins over the installed set.

When neither exists, an exercise id falls back to the **shipped animations**: the
project's own drawings. The image holds only their index and the list of files, `manifest.json`
(`{"source": "<address>", "files": {"<path>": "<sha256>"}}`): at every start the server downloads the missing and
changed ones from the project's public repository into `/data/animations` and deletes those no longer listed
(ADR 0039). Until one has arrived, that exercise has no animation. A folder without `manifest.json` in
`LIFTTRACKER_ANIMATIONS_DIR` (default `/app/animations`) is used as it is, with nothing downloaded. It holds `<animation>-front.webp`, `<animation>-back.webp` and
an `index.json` of `{"<animation>": {"main": "front" | "back", "free_exercise_db": [...],
"exercise_ids": [...], "names": [...]}}`. A catalog exercise is matched by its
`source_ref` in `free_exercise_db`, by the name of the entry when that is its `source_ref` (the exercises of our own), or by its id in `exercise_ids` (either list may be
missing), a custom one by its name in lower case, taken from the user's workouts when the
exercise itself is not stored (imported history). The answer carries `X-Media-View` (the side sent) and `X-Media-Views` (the
sides that exist); `?view=front|back` asks for one side, otherwise `main` is sent.
A second style lives in the subfolder `3d/` with the same file names and the same index:
`?style=drawn|3d` asks for one (default `drawn`), `X-Media-Style` says which was sent. An
exercise that lacks the style asked for is sent in the one it has.
The subfolder `3d-woman/` holds the `3d` style with the female figure, same names and same sides:
`?model=man|woman` asks for a figure; without it the profile decides (`figure_model`, else `sex`).
`X-Media-Model` says which was sent: an exercise without the woman is sent with the man, and the
drawn style has only the man.
Some exercises exist twice, on the equipment of a gym at home and on the machine of a commercial
gym (a walk on the treadmill is uphill at home, flat in the gym): the entry of the second has `"gear": "gym"` in the index. `?gear=home|gym` asks for one;
without it the profile's `animation_gears` for that exercise decides, then its `animation_gear`. An exercise that exists once is sent whatever
is asked, unless its entry says `"gear": "home"`: a built-in exercise is then not sent to who asks for the machine.
Without the folder the fallback is simply absent.

## Gyms

`GET /api/v1/gyms` lists the gyms the user owns plus the shared ones;
`GET` / `PUT /api/v1/gyms/{gym_id}` reads or stores a gym document:

```json
{
  "id": "…", "name": "Home", "shared": true, "notes": null,
  "stations": [{"id": "…", "name": "Rack", "notes": null}],
  "equipment": [
    {"id": "…", "kind": "barbell", "name": "Olympic bar", "quantity": 1, "station_id": "…",
     "attributes": {"bar_kg": 20}},
    {"id": "…", "kind": "plate", "name": "20 kg", "quantity": 4, "station_id": null,
     "attributes": {"mass_kg": 20}}
  ],
  "updated_at": "…"
}
```

Only the owner changes a gym, says who it is shared with and deletes it. With `others_can_edit` (false unless the owner
says so) the people it is shared with can change what is in it too. Any other `PUT` of someone else's gym is `403`
`forbidden`: who wants to change it stores a copy with an `id` of its own, and usually makes it their `default_gym_id`.
A gym can also reach a person by an invitation, without a group ("Invitations"): they use it as it is and never change it, whatever `others_can_edit` says.
A gym already shared before backend 0.50 has `others_can_edit` true, as it was until then.
A default gym that is no longer shared counts as none.

**A copy with a code.** For who is not in a group of the owner: a code gives what is in the gym at that moment, never
access to the gym, to who owns it or to anything else of theirs.

| Endpoint | Who | Meaning |
| --- | --- | --- |
| `POST /gyms/{id}/code` | the owner | `{"code", "expires_at"}`, valid 24 hours for anyone of this server, in the place of any other code of that gym |
| `DELETE /gyms/{id}/code` | the owner | Ends the code |
| `POST /gyms/{id}/owner-code` | the owner | The same, but the code passes the gym itself, once |
| `POST /gym-codes` | the user | `{"code"}` returns `{"gym": {"name", "notes", "stations", "equipment"}, "owner": bool}`. The app stores the gym as a new one, or with `owner` asks whether to become its owner. `404` `wrong_code`; `429` as for the other codes ("Access") |
| `POST /gym-codes/owner` | the new owner | `{"code"}` of an `owner-code`: the gym becomes theirs, with the same `id`, and stays shared with those of its groups they are in. Returns `{"id"}`. `409` `not_shared` when none of those groups has both people in it, `409` `already_owner` |

Assistants cannot use these. The QR code is `<server address>/#/gym/<code>`; the page shows the gym before it takes the copy.

A `PUT` without `shared` leaves it as it is. `group_ids` says with which groups of the owner it is shared. Only the owner sends and receives it. When it is
missing, a gym already shared stays as it is, and one shared for the first time goes to all the groups of the owner.
`GET /api/v1/gyms/{gym_id}/loads?kind=barbell|dumbbell&equipment_id=<id>` returns the
achievable loads computed from the inventory (`{"loads_kg": [...], "load_mode": …}`),
the same computation the MCP validation uses.

## Routines

`GET /api/v1/routines` lists routine documents (without revisions);
`GET` / `PUT /api/v1/routines/{routine_id}` reads or stores one:

```json
{
  "id": "…", "name": "Upper A", "folder_id": null, "position": 1,
  "content": { "notes": "", "exercises": [ … ] },
  "comment": "why it changed, optional",
  "updated_at": "…", "deleted_at": null
}
```

`content` is the routine content of `data-model.md`. When a `PUT` changes `content`,
the server appends a revision (author from the token's `actor`) and returns
`{"id", "updated_at", "revision": <number>}`.
`GET /api/v1/routines/{routine_id}/revisions` lists `{"number", "author", "comment",
"created_at"}`; `…/revisions/{number}` returns that revision's content. Folders are
`GET /api/v1/folders` and `PUT /api/v1/folders/{folder_id}` (`{"id", "name",
"position", "updated_at", "deleted_at"}`).

### Routines sent to a friend

`shared-routine.md` has the rules. All for the user's own token, never an assistant's, and never with `X-Person`.

| Endpoint | Meaning |
| --- | --- |
| `POST /friends/{id}/routines` | `{"name", "content", "exercises"?, "message"?, "gym"?}` to someone of `friends` in `GET /me/groups`, or to an `away:` friend of the other server. `exercises` are those of the sender in the routine; `gym` is `{"name", "loads"}`, `loads` a list of achievable loads for each exercise by position. Returns `{"id"}`. Errors: `400` `invalid_document` (over 128 KB, 60 exercises, 120 characters of name or 500 of message), `403` `not_shared`, `409` `too_many`, `502` `unreachable` |
| `GET /me/received` | `{"routines": [{"id", "from": {"id", "name"}, "sent_at", "routine"}]}`, newest first; `routine` as it was sent |
| `GET /me/copy/received` | The same, of the other server, ids with `away:`; empty without a connection. `502` `unreachable` |
| `DELETE /me/received/{id}` | The person has answered, whatever the answer: it stops waiting. Works with an `away:` id |

## Proposals

Routine changes written by an assistant through MCP (`mcp.md`) wait here unless the
user's `ai_can_apply` is on.

- `GET /api/v1/proposals?status=pending` lists them: `{"id", "routine_id",
  "base_revision", "name", "content", "rationale", "validation", "status", "author",
  "created_at", "decided_at", "send_to"}`. `send_to` is null, or for a routine to send to a friend
  `{"id", "name", "message", "gym_id"}`; a coach does not get these (`404`).
- `POST /api/v1/proposals/{proposal_id}/decision` with `{"decision": "approve" |
  "reject"}`. Approving stores the content as the routine's next revision (creating the
  routine if it is new) and answers with the routine `id` and `revision`. A proposal
  that is not `pending` answers `409`. A new proposal for a routine turns the pending
  ones for the same routine into `superseded`. With `send_to` the app first sends the routine, then approves: nothing is stored among the routines.

## Coach notes and comments

What the assistant remembers about the person and what it said about a workout
(`data-model.md`, "Coaching"). The assistant writes them through MCP; these endpoints
are for the person, so writing needs a read-write token of the user (`403` for an
assistant's).

- `GET /api/v1/coach/notes`: `{"notes": [...]}`, by category and then newest first.
- `PUT /api/v1/coach/notes/{note_id}` stores one: `{"id", "category", "basis", "title",
  "body", "updated_at", "deleted_at"}`. The server fills `updated_by` and `created_at`.
- `GET /api/v1/coach/comments?target_id=<workout id>`: `{"comments": [...]}`, newest
  first; without `target_id`, all of them.
- `PUT /api/v1/coach/comments/{comment_id}` stores one: `{"id", "target_type",
  "target_id", "body", "updated_at", "deleted_at"}`. The author of an existing comment
  does not change.

`400 invalid_document` when a category, a length or the target is wrong.

## Import

### `POST /api/v1/import/workouts-csv?time_zone=<IANA name>&dry_run=<bool>`

One-off import of a workout history exported by another tracking app
(`data-model.md`, "Import from another app"). The body is the CSV file itself (UTF-8,
at most 20 MB), one row per set, with at least the columns `title`, `start_time`,
`exercise_title` and `set_index`. Also read when present: `end_time`, `description`,
`superset_id`, `exercise_notes`, `set_type` (`normal`, `warmup`, `dropset`,
`failure`), `weight_kg` or `weight_lbs`, `reps`, `distance_km` or `distance_miles`,
`duration_seconds`, `rpe`. Dates are local times (`29 Nov 2026, 18:30` or ISO 8601)
read in `time_zone` (default `UTC`).

Needs a read-write token of the user (not of an assistant). With `dry_run=true`
nothing is stored. The answer is the report:

```json
{
  "dry_run": false,
  "workouts": 40, "new": 38, "already_present": 2, "sets": 900,
  "first_started_at": "2026-03-02T18:00:00+01:00",
  "last_started_at": "2026-06-30T07:30:00+02:00",
  "skipped_rows": 0,
  "exercises": [
    {"title": "…", "sets": 12, "exercise_id": "…", "name": "…", "matched": false}
  ]
}
```

- A workout whose start (to the minute) the user already has is left alone and counted
  in `already_present`, so sending the same file twice, or a file that overlaps an
  earlier import, adds nothing.
- `matched` says whether the title was found in the catalog (a hand-made alias list,
  then the exact name, then the same words in any order). Unmatched titles become
  custom exercises of the user, named as in the file.
- Rows without a readable start time or exercise title are counted in `skipped_rows`.
- Errors: `400 unsupported_file`, `400 invalid_time_zone`, `403 forbidden`,
  `413 too_large`.

## Statistics

Read-only aggregates computed by the backend with the rules of `stats.md`.

- `GET /api/v1/stats/workouts/{workout_id}`: `{"workout_id", "name", "started_at",
  "duration_s", "paused_s", "exercises", "sets", "reps", "volume_kg", "cardio": {"only", "duration_s",
  "distance_m"} | null, "records": [...],
  "first_time": [<exercise names>], "timing": {...} | null, "previous_same_routine":
  {<the same summary fields>} | null}`. A record is `{"exercise_id", "exercise",
  "kind", "value", "previous", "workout_id", "at"}` plus `reps` or `load_kg` where it
  applies. `timing` is `{"sets_timed", "before_first_set_s", "rest_total_s",
  "rest_median_s", "rest_over_planned_s", "changeover_total_s", "changeover_median_s",
  "after_last_set_s", "longest": [...], "per_exercise": [{"exercise", "sets", "rest_s",
  "changeover_s", "over_planned_s"}], "sets": [{"exercise", "set", "ended_at",
  "since_previous_s", "kind", "planned_rest_s", "set_duration_s"}]}`.
- `GET /api/v1/stats/exercises/{exercise_id}`: `{"exercise_id", "sessions":
  [{"workout_id", "started_at", "sets", "reps", "max_load_kg", "e1rm_kg",
  "volume_kg", "duration_s", "distance_m"}], "records": {"max_load", "e1rm", "set_volume", "session_volume",
  "reps_at_load": {"<load_kg>": {...}}}, "record_history": [...]}`, sessions oldest
  first.
- `GET /api/v1/stats/periods?group=day|week|month&time_zone=<IANA name>`: `{"group",
  "periods": [{"start", "workouts", "duration_s", "sets", "reps", "volume_kg",
  "sets_per_muscle": {"<muscle>": <sets>}, "cardio_sessions", "cardio_duration_s",
  "cardio_distance_m"}]}`, oldest first; all but the last three are weights only. `time_zone` is used only
  for workouts that carry none.
- `GET /api/v1/stats/progress?weeks=12&time_zone=<IANA name>`: `{"today", "consistency":
  {"first_day", "recent": {"training_days", "workouts", "cardio_sessions", "duration_s", "volume_kg",
  "records"}, "previous": {<the same>} | null, "streak_weeks", "longest_streak_weeks",
  "streak_min_days"}, "strength": {"weeks", "break_days" | null, "change_percent", "exercises": [{"exercise_id",
  "exercise", "measure": "e1rm" | "max_load" | "reps", "before": {"value", "load_kg", "reps"}, "now":
  {<the same>}, "change_percent" | null}], "muscles": {"<muscle>": <change in percent>}, "trend": [{"date",
  "change_percent"}]}}`. `weeks` (0 to 260) says how long ago to compare the strength with, 0 the
  start of each exercise. `strength.change_percent` is `null` when nothing can be compared.
- `GET /api/v1/stats/workouts/{workout_id}` also carries `heart`: `{"source": "watch" |
  "health", "coverage": 0.97 | null, "enough", "avg_bpm", "max_bpm", "min_bpm", "recovery_bpm", "sets": [{"exercise", "set",
  "warmup", "ended_at", "peak_bpm", "low_bpm", "recovery_bpm"}], "per_exercise":
  [{"exercise", "sets", "avg_bpm", "peak_bpm", "recovery_bpm"}], "series": {"t_s", "bpm"}}`
  or `null`; `series.t_s` counts from the start of the workout.
- `GET /api/v1/stats/heart`: `{"workouts": [{"workout_id", "name", "started_at", "avg_bpm",
  "max_bpm", "recovery_bpm"}], "cardio": [{"session_id", "kind", "workout_id", "name", "started_at", "duration_s",
  "distance_m", "avg_bpm", "max_bpm", "after_weights"}], "cardio_fitness": {"resting_bpm", "compared", "needed", "change_bpm" | null, "changed" | null,
  "groups": [{"activity": "walk" | "run" | "bike" | "elliptical" | "rower" | "climber", "after_weights", "speed_mps", "incline_percent", "power_w",
  "cadence_per_min", "resistance", "sessions": [{"session_id", "started_at", "avg_bpm", "same_effort_bpm"}], "compared", "change_bpm" | null}],
  "left_out": [{"session_id" | null, "name", "started_at", "reason"}]}, "resting": [{"date", "bpm"}], "vo2_max":
  [{"date", "ml_per_kg_min"}]}`, oldest first; only what has a heart rate.

- `GET /api/v1/stats/lifts?time_zone=<IANA name>` ("Held load"): `{"today", "sets": 3, "exercises": [{"exercise_id",
  "exercise", "load_mode", "last_date", "lines": [{"reps_from": 3 | 5 | 8 | 12, "best", "before", "latest", "sessions",
  "sessions_since_best", "days_since_best", "unchanged", "history": [...]}], "bodyweight": {<the same without
  reps_from>} | null}]}`. `best`, `before`, `latest` and the points of `history` are `{"date", "load_kg", "reps"}`; the date of `before`
  is the day 12 weeks ago. `load_kg` is `null` without a load.
- `GET /api/v1/stats/activity?time_zone=<IANA name>` ("Activity"): `{"goal_min", "weeks": [{"start", "minutes",
  "recorded_min", "phone_min", "partial"}], "days": [{"date", "type", "duration_min", "distance_m"}]}`, oldest first.

## Cardio sessions

A session on a cardio machine recorded by the Android app (`data-model.md`, "Cardio
session"): treadmill, bike, elliptical, rower or climber (`cardio-machines.md`).

- `PUT /api/v1/cardio/{session_id}` stores the document; the newest `updated_at`
  wins (`409 stale_document` otherwise) and a `deleted_at` removes it, as for the other
  documents. Answers `{"id", "updated_at"}`. `400 invalid_document` when `kind`,
  `started_at` or the sample columns are wrong.
- `GET /api/v1/cardio?from=<instant>&to=<instant>` lists the sessions newest first,
  without `samples`.
- `GET /api/v1/cardio/{session_id}` returns the whole document.

Changes appear in the sync feed with kind `cardio`.

## Health data

Measurements that other apps and devices keep on the phone (body composition, heart
rate, sleep, activities). The Android app reads them from the phone's health store and
uploads them; the backend only stores and serves them. Field meanings are in
`data-model.md` ("Health records").

### `POST /api/v1/health/records`

Body `{"records": [...], "deleted_ids": ["<id>", ...]}`, at most 1000 records and
2 MB per request. Needs a read-write token of the user (not of an assistant). A record:

```json
{
  "id": "5f0c…",
  "type": "heart_rate",
  "start_at": "2026-12-20T18:02:00+01:00",
  "end_at": "2026-12-20T19:05:00+01:00",
  "source": "com.example.watch",
  "data": {"samples": [{"at": "2026-12-20T18:02:05+01:00", "bpm": 92}]}
}
```

`id` is the record's id in the health store (1 to 128 characters of `A-Z a-z 0-9 . _ : -`),
so sending a record again replaces it. `deleted_ids` removes records the store no
longer has. Answers `{"stored": <n>, "deleted": <n>}`; one invalid record rejects the
whole request with `400 invalid_document` and its index.

### `GET /api/v1/health/records?type=<type>&from=<instant>&to=<instant>&limit=<n>&samples=<bool>`

Records whose `start_at` is in `[from, to)`, newest first, `limit` up to 1000 (default
200), with `next_before` (the `start_at` to pass as `to` for the next page) when there
are more. `type` may be repeated. Without `samples=true` a `heart_rate` record carries
`{"count", "min_bpm", "avg_bpm", "max_bpm"}` in place of its samples.

### `GET /api/v1/health/status`

`{"types": {"<type>": {"count": <n>, "first_at": "…", "last_at": "…", "sources":
["…"]}}}`: what the backend holds, for the app's sync screen and for the assistant.

### `GET /api/v1/health/summary?days=<n>`

The last `n` days (1 to 90, default 14), today included, as specified in
`health-summary.md`:

```json
{
  "from": "2026-03-01", "to": "2026-03-14",
  "days": [{"date": "2026-03-14", "partial": true, "steps": 4100,
            "sleep": {"asleep_min": 431, "started_at": "…", "ended_at": "…", "deep_min": 62,
                      "rem_min": 95, "light_min": 274, "awake_min": 21},
            "resting_hr_bpm": 58, "hrv_ms": 41.5, "body_mass_kg": 80.1,
            "body_fat_percent": null, "workouts": 1, "workout_min": 74}],
  "trends": {"steps": {"last_7": 8200, "last_7_days": 7, "baseline": 7900,
                       "baseline_days": 28, "state": "usual"},
             "asleep_min": {}, "resting_hr_bpm": {}, "hrv_ms": {}},
  "body_mass": {"latest_kg": 80.1, "latest_date": "2026-03-14", "average_7d_kg": 80.3,
                "change_kg_per_week": -0.21, "days_with_reading": 9},
  "workouts": [{"id": "…", "kind": "workout", "name": "…", "started_at": "…",
                "duration_min": 74, "distance_m": null,
                "heart_rate": {"coverage": 0.97, "avg_bpm": 118, "max_bpm": 151, "source": "…"}}],
  "activities": [{"type": "walking", "title": null, "started_at": "…", "ended_at": "…", "duration_min": 31,
                  "distance_m": 2400, "elevation_gain_m": null, "max_speed_mps": 1.9,
                  "loads_legs": false, "source": "…",
                  "heart_rate": {"coverage": 0.9, "avg_bpm": 104, "max_bpm": 122, "source": "…"}}],
  "missing": ["steps"], "stale": [{"type": "body_mass", "last_at": "…"}]
}
```

`days` is newest first. `body_mass` and the `heart_rate` of a workout or activity are `null` without data;
`trends` entries all have the shape of `steps`.

## Events for home automations

`POST /api/v1/events` with `{"event": "<name>"}` passes an event of `automations.md` to the
webhook of this server. Answers `202` with `{"forwarding": <bool>}`, `false` when no webhook is
configured; the answer does not wait for the webhook, whose failures are only logged. Needs a
read-write token of the user (`403` for an assistant's). `400 invalid_document` for an unknown
name. Clients send once and ignore any failure.

## Workout in progress

The workout in progress is on the device that logs it (`data-model.md`). While the person has an assistant of their own connected
(`mcp.md`), the app keeps a copy of it on the server, so that the assistant can read it and propose a change for today. Without such an
assistant nothing is kept. Only a device of the person, with a read-write token: `403` for an assistant, a coach or a friend.

- `GET /api/v1/workout-in-progress/{workout_id}` answers `{"wanted": <bool>, "change": <change or null>}`. `wanted` says
  whether an assistant is connected; when it is not, the copy is deleted.
- `PUT` of the same path, with the workout document, stores the copy and answers in the same way. The app leaves out heart rate, bar speed, recordings and the
  answers on how the person feels, and the server drops them too. `400 invalid_document` for what is not a workout or is over 200 kB.
- `DELETE` of the same path ends it: at the end of the workout or when it is discarded. The copy goes away with what was proposed for it. One
  that nobody refreshed for 12 hours, or of a workout already saved, is no longer shown.
- `change` is the one waiting: `{"id", "at", "workout_id", "change"}`. `change` inside it has `sets` (values by id of the set), `remove_sets`, `add_sets`,
  `add_exercises`, `remove`, `done` (the sets done when it was written) and `note`.
- `PUT /api/v1/workout-changes/{change_id}` with `{"approve": <bool>}`, after the app has applied it or the person has refused it. `404` when another took its place,
  `409 already_decided` when it was decided differently.

This is all in the web app, which the Android and iPhone apps show, so they need no change of their own. It asks when the workout begins, when its page is in sight again and every 15 seconds, and sends the copy two seconds after a change.

**Sets done in the meantime are safe.** A set completed when the change is applied and not in `done` stays exactly as it was logged, whatever the change says,
and so does its exercise. The app applies a change only after the person has seen what it does to the workout of that moment.

## Workout on a Garmin watch

`GET` and `PUT /watch-workout/{workout_id}`: the page leaves the workout in progress for a Garmin watch connected to the server, and takes what the watch
sent. `PUT /watch-routines`: the routines the watch can start. The user's own devices only. Form and rules: `garmin.md`, "Through the server".

## Change log

- 0.1 (2026-12-01): workout and recording upload/download, per-user tokens.
- 0.2 (2026-12-01): optional `name_it` on the embedded exercise, optional `superset_group` on a workout exercise; app download of history.
- 0.3 (2026-12-22): token `scope` and `actor`; sync feed; profile, exercise catalog and media, gyms with achievable loads, routines with revisions, folders, proposals.
- 0.4 (2026-12-22): one-off history import from a CSV export.
- 0.5 (2026-12-22): statistics (workout summary with records and timing, exercise trend, periods).
- 0.6 (2026-12-22): health records uploaded from the phone's health store.
- 0.7 (2026-12-22): cardio sessions (treadmill).
- 0.8 (2026-12-23): request size limits, private answers, assistant writes in the change log.
- 0.9 (2026-12-23): health summary per day, with trends and heart rate per workout.
- 0.10 (2026-12-23): heart rate in the workout document (kept when a `PUT` leaves it out); `heart` in the workout statistics; `stats/heart`.
- 0.11 (2026-12-23): coach notes and comments; a new proposal supersedes the pending ones of the same routine.
- 0.12 (2026-12-23): `max_speed_mps` of an activity; health summary: activities with heart rate and `loads_legs`, sleep, resting heart rate and HRV no longer listed as missing.
- 0.13 (2026-12-23): statistics count cardio apart from weights (`cardio` of a workout, `cardio_*` of a period, cardio-only workouts under `cardio` in `stats/heart`).
- 0.14 (2026-12-24): `stats/periods` per day; `stats/progress` (consistency, strength compared).
- 0.15 (2026-12-24): `stats/lifts`, `stats/activity`; in `stats/heart` `steady`, `after_weights` and `same_walks` take the place of `efficiency`.
- 0.16 (2026-12-26): `events` for home automations.
- 0.17 (2026-12-26): "Access": first run, pairing codes, devices and people; `role` in `/me`.
- 0.18 (2026-12-26): "Leaving": export and deletion of a person.
- 0.19 (2026-12-26): groups, friends and coaches, `X-Person`; tokens for assistants from the app.
- 0.20 (2026-12-26): "Copy to another server"; a gym stored without `shared` keeps it.
- 0.21 (2026-12-27): cardio sessions of other machines; `kind` in `cardio` of `stats/heart`.
- 0.22 (2026-12-28): `connections`; `write` and `health` in `POST /assistants`; a key without health data opens only `/mcp`.
- 0.23 (2026-12-28): the assistant inside the app (`assistant.md`); `assistant` in `/people` and in the export.
- 0.24 (2026-12-28): pictures in the chat and feedback on the app (`assistant.md`). Over the connection of "Copy to another server" the home server also reads that feedback and marks it as done.
- 0.25 (2026-12-28): `others_can_edit` of a gym; without it only the owner changes a shared gym.
- 0.26 (2026-12-28): a finished workout ends the routine made only for it.
- 0.27 (2026-12-28): a copy of a gym with a code.
- 0.28 (2026-12-29): a gym passes to another owner with a code.
- 0.29 (2026-12-29): the workout in progress for a connected assistant, and the changes it proposes.
- 0.30 (2026-12-29): `paused_s` of a workout; `pauses` is checked when a workout is stored.
- 0.31 (2026-12-29): `watch-workout` and the token of a Garmin watch.
- 0.32 (2026-12-30): `cardio_fitness` in `stats/heart` takes the place of `steady` and `same_walks`.
- 0.33 (2026-12-30): routines sent to a friend; `send_to` of a proposal.
- 0.34 (2026-12-30): `coached` for assistants and connections.
- 0.35 (2026-12-30): `watch-routines`; `begun`, `routines` and `prepared` of `watch-workout`.
- 0.36 (2026-12-31): the link to connect opens the iPhone app too.
- 0.37 (2026-12-31): invitations.
