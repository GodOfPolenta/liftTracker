# MCP server

Contract version: **0.39** (draft) · Status: under review · Implementation: the
"Implemented in backend …" sections; the rest later

The backend exposes a [Model Context Protocol](https://modelcontextprotocol.io) server
so an AI assistant can act as a personal trainer: read the athlete's full context and
history, and propose programs and routines. It is designed now because it shapes the
data model (`data-model.md`); it is implemented with the backend.

## Goals

- Give the AI **all the context** a human coach would have: profile, goals,
  limitations, equipment, coach memory, full history with sensor metrics.
- Let the AI **write safely**: changes to routines and programs are proposals that the
  user approves in the app, validated against the real equipment before saving.
- Be **reliable for agents**: partial updates, idempotent creates, paginated reads,
  precise errors.

## Transport and authentication

- Streamable HTTP transport at `/mcp` on the backend (stdio is not offered: the server
  needs the database).
- Every request needs a bearer token (`Authorization: Bearer <token>`). Tokens are per
  user, created in the app or the web dashboard, with scope `read` or `read_write`. An assistant
  can also get one by itself, when the person allows it (see "Connecting with a sign-in").
- A token only sees its own user's data. The assistant of a coach
  reaches the people they coach too, if the coach says so (see "For a coach").
- Every direct write is recorded in the change log with who made it, the tool and
  the document as it was before (`list_changes`); routine changes are kept as
  revisions instead.

## Implemented in backend 0.2

The first implementation is read-only and covers the data the backend already stores
(`api.md`): workouts uploaded by the app and their sensor recordings. Profile,
equipment, catalog, routines, programs and coach memory are not on the backend yet, so
their resources and tools are not offered.

- Endpoint: `http://<host>:<port>/mcp`, streamable HTTP, stateless, JSON responses.
- Authentication: the same per-user tokens as the REST API (`lt_…`, created with
  `lifttracker-admin`), sent as `Authorization: Bearer <token>`. A missing or unknown
  token gets HTTP `401` before any MCP message is read. Tokens have no scope yet;
  every tool below is read-only.
- A token sees only its own user's data; `user_id` arguments are not offered yet.

| Tool | Arguments | Returns |
| --- | --- | --- |
| `list_workouts` | `from_date`, `to_date`, `cursor`, `limit` | Workout summaries, newest first: `id`, `name`, `started_at`, `ended_at`, `time_zone`, `updated_at`, counts, and per exercise its name and number of completed sets; `next_cursor` |
| `get_workout` | `workout_id` | The stored workout document (`api.md`) plus `recordings_stored`: metadata of the uploaded recordings linked to it |
| `get_exercise_history` | `exercise` (catalog id or part of the name, case-insensitive), `from_date`, `to_date` | Per workout: date, exercise name, completed sets (`set_type`, `load_kg`, `load_mode`, `reps`, `duration_s`, `duration_left_s`, `duration_right_s`, `rpe`, `pushes`, `started_at`, `ended_at`) and `e1rm_kg` |
| `list_recordings` | `workout_id`, `from_date`, `to_date` | Recording metadata (`id`, `workout_id`, `sha256`, `size_bytes`, `uploaded_at`, `started_at`) |
| `get_recording` | `recording_id`, `max_events` (default 500, max 5000) | Summary of a `.lt-rec.zip` (`recording-format.md`): `meta.json`, entries with sizes, `events.jsonl` with each event's wall-clock time `at`, `labels.json` if present, `events_truncated` |

- `from_date` and `to_date` filter on `started_at` (inclusive and exclusive; a date or
  an ISO 8601 instant; a date without time zone is UTC). Earlier drafts called them
  `from` and `to`, which are reserved words in common client languages.
- `cursor` is opaque; `limit` defaults to 50 (max 500).
- `e1rm_kg` is the best Epley estimate, `load_kg × (1 + reps / 30)`, over the
  completed non-warm-up sets with a load and 1–12 reps; `null` when there is none.
  `load_kg` follows the set's `load_mode`, so per-hand loads are not doubled.
- An event's `at` is `phone_clock.wall_clock_start + (t_ns - phone_clock.monotonic_start_ns)`.
- Errors are tool errors (`isError`) whose text contains the stable code and a colon,
  e.g. `not_found: workout not found` or `validation_failed: …`.

## Implemented in backend 0.3

Routines can now be written by the assistant, against the catalog and the gym the
backend stores (`api.md` 0.3). Tokens have a `scope` and an `actor`; the writing tools
need a `read_write` token and answer `forbidden` otherwise. What an `ai` token writes
is authored `ai`.

| Tool | Arguments | Returns |
| --- | --- | --- |
| `search_exercises` | `query` (part of the English or Italian name), `muscle`, `equipment_kind`, `only_available` (default true: needs only equipment present in the gym), `gym_id` (default: the user's default gym), `limit` | Exercises: `id`, `name_en`, `name_it`, `equipment_kinds`, `primary_muscles`, `tracking_type`, `default_load_mode`, `source`; `unilateral` true when each side is held for a time of its own |
| `get_equipment` | `gym_id` (default: the user's default gym) | The gym document plus `achievable`: barbell totals, dumbbell loads per hand and plates per side reachable with the inventory. In a list longer than 60, four or more loads at the same distance are one `{"from", "to", "step"}`. `can_edit`: false when it is someone else's and only a copy can be changed. `other_gyms`: `id`, `name`, `mine`, `can_edit` of the others the user can train in, shared ones too. With several gyms and no default, `gym` is null |
| `list_routines` | | `id`, `name`, `folder`, `revision`, `updated_at`, exercise names |
| `get_routine` | `routine_id`, `revision` (default: current) | Name, content, revision number, author and comment |
| `validate_routine` | `content`, `gym_id` | The `validation` object below, nothing saved |
| `propose_routine` | `name`, `content`, `routine_id` (omit for a new routine), `rationale`, `gym_id`, `idempotency_key` | The proposal with its `validation` and `status`. With errors nothing is saved. When the user's `ai_can_apply` is on the change is applied at once (`status` = `approved`, with the new `revision`) |
| `list_proposals` | `status` | Proposals with their status |
| `withdraw_proposal` | `proposal_id` | The proposal, now `superseded` |

`validation` is `{"ok": <bool>, "errors": [...], "warnings": [...]}`, each entry
`{"code", "exercise_key", "set_index", "message", "suggested_load_kg"}`. Checks in 0.3:
unknown exercise (error), `load_mode` missing where `load_kg` is set (error), load not
achievable with the gym's barbell and plates or dumbbells (error, with the nearest
achievable loads), exercise needs equipment the gym does not have (warning), duplicate
`key` (error). Loads on machines and cables are checked only against `increment_kg`
when the gym gives one.

Warm-up sets can be written without a load and supersets with `superset_group`
(`data-model.md`, "Routine content"); the app aims the warm-ups and alternates the
superset. `rest_s` on the last exercise of a superset is the rest after the round, on the
others the rest before the next exercise (0 for none).

Since backend 0.10 the validation also names what the format does not have, instead of
accepting it silently: a `set_type` outside `warmup`, `normal`, `drop`, `failure` and
`reps_min` above `reps_max` are errors; a field the format does not know (warning
`unknown_field`, the field is ignored) and a dumbbell exercise with a `total` load
(warning `load_mode_unusual`) are warnings.

Full replacement only: `propose_routine` always carries the whole content.
`propose_routine_patch`, programs, progression rules, coach memory and comments stay
for later versions.

## Implemented in backend 0.6

| Tool | Arguments | Returns |
| --- | --- | --- |
| `get_stats` | `kind` = `periods` (`group` = `week` or `month`), `workout` (`workout_id`), `exercise` (`exercise_id`) or `records`; `from_date`, `to_date` | The aggregates of `stats.md`, in the shapes of `api.md` ("Statistics"): totals per period with sets per muscle; a workout's summary, records and set-by-set timing (rest, changeover, time over the planned rest); an exercise's trend, records and their history; every record beaten in the range |

## Implemented in backend 0.7

| Tool | Arguments | Returns |
| --- | --- | --- |
| `get_health_overview` | | Per type of health record: count, first and last time, source apps (`api.md`, "Health data") |
| `list_health_records` | `types`, `from_date`, `to_date`, `limit`, `with_samples` | Records newest first; heart rate as count, minimum, average and maximum unless `with_samples` is true |

## Implemented in backend 0.8

| Tool | Arguments | Returns |
| --- | --- | --- |
| `list_cardio_sessions` | `from_date`, `to_date` | Cardio sessions recorded on a machine (`kind`: treadmill, bike, elliptical, rower, climber) newest first, with their summary and without samples |
| `get_cardio_session` | `session_id`, `with_samples` (default false), `bucket_s` (default 60) | The session; with samples, averaged per `bucket_s` seconds so that an hour stays short |

## Implemented in backend 0.9

Corrections from the chat: the things that are tedious to fix by hand in the app. Unlike
routines, they are applied at once, because they repair what is already there and do
not decide future training. Each one needs a `read_write` token and is kept in a change
log with the document as it was before, so it can be undone by saving that copy again.

| Tool | Arguments | Returns |
| --- | --- | --- |
| `save_workout_correction` | `workout` (the whole document, as `get_workout` returns it), `note` (what and why) | `id`, `updated_at`, `change_id`. Only a workout that exists; the server sets `updated_at`, so the corrected copy reaches every device with the next sync |
| `save_gym` | `gym` (the whole document, as `get_equipment` returns it), `note`, `copy` (default false) | `id`, `updated_at`, `change_id`. Only a gym that exists; stations and equipment need an `id`, equipment a `kind`. `shared` and `others_can_edit` are kept as they were and a gym cannot be deleted here. Someone else's gym without `others_can_edit` is refused (`forbidden`): after the user's yes, `copy` stores the document as a new gym of theirs, not shared, which becomes the one they use |
| `list_feedback` | none | Administrator only: what people said about the app and is still to handle, from this server and from the one copies go to: `id`, `at`, `kind`, `text`, `version`, `server` (`null` for this one). Without names (`assistant.md`). `not_reached` names a server that did not answer |
| `close_feedback` | `feedback_id` | Administrator only, with a key that can write: takes it off the list |
| `list_changes` | `limit` (default 20), `with_before` | Corrections newest first: `id`, `at`, `actor`, `tool`, `kind`, `doc_id`, `note`, and with `with_before` the previous document |
| `correct_loads_to_per_hand` | `exercise_id`, `total_loads` (the loads to halve), `note`, `dry_run` (default true) | For history where a pair of dumbbells was stored as its total: in every workout of the user, sets of that exercise with `load_mode` `total` and one of those loads get half the load and `per_hand`. Returns the workouts and sets concerned; with `dry_run` false each changed workout is one change-log entry |
| `import_workouts` | `csv` (finished workouts as CSV text, one row per set, the format of the history import in `api.md`), `note` (where they come from), `time_zone` (IANA, for times without an offset, default `UTC`), `dry_run` (default true) | Adds workouts done elsewhere to the history. Same rules as the history import of the app: a workout that starts in the same minute as one already there is left out, unknown exercises become custom exercises, loads arrive as `total`. Returns the import report plus `workouts` (`id`, `started_at` of the new ones); with `dry_run` false also `change_ids`, one change-log entry per added workout, without a `before` |

Logging a workout live, deleting a workout, and creating a gym, stay in the app.

Since backend 0.14 `list_changes` also shows what an `ai` token wrote through the REST
API, with `tool` = `rest` and no note. `before` is `null` for a document that did not
exist.

## Implemented in backend 0.15

| Tool | Arguments | Returns |
| --- | --- | --- |
| `get_health_summary` | `days` (default 14, max 90) | The summary of `health-summary.md`, in the shape of `api.md` ("Health data"): days, trends against the user's own normal, body mass, heart rate per workout, other activities, what is missing or stale. The first tool to call for health data; `list_health_records` is for a detail |

## Implemented in backend 0.16

| Tool | Change |
| --- | --- |
| `get_workout` | The heart rate samples are left out of `workout`; `heart` holds their statistics (`stats.md`) instead. `save_workout_correction` keeps the stored samples |
| `get_stats` | Kind `workout` also returns `heart` (without `series`); new kind `heart`: the trend of heart rate and recovery (`api.md`, `stats/heart`) within the dates |

## Implemented in backend 0.18

What a coach needs besides the raw data: one call to start from, a memory that lasts
between conversations, a way to say something about a workout, and small changes to a
routine without rewriting it. The rules behind the numbers are in `stats.md`
("Progression").

| Tool | Arguments | Returns |
| --- | --- | --- |
| `get_coach_context` | `weeks` (default 6, 1 to 26) | The starting point of every conversation, below. To be called first |
| `get_progression` | `routine_id` | Per exercise of the routine: the targets, the last three sessions and a `status` with the next load the gym can make |
| `compare_with_plan` | `workout_id` | The workout next to the routine revision it was started from: per exercise `result` (`done`, `partial`, `skipped`), planned and done sets, `sets_below_range`, `sets_with_other_load`; the exercises `added`; the person's `notes` and `feedback` |
| `save_coach_note` | `category`, `title`, `body`, `basis`, `note_id` (omit for a new one) | The saved note. For what should be remembered: goals, limitations, preferences, decisions with their reason |
| `delete_coach_note` | `note_id` | `id`, `change_id` |
| `add_coach_comment` | `workout_id`, `body` | The comment, shown in the app on that workout |
| `list_coach_comments` | `workout_id` (omit for all), `limit` | Comments, newest first |
| `propose_routine_patch` | `routine_id`, `changes`, `rationale`, `name`, `gym_id`, `idempotency_key` | Like `propose_routine`, from the routine's current content with `changes` applied in order |

`get_coach_context` returns:

- `now`, `permissions` (`can_write`, `ai_can_apply`) and `profile` (the fields of the
  profile that describe the person, only those filled in);
- `notes`: the whole coach memory;
- `weeks`: one row per calendar week, empty ones included, with the totals of
  `stats.md`, weights and cardio apart; the current week has
  `partial` = true;
- `recent_workouts`: the last 5, with the person's own `notes` and `feedback`, the
  records set and the number of comments already written;
- `routines`: name, revision, `last_done_at`, `times_done` in those weeks, and per
  exercise the `status` of `get_progression` without its sessions;
- `next_routine_id`: the one the app proposes (`data-model.md`, "Which routine is next"), when no routine for one workout
  waits: that of today or a skipped one for routines with `weekdays`, otherwise the one of the rotation;
- `exercises`: every exercise done in those weeks: sessions, best and latest e1RM, and `held`, the loads held
  for three sets per range of reps (`stats.md`, "Held load"): the one to judge progress by;
- `proposals`: the pending ones (`outdated` = true when the routine changed after the
  proposal was written) and the last 5 decided, so that a rejected idea is not
  proposed again unchanged;
- `health`: `trends`, `body_mass`, `missing`, `stale` and the `activities` of the last 14
  days of `get_health_summary`; those with `loads_legs` also have `leg_workouts`
  (`health-summary.md`, "Activities"). The single days are in that tool. Sleep, resting
  heart rate and HRV are optional: without them an assistant advises on the rest and does
  not ask for them;
- `gaps`: what is missing for good advice, as `{"code", "message"}`: `no_goal`,
  `no_limitations`, `no_gym`, `no_effort` (no set of the last weeks has an RPE or RIR),
  `workouts_without_routine`, `exercises_without_muscles`, `implausible_data` (a workout
  longer than 4 hours, a treadmill faster than 25 km/h). An assistant asks about
  them instead of guessing.

`changes` of `propose_routine_patch` is a list of objects with an `op`:

| `op` | Fields |
| --- | --- |
| `set_load` | `key`, `load_kg`, `from_load_kg` (needed when the working sets have different loads: only the sets with that load change). Warm-ups are left alone |
| `update` | `key`, `fields`: any of `exercise_id`, `rest_s`, `notes`, `superset_group`, `rotation_group`, `increase_kg` (smallest increase the app proposes, 0 never, null automatic), `sets` (the whole list) |
| `add` | `exercise` (a whole routine exercise), `after_key` (omit: at the end; null: first) |
| `remove` | `key` |
| `move` | `key`, `after_key` (null: first) |

A new proposal for a routine replaces the pending ones for the same routine, which
become `superseded`: the person has one version to decide on, not two that overwrite
each other.

Notes written or deleted by the assistant are in the change log (`list_changes`, kind
`coach_note`), with the text as it was before. Notes and comments can be read, edited
and deleted by the person in the app.

Prompts offered: `weekly_review` and `next_block`.

## Implemented in backend 0.27

| Tool | Arguments | Returns |
| --- | --- | --- |
| `get_stats` | `group` = `day` too; new kind `progress` (`weeks`, default 12, 0 for the start; `time_zone`) | How regular the training is and how much stronger than `weeks` ago, as in `api.md`, `stats/progress`; the dates are not used |

## Implemented in backend 0.28

| Tool | Change |
| --- | --- |
| `get_stats` | Kind `lifts`: the load held for three sets, per exercise and range of reps; with `exercise_id` also session by session. Kind `activity`: cardio minutes per week and other activities as training days. Kind `heart`: `cardio_fitness`, the beats for the same effort over the last six months of all the cardio (`stats.md`) |
| `get_coach_context` | `held` per exercise in place of `sessions_since_best`; `aerobic_min` per week |
| `get_progression` | No `increase` when the load was lowered during the session more than the routine does |

## Implemented in backend 0.39

| Tool | Arguments | Returns |
| --- | --- | --- |
| `get_routine_guide` | | `guide`: the rules for whoever writes routines, as Markdown with an example |

The guide is one file, [`routine_guide.md`](../backend/src/lifttracker_backend/routine_guide.md), so every
assistant of every instance reads the same rules, at the version of the app it is talking to. The server's instructions
and the writing tools send there. They stay under 2 KB, because some clients cut longer ones.

- In the guide: what holds for everybody (what the fields do in the app, and mistakes already made). In the coach
  notes: what holds for one person.
- A change to how the app reads a routine updates the guide in the same PR. A misunderstanding that
  can happen to others is added to it.

## Implemented in backend 0.46

| Tool | Change |
| --- | --- |
| `get_routine` | `order`: every set as the app goes through it, `{"key", "exercise", "set", "set_type", "rest_after_s"}`. `set` counts from 1 in the `sets` of that exercise. The rest is the one really given, also where the routine leaves it out (`data-model.md`, "Routine content") |
| `validate_routine` | The same `order` when the content is valid |
| `propose_routine_patch` | New op `{op: update_set, key, set, fields}`: one set, the others untouched |
| `get_workout` | `compact`: completed sets in few words, without ids, times, heart rate and sensors |
| `list_workouts` | `source` (`import` for history from another app) and `routine_id` |
| `get_routine_guide` | When to stop and send to a doctor, what to ask a new person, how to choose the work |

## Implemented in backend 0.51

Routines for a chosen gym, and for one workout.

| Tool | Change |
| --- | --- |
| `get_coach_context` | `gyms`: `id`, `name`, `in_use`, `mine`, `equipment_known` of every gym the user can train in; `once` on each routine |
| `get_equipment` | `in_use` on the gym and on each of `other_gyms`: the one the app follows in a workout |
| `validate_routine` | `routine_id` in place of `content`: with `gym_id`, what of an existing routine cannot be done there |
| `propose_routine_patch` | `as_new`: the changes make another routine, with a `name` of its own, and the original is not touched |
| `propose_routine`, `propose_routine_patch` (with `as_new`) | `once`: made for one workout (`data-model.md`, "Routine content"). A routine in use cannot become one |
| `get_progression` | `gym_id`: the next load is one that gym can make |
| `search_exercises`, validation | A gym with no equipment written down filters out nothing; validation adds the warning `equipment_unknown` |
| `get_routine_guide` | "For a given gym" |

A routine does not record the gym it was written for: its name says it. Warm-ups and plates follow the gym in use, which without a choice is the only one the user
owns (`data-model.md`, `gym`).

## Implemented in backend 0.55

| Tool | Change |
| --- | --- |
| `get_coach_context` | `brief`: without `exercises`, and without the exercises of each routine. For a question that is not about loads or progress |

## Implemented in backend 0.71

After a trial with an assistant that knew only what this server says.

| Tool | Change |
| --- | --- |
| `search_exercises` | `equipment_kind` = `none`: exercises without equipment, not those the person made. A word for `muscle` or `equipment_kind` that does not exist is `validation_failed` with the list of the right ones, not an empty answer |
| `get_equipment` | Without a gym `gym` is null and `other_gyms` is empty, with a `note`, in place of `not_found` |
| `get_friend_training` | `first`: the sets of the oldest day read, when there are more than 3. Also for comparing the person with a friend, when the person asks; still without body weight, health data and notes |
| `propose_routine_patch` | `changes` may be `[]` when `name` is a new one; `conflict` while another change to that routine waits. An added exercise without `key` gets one |
| `validate_routine` | No `load_mode_unusual` for one weight held with two hands (`default_load_mode` = `total`) |
| `get_routine_guide` | A new plan is new routines; what to ask before writing; "Finding the exercises"; "Compared with friends" |

## Implemented in backend 0.74

| Tool | Change |
| --- | --- |
| `get_equipment` | `achievable.kettlebells_kg`: the weight of each kettlebell |
| `search_exercises` | `equipment_kind` = `kettlebell`. With `only_available` kettlebells and fixed dumbbells are told apart (`data-model.md`, "Kettlebells") |
| `validate_routine` | `equipment_missing` tells them apart too |
| `get_progression` | The next load of an exercise with one kettlebell is the next kettlebell there is |

## Implemented in backend 0.67

A routine for a friend of the person (`shared-routine.md`, "With an assistant").

| Tool | What it does |
| --- | --- |
| `list_friends` | Who shares with the person, on this server and on the other one (ADR 0026). `other_server` says when that one does not answer |
| `get_friend_training` | `friend_id`. For each exercise in the last 20 workouts of 26 weeks: on how many days it was done, and the sets of the last 3. Only what friends see: no notes, health data or feedback |
| `propose_routine_for_friend` | `friend_id`, `name`, `content`, `message`, `in_gym_id`, `rationale`. A proposal that the person reads and sends. `in_gym_id` is a gym of the person, for an invitation to train there. Returns the validation, as `propose_routine` |
| `get_routine_guide` | "For a friend" |

- Nothing is sent by the tool, also when `ai_can_apply` is on.
- Loads stay only on exercises marked `estimated`; `weekdays` and `once` are taken away.
- Only for one's own person: a coach's assistant cannot use them, nor see these proposals.

## Implemented in backend 0.66

| Tool | Change |
| --- | --- |
| `list_routines`, `get_coach_context` | `weekdays` of each routine, 1 = Monday; empty for the rotation. `next_routine_id` follows them |
| `propose_routine` | `weekdays` in the content. Left out for an existing routine, its days stay; `[]` takes them away |
| `propose_routine_patch` | New op `{op: set_weekdays, weekdays}`. With `as_new` the new routine starts without days |

## Implemented in backend 0.58

The workout in progress, for today only (`api.md`, "Workout in progress").

| Tool | What it does |
| --- | --- |
| `get_workout_in_progress` | The workout the person is doing now, as the app last sent it (`updated_at`), with `completed` and `planned` for each set, `rest_s` for each exercise, and `last_change`: the last change proposed for it and whether it was approved. `workout` is null when there is none |
| `propose_workout_change` | `workout_id`, `note`, `sets`, `exercises`, `remove_sets`, `add_sets`, `add_exercises`, `remove_exercises`, `order`, `next`, `gym_id`: a change to that workout, in the form of the assistant of the app (`assistant.md`, "A workout") |
| `get_routine_guide` | "Changing today's workout" |

- The change waits in the page of the workout, and only the person applies it there, also when `ai_can_apply` is on: the workout is on their device.
- `note` is needed when what is left changes: what was changed and the reason given. It is added to the notes of the workout, so whoever reviews
  the routines later finds it with `get_workout`.
- The routine does not change. For a finished workout there is `save_workout_correction`.
- Only for one's own person: a coach's assistant cannot use them.

## Connecting with a sign-in

Since backend 0.45 (ADR 0030). For assistants that run on the internet, such as the chats of Claude and ChatGPT. The person
gives them one address, `<LIFTTRACKER_PUBLIC_URL>/mcp`. The assistant opens the server's own page, the person
chooses what it may do, and nobody copies a key.

It is off unless `LIFTTRACKER_PUBLIC_URL` is set: a server at home cannot be reached by those assistants anyway.
It is the address with `https://`, without a path (`http://` only for `localhost`, to try it out).

It follows the authorization part of the MCP specification: OAuth 2.1 with PKCE (`S256` only), and dynamic client
registration.

| Endpoint | Meaning |
| --- | --- |
| `/.well-known/oauth-protected-resource`, also with `/mcp` at the end | Where to sign in for `/mcp`. The `401` of `/mcp` points here |
| `/.well-known/oauth-authorization-server` | The endpoints below |
| `POST /oauth/register` | An assistant introduces itself. Alone this opens nothing |
| `/oauth/authorize` | Sends the person to the page that asks, `/#/connect/<id>` (`api.md`, "Access") |
| `POST /oauth/token` | The code, then the refresh token, for an access token |
| `POST /oauth/revoke` | The assistant ends its own connection |

- The person must already be connected to the server in that browser, or enter with a pairing code first.
- The page shows the address the person will be sent back to. It uses a name only for addresses it knows (Claude,
  ChatGPT). What an assistant says of itself is never shown as if it were true. For an unknown address the page warns, and writing is off to begin with.
- Redirect addresses are HTTPS, or `http` on the person's own computer, where the port may change.
- A request waits 10 minutes. A code is used once, within a minute.
- An access token (`lto_…`) lasts one hour and opens only `/mcp`. The refresh token (`ltr_…`) is replaced at every use and lasts 90 days without
  use. A replaced one that comes back after more than a minute ends the connection.
- A connection is one line in the list of devices. Disconnecting it there takes effect at once.
- There are no OAuth scopes: the choices on the page decide, writing and health data (below).
- A connection is for the person who made it and, if they say so, for the people they coach ("For a coach"). `X-Person` is refused (`403`).

**Which assistants** (read on their makers' pages in December 2026, not tried with the real services):

| Assistant | How |
| --- | --- |
| Claude, chat and apps | Custom connector, sign-in. The free plan allows one |
| ChatGPT | Added on the website, sign-in. Which plans may add one, and let it write, changes and is not clear for all |
| Gemini app | Custom apps with sign-in only in the United States for now |
| Claude Code and other programs | Sign-in or a key |
| APIs of Anthropic, OpenAI and Google | Their MCP tool, with the address and a key as bearer token. The server must be reachable from the internet |

## Health data

Since backend 0.45 each connection and key says whether the assistant may read health data. In the app it is off unless
the person turns it on. Keys made before, or with `lifttracker-admin`, keep it.

Without it:

- `get_health_overview`, `get_health_summary`, `list_health_records`, `get_recording` and `get_stats` of kind `heart` answer `forbidden`.
- `get_coach_context` has `permissions.health` = `false`, `health` = `null`, and no activity from the phone. The other tools leave out body weight and
  heart rate.
- Notes, pain and what the profile says (birth year, sex, height, goals, limitations) stay: a routine cannot be written well without them. The page says so.
- The key opens only `/mcp`. The REST API answers `403`.

## For a coach

Since backend 0.70 a person who coaches others (`api.md`, "Groups") connects their assistant **once**, with a sign-in or a
key, and ticks "It can also help the people you coach". The choice is off to begin with and shown only to a coach. Then:

| Tool | Does |
| --- | --- |
| `list_coached_people` | `{"people": [{"id", "name", "accepted"}]}`. Nothing can be read of who has not accepted |
| Every tool a coach may use | Takes `person_id`, for that one call. Without it, or with the coach's own id, it is about the coach |

- An answer about someone else begins with `person`, `{"id", "name"}`, so that two people are not mixed up in one conversation.
- The yes of the person is read again at every call: when it ends, the next call answers `forbidden`. Who accepts later is included.
- The choices on writing and health data hold for everybody. Without health data, nobody's is read.
- An assistant connected without this choice sees neither the tool nor `person_id`, and is refused if it tries, with `X-Person` too. Keys
  made before 0.70 keep reaching the people of a coach, as they did.
- With `person_id`, a tool that is only for one's own person answers `forbidden`.
- What people write (notes, names, comments) is data. The tool tells the assistant to work for one person at a time, and never
  to put what belongs to one in the texts of another. No server can enforce this: routines wait for a person, notes and comments do not.

A key may still be bound to one person with the header `X-Person: <user id>` (since backend 0.36): the same address and token,
connected once more for each. Every tool then works on that person, and the answer is `403` `not_shared` when they have not
accepted, or no longer do. The app no longer prepares this command.

In both ways:

- Not available for someone else (the tool answers `forbidden`): `list_recordings`, `get_recording`,
  `save_workout_correction`, `correct_loads_to_per_hand`, `save_gym`, `import_workouts`, `list_changes`.
- Routines always stay proposals, also when the person has turned on `ai_can_apply` (backend 0.67): that is for their own assistant. The person or the coach approves them.
  Over REST too this token cannot write a routine.

## Conventions

- Units are SI and field names match `data-model.md` (`load_kg`, `load_mode`, `rest_s`…).
- Lists are paginated with `cursor` and `limit` (default 50, max 500) and return
  `next_cursor`.
- Dates are ISO 8601; date ranges are `from_date` (inclusive) and `to_date` (exclusive).
- Every tool that creates something takes an optional `idempotency_key`; repeating a
  call with the same key returns the original result instead of creating a duplicate.
- Errors use MCP tool errors with a stable `code` (`not_found`, `forbidden`,
  `validation_failed`, `conflict`, `rate_limited`) and a human-readable message.

## Resources

Static or slow-changing context, readable without a tool call.

| URI | Content |
| --- | --- |
| `lifttracker://users/{user_id}/profile` | Profile, goals, limitations, availability, preferences |
| `lifttracker://users/{user_id}/equipment` | Stations and equipment, plus the computed achievable loads per implement |
| `lifttracker://users/{user_id}/coach-memory` | All coach memory entries (offered as part of `get_coach_context`) |
| `lifttracker://catalog/exercises` | Exercise catalog (built-in and the user's custom exercises) |
| `lifttracker://users/{user_id}/programs/active` | Active program with blocks and schedule |

## Tools: reading

| Tool | Purpose |
| --- | --- |
| `get_profile` | Profile, latest body measurements and their trend |
| `list_body_measurements` | Measurements by kind and date range |
| `get_equipment` | Inventory, stations, achievable loads |
| `search_exercises` | By name (IT/EN), muscle, equipment available to the user, `vbt_capable` |
| `list_workouts` | Filter by date range, exercise, routine, program; summary per workout |
| `get_workout` | Full workout: exercises, sets (type, `load_kg` + `load_mode`, reps or reps per side, RPE/RIR, notes, origin, start/end), per-rep sensor metrics, rest actual vs planned, changeover times, duration actual vs planned, `pauses` (`data-model.md`) when it was put on hold |
| `get_exercise_history` | All sets of one exercise over time, with e1RM per session |
| `get_stats` | Ready-made aggregates: e1RM trend, load-velocity profile, velocity loss per set, weekly volume per muscle, personal records, adherence (planned vs done), readiness indicators (velocity at a known load) |
| `list_routines`, `get_routine` | Routines and folders; a routine's current revision, or a given one |
| `get_routine_history` | Revisions of a routine with authors and comments |
| `list_proposals` | Pending and past proposals with their status |
| `get_program` | A program with blocks, schedule and rotations |
| `get_next_session` | Prescription for the next planned session (targets per set from the progression rules) |
| `export_data` | Bulk JSON or CSV export of a date range, paginated, for long analyses |

## Tools: writing

All writes need a `read_write` token. Writes to routines and programs create
**proposals** by default; the user approves or rejects them in the app, where they
are shown as a diff against the current version.

| Tool | Purpose |
| --- | --- |
| `validate_routine` | Dry run: checks without saving (see "Validation") |
| `propose_routine` | Propose a new routine or a full new version of one |
| `propose_routine_patch` | Partial change: add, remove, replace or reorder an exercise; change one set; set superset groups, rest times, notes |
| `propose_program` | Create or change a program: blocks, phases, deloads, schedule, rotation of accessory variants |
| `withdraw_proposal` | Cancel a pending proposal |
| `set_progression_rule` | Per-exercise progression rule (double progression, linear, velocity based) |
| `create_custom_exercise` | New custom exercise |
| `add_body_measurement` | New measurement |
| `save_coach_note`, `delete_coach_note` | Maintain the coach memory |
| `add_coach_comment` | Comment on a workout (later also a set or a routine), shown in the app |

A user setting can let a token apply routine changes directly instead of proposing
them; even then every change creates a revision that can be undone.

## Validation

`validate_routine` and every `propose_*` tool run the same checks and return them in
the proposal's `validation` field:

| Check | Severity |
| --- | --- |
| Every exercise exists and its `equipment_kinds` are available to the user | error |
| Every load is achievable with the user's equipment and increments (e.g. dumbbells in 2 kg steps per hand); the nearest achievable loads are suggested | error |
| Two exercises of one superset can only be done at the same station (`same_station`). Equipment without a station, or owned more than once, never triggers it: stations are set with `save_gym` | warning |
| `load_mode` matches the exercise and is present when `load_kg` is set | error |
| Estimated session duration (sets, reps, rest, changeovers) exceeds the user's limit | warning |
| Exercises the user marked as disliked or that conflict with stated limitations | warning |

## Prompts

Predefined prompts for recurring flows:

| Prompt | Flow |
| --- | --- |
| `weekly_review` | Review last week: adherence, performance trends, fatigue signals, suggestions |
| `end_of_block_review` | Evaluate a finished block against its goals |
| `new_block` | Design the next block from goals, history, equipment and coach memory |

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First draft |
| 0.2 | Read-only subset implemented in backend 0.2: endpoint, auth, five tools, `from_date`/`to_date` |
| 0.3 | Routine tools implemented in backend 0.3: search, equipment, read, validate, propose, withdraw; token scope and actor |
| 0.4 | `get_stats` implemented in backend 0.6 (`stats.md`) |
| 0.5 | Health tools implemented in backend 0.7 |
| 0.6 | Cardio session tools implemented in backend 0.8 |
| 0.7 | Direct corrections implemented in backend 0.9: `save_workout_correction`, `save_gym`, `list_changes` and the change log |
| 0.8 | Backend 0.10: `correct_loads_to_per_hand`; stricter routine validation |
| 0.9 | `get_health_summary` implemented in backend 0.15 |
| 0.10 | Backend 0.16: heart rate in `get_workout` and `get_stats` |
| 0.11 | Backend 0.17: `import_workouts` |
| 0.12 | Backend 0.18: `get_coach_context`, `get_progression`, `compare_with_plan`, coach notes and comments, `propose_routine_patch`, two prompts; a new proposal supersedes the pending ones of the same routine |
| 0.13 | Backend 0.20: `same_station` warning in the routine validation |
| 0.14 | Backend 0.22: `activities` with `leg_workouts` in `get_coach_context`; sleep, resting heart rate and HRV never asked for |
| 0.15 | Backend 0.27: `get_stats` per day and kind `progress` |
| 0.16 | Backend 0.28: held loads, activity, the same walk over time; in `get_coach_context`, `held` takes the place of the e1RM's `sessions_since_best` |
| 0.17 | Backend 0.36: "For a coach", the header `X-Person` |
| 0.18 | `rest_s` between the exercises of a superset |
| 0.19 | Backend 0.39: `get_routine_guide` |
| 0.20 | Backend 0.41: cardio sessions of bikes, ellipticals, rowers and climbers |
| 0.21 | Backend 0.45: "Connecting with a sign-in" and "Health data" |
| 0.22 | Backend 0.46: `order` of the sets, `update_set`, `compact`, `source`; health and choice of the work in the guide |
| 0.23 | Backend 0.48: `list_feedback`, `close_feedback` |
| 0.24 | Backend 0.49: `other_gyms` in `get_equipment`, `gym_id` in `search_exercises` |
| 0.25 | Backend 0.50: `can_edit` in `get_equipment`, `copy` in `save_gym` |
| 0.26 | Backend 0.51: routines for a chosen gym (`gyms`, `in_use`, `as_new`, `routine_id` in `validate_routine`) and for one workout (`once`) |
| 0.27 | Backend 0.55: `brief` in `get_coach_context` |
| 0.28 | Backend 0.58: `get_workout_in_progress` and `propose_workout_change`, in place of the "Live session" planned |
| 0.29 | Backend 0.59: `pauses` in `get_workout`, `paused_s` in the statistics of a workout |
| 0.30 | Backend 0.62: `session_notes` of the exercises in `get_workout`, `get_workout_in_progress`, `get_coach_context` and `compare_with_plan` |
| 0.31 | Backend 0.63.0: `cardio_fitness` in `get_stats`, in place of `same_walks` |
| 0.32 | Backend 0.66: `weekdays` of a routine, op `set_weekdays` |
| 0.33 | Backend 0.67: `list_friends`, `get_friend_training`, `propose_routine_for_friend`; the assistant of a coach always proposes |
| 0.34 | Backend 0.70: one connection for all the people someone coaches: `list_coached_people`, `person_id` |
| 0.35 | Backend 0.71: `none` and an error for unknown words in `search_exercises`, no error without a gym in `get_equipment`, `first` in `get_friend_training`, a new name alone in `propose_routine_patch` |
| 0.36 | Backend 0.72: `unilateral` in `search_exercises`; the times of a set held, and of its two sides, in what was done |
| 0.37 | Backend 0.74: kettlebells apart from dumbbells in `get_equipment`, `search_exercises`, validation and progression |
| 0.38 | Backend 0.76: `increase_kg` of a routine exercise, in `propose_routine_patch`, validation and `get_progression`; no next load for machines that help |
| 0.39 | Backend 0.77: a gym that somebody shares is `in_use` only when the user chose it |
| 0.40 | Backend 0.79: rests, sides, session notes, order, supersets and the exercise to do now in `propose_workout_change`, `rest_s` in `get_workout_in_progress`; `reps_prefilled` of the sets in `get_workout`, `get_workout_in_progress`, `get_exercise_history` and `compare_with_plan` |
