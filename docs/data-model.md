# Data model

Contract version: **0.48** (draft) · Status: under review

This document defines the entities shared by the web app, the Android app (Room
database), the backend and the MCP server. It is the contract that every component's
schema implements. Change it before changing any schema, and bump the version.

## Principles

- **Units are SI** everywhere in storage and APIs: kilograms (`_kg`), metres (`_m`),
  seconds (`_s`), metres per second (`_mps`). Conversions (lb, inches, minutes) happen
  only in the UI.
- **Identifiers** are UUIDv7 strings, generated on the device that creates the row, so
  rows can be created offline and synced later without collisions.
- **Timestamps** are UTC instants (ISO 8601 in JSON, epoch milliseconds in Room). A
  workout also stores the IANA time zone it was performed in.
- **Sync-ready rows.** Every user-owned table has `created_at`, `updated_at` and
  `deleted_at` (soft delete, nullable). Hard deletes only happen during purge.
- **Sensors are optional.** All sensor-related fields and tables are nullable or
  separate, so a workout logged by hand is complete without them.
- **Explicit load.** Every load is `load_kg` plus `load_mode`; never a bare number whose
  meaning depends on the exercise.
- **Per-user data.** Profiles, equipment, routines, workouts and coach memory belong to
  one user. Several users can share one device (profiles on the gym tablet).
- **Enumerations** are stored as lowercase snake_case strings, never as integers.

## Overview

```text
user ─┬─ body_measurement
      ├─ gym (own or shared) ── station ── equipment
      ├─ exercise (custom)          exercise (built-in, user_id = null)
      ├─ folder ── routine ── routine_revision ── (snapshot JSON)
      │                   └── routine_proposal
      ├─ program ── program_block ── program_day ──> routine
      ├─ progression_rule ──> exercise
      ├─ workout ── workout_exercise ── workout_set ─┬─ rep ──> device
      │                                              └─ set_device ──> device
      ├─ coach_memory
      └─ coach_comment ──> workout | workout_set | routine
device, recording (sensor dumps), change_log, api_token
```

## Common enumerations

| Enum | Values |
| --- | --- |
| `load_mode` | `total` (whole implement, e.g. bar + plates), `per_hand` (each dumbbell / handle), `per_side` (plates added to each side of a plate-loaded implement, bar excluded) |
| `set_type` | `warmup`, `normal`, `drop`, `failure` |
| `tracking_type` | `weight_reps`, `reps_only`, `duration`, `distance`, `weight_duration`, `weight_distance` |
| `set_origin` | `manual`, `auto_detected`, `auto_corrected` |
| `sensor_config` | `barbell_center`, `barbell_ends`, `dumbbells`, `single_implement`, `wrist` |
| `side` | `left`, `right`, `both` |
| `author` | `user`, `ai`, `import`, `coach` |

## Users and profile

### `user`

| Field | Type | Notes |
| --- | --- | --- |
| `id` | uuid | |
| `display_name` | text | |
| `locale` | text | `it` or `en` |
| `exercise_names` | text? | `it` or `en`: the language the exercise names are shown in, also on the watch; absent follows `locale` |
| `unit_system` | enum | `metric` \| `imperial` (display only: loads, body weight, distances, speeds and climbs, in every app); absent means `metric` |
| `birth_year` | int? | |
| `sex` | enum? | `female` \| `male` \| `other`; optional, used for norms and for the figure shown when `figure_model` is absent |
| `height_m` | real? | |
| `goals` | text? | Free text written by the user |
| `limitations` | text? | Injuries, physical notes |
| `weekly_availability` | json? | e.g. `[{"weekday": 1, "max_duration_s": 4500}]` |
| `external_activities` | text? | e.g. team sports and their days |
| `preferences` | json? | `{"liked_exercise_ids": [], "disliked_exercise_ids": [], "max_session_s": 4500}` |
| `default_gym_id` | uuid? | See "Equipment" |
| `role` | enum | Backend only: `admin` \| `member`. The first user is the administrator (`api.md`, "Access") |
| `ai_can_apply` | bool | When true, an AI token may apply routine changes without a proposal (default false) |
| `rest_beep_phone`, `rest_beep_watch` | bool? | At the end of a rest the phone, or the Wear OS watch, beeps even on vibrate or silent (`app-host.md`, "The beep"); absent means false |
| `animation_style` | enum? | `drawn` \| `3d`: which exercise animations to show; absent means `drawn` |
| `animation_gear` | enum? | `home` \| `gym`: for the exercises animated both on home equipment and on a gym machine, which one to show, with its icon and its points, when `animation_gears` does not say; absent means `home`. A new person starts with `gym`. No setting changes it any more |
| `animation_gears` | object? | The same chosen for single exercises: `source_ref` → `home` \| `gym`. It changes only pictures and points: loads and records are of the exercise |
| `push_speed` | bool? | On trial (`push-speed.md`): the watch measures the speed of barbell pushes; absent means true. A new person starts with false, and no setting changes it during the trial |
| `figure_style` | enum? | `drawn` \| `3d`: the body of the muscle map, of the workout icons and of the exercise icons; absent means `3d` |
| `figure_model` | enum? | `man` \| `woman`: who shows the exercises, on the muscle map and on the icons, in the `3d` style (the drawing has only the man); absent follows `sex`: `female` means `woman`, anything else `man` |

### `body_measurement`

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `user_id` | uuid | |
| `measured_at` | instant | |
| `kind` | enum | `body_mass`, `body_fat_ratio`, `waist`, `hips`, `chest`, `arm`, `thigh`, `calf`, `neck`, `other` |
| `value` | real | SI: kg, ratio 0–1, m |
| `note` | text? | |

## Equipment (per gym)

Equipment belongs to a **gym**, so the AI coach knows exactly what can be used and
people who train in the same place keep one inventory instead of two copies.

### `gym`

| Field | Type | Notes |
| --- | --- | --- |
| `id` | uuid | |
| `owner_user_id` | uuid | User who created it, or to whom it was passed (`api.md`, "Gyms") |
| `name` | text | e.g. "Home" |
| `shared` | bool | When true, the people of `group_ids` can see and use it |
| `others_can_edit` | bool | When true, they can also change it; otherwise only the owner. Default false |
| `group_ids` | uuid[] | Groups of the owner it is shared with; only the owner sees it (`api.md`, "Groups") |
| `notes` | text? | |

A user's `default_gym_id` (on `user`) names the gym used for validation and plate
maths when a routine or workout does not say otherwise: it is the gym **in use**, their own or a shared one, one at a time.
Without it, the only gym the user owns is in use; with none or several of their own, none is. A gym of somebody else is never in use unless chosen. Stations and equipment carry
`gym_id` instead of `user_id`.

### `station`

A physical place where one exercise happens at a time (power rack, cable tower,
bench, treadmill). Two exercises on the same station cannot be paired in a superset.

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `gym_id` | uuid | |
| `name` | text | e.g. "Rack", "Lat machine" |
| `notes` | text? | Constraints, e.g. "no drops: upstairs room" |

### `equipment`

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `gym_id` | uuid | |
| `kind` | enum | see table below |
| `name` | text | |
| `quantity` | int | Number of identical items (default 1) |
| `station_id` | uuid? | Station this item belongs to, if any |
| `attributes` | json | Kind-specific, see below |

| `kind` | `attributes` |
| --- | --- |
| `barbell` | `bar_kg`, `shaft_diameter_m`, `sleeve_diameter_m`, `sleeve_length_m` |
| `plate` | `mass_kg`, `diameter_m`, `unlimited` (quantity = number of plates, both sides together) |
| `dumbbell_handle` | `handle_kg`, `sleeve_diameter_m`, `max_plates_kg` (plate-loaded dumbbell) |
| `fixed_weight` | `mass_kg` (fixed dumbbell or kettlebell; `subkind`: `dumbbell` \| `kettlebell`; when it is missing, a kettlebell if the name says so, else a dumbbell) |
| `adjustable_dumbbell` | `min_kg`, `max_kg`, `increment_kg` (selector-style) |
| `cable_stack` | `min_kg`, `max_kg`, `increment_kg`, `ratio` (e.g. 1 for 1:1, 2 for 2:1), `addon_kg` list |
| `machine` | `min_kg`, `max_kg`, `increment_kg`, `description` |
| `bench` | `adjustable_incline`, `adjustable_decline` |
| `rack` | `safeties`, `jammer_arms`, `pull_up_bar` |
| `band` | `resistance_kg` (nominal) |
| `cardio` | `type` (`treadmill`, `bike`, `rower`), `ftms` |
| `other` | `description`. An accessory: the `name` says which ("Rings", "Medicine ball 5 kg"), one item for each |

**Plates that never run out.** In a commercial gym nobody counts the plates: `unlimited: true` says that there are as
many of that size as one needs, up to 250 kg a side. `quantity` is then 8, only for versions of the app that do not
know the field. Unlimited plates in kg and in pounds are not put together on one bar; a gym that has both makes the loads of each.

**Pounds.** Weights are always stored in kg, those marked in pounds with five decimals (45 lb is `20.41166`). No field says
the unit: a weight that is not round to 0.01 kg and is a quarter of a pound is marked in pounds. The app shows
the equipment in its own unit, whatever the person reads for the rest.

**Kettlebells.** An exercise with `equipment_kinds` = `["fixed_weight"]` alone needs a kettlebell, and a fixed dumbbell does not do; an
exercise with dumbbells names all three of their kinds, and adds `kettlebell` when that does too (goblet squat, farmer's walk). Its loads are the kettlebells there are, except
with two of them, where the load may be written for both or for one.

**Accessories.** The app offers the common ones with a tap and takes any other name. It knows them by name, in English or Italian, so
one written by an assistant is the same as one tapped. An exercise with `equipment_kinds` = `["other"]` does not say which accessory it
needs: any `other` in the gym lets it through, and an assistant compares the names.

Achievable loads for an exercise are computed from this inventory (for example the set
of barbell totals reachable with the user's plates). The MCP validation uses the same
computation.

## Exercises

### `exercise`

Built-in exercises come from `yuhonas/free-exercise-db` (public domain), plus a few common ones it lacks, and have
`user_id = null`. Custom exercises belong to one user.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | uuid | Built-in ids are deterministic so they are stable across installs and servers: `UUIDv5(NAMESPACE_URL, "lifttracker:exercise:free-exercise-db:" + source_ref)` (RFC 4122 URL namespace `6ba7b811-9dad-11d1-80b4-00c04fd430c8`). The few exercises of our own use `lifttracker:exercise:own:` instead |
| `user_id` | uuid? | Null for built-in |
| `source` | enum | `builtin` \| `custom` |
| `source_ref` | text? | Id in `free-exercise-db`; for the few exercises of our own (`OWN` in `backend/scripts/build_catalog.py`) the id of their animation |
| `name_en`, `name_it` | text | |
| `equipment_kinds` | list\<enum> | Equipment `kind`s needed (any of), or `kettlebell` |
| `primary_muscles`, `secondary_muscles` | list\<text> | Muscle keys from the catalog |
| `category`, `mechanic`, `force` | text? | From the catalog. On the user's own `category` is `cardio` when logged by distance or timed and named after a cardio machine, else `strength` |
| `tracking_type` | enum | |
| `unilateral` | bool | Held for a time on one side and then on the other (side plank): each side is timed on its own. In the catalog only on exercises counted in seconds; for reps the person chooses during the workout |
| `default_load_mode` | enum | |
| `vbt_capable` | bool | Sensor metrics make sense for this exercise |
| `instructions_en`, `instructions_it` | text? | One step per line. Italian exists for the built-in exercises that have an animation; without it the English text is shown |
| `media_ref` | text? | Key into the media installed on the instance (`api.md`, "Exercise media"); never a bundled third-party file. The source of the media is replaceable without touching exercises |
| `archived` | bool | Hidden from pickers, kept for history |

## Routines and programs

### `folder`

`id`, `user_id`, `name`, `position`.

### `routine`

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `user_id` | uuid | |
| `folder_id` | uuid? | |
| `name` | text | |
| `position` | int | Order within the folder |
| `head_revision_id` | uuid | Current version |
| `received` | json? | It came from someone else (`shared-routine.md`): `{"from": name or null, "at": instant, "changed"?: bool, "message"?: text, "gym"?: name of the gym of the invitation}`. A routine with more than one revision counts as changed too |

The content of a routine lives in its revisions, so every change can be diffed and
undone.

### `routine_revision`

Immutable snapshot of a routine.

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `routine_id` | uuid | |
| `number` | int | 1, 2, 3… |
| `parent_revision_id` | uuid? | |
| `author` | enum | `user` \| `ai` \| `import` \| `coach` |
| `comment` | text? | Why it changed |
| `content` | json | See "Routine content" |
| `created_at` | instant | |

### Routine content (JSON)

```json
{
  "notes": "Upper A",
  "exercises": [
    {
      "key": "e1",
      "exercise_id": "…",
      "superset_group": null,
      "rest_s": 150,
      "notes": "",
      "rotation_group": null,
      "progression_rule_id": "…",
      "sets": [
        {"set_type": "warmup", "reps_min": 8, "reps_max": 8, "load_kg": 40, "load_mode": "total"},
        {"set_type": "normal", "reps_min": 6, "reps_max": 8, "load_kg": 80, "load_mode": "total",
         "rir": 2, "rpe": null, "duration_s": null, "distance_m": null, "rest_s": null}
      ]
    }
  ]
}
```

- `once` (optional, true or false): the routine is made for one workout. The app says so and proposes it first for three
  days. When the server receives a finished workout with its id, it deletes the routine (`deleted_at`); the workout and
  the plan it is compared with stay. The app without a server never makes one, and does not delete one found in a backup.
- `weekdays` (optional, a list of 1 = Monday to 7): the fixed days of the routine. Without it, or empty, the routine goes in
  rotation. A routine with `once` has none.
- `estimated` (optional, on an exercise, true or false): an assistant guessed its loads for a person who had never done it. The app says so until the
  exercise is changed or done with other loads.
- `increase_kg` (optional, on an exercise, 0 to 100, in the load mode of its sets): the smallest increase of the load the app proposes
  after a workout (`stats.md`, "Next load after a workout"); 0 means never. Absent or null, as almost always: the next load the gym
  can make. It is for one person: it does not travel with a shared routine.
- `key` is stable across revisions so diffs can match exercises after reordering.
- `rotation_group` names a set of interchangeable variants (e.g. accessory rotation);
  the program decides which one is used each week.
- `superset_group`: consecutive exercises with the same value are done round by round
  (one set of each, then the rest). `rest_s` is always the rest after a set of that exercise:
  on the last exercise of the group it is the rest after the round, on the others the rest
  before the next exercise, where 0 or null means going on at once. A set that ends the
  round because the exercises after it have fewer sets gets at least the rest of the round.
  Two groups in a row have different values. An exercise whose neighbours do not have
  its value is read as an ordinary one.
- A set's `rest_s` overrides the exercise's. The exercise's `rest_s` is for the working
  sets and for the last warm-up before them: the other warm-up sets without their own
  `rest_s` get 60 seconds. In a superset the last warm-up is that
  of the whole block, and it gets the longest rest of the block.
- A `warmup` set may carry no `load_kg`: the app then aims it at the first working set
  when the workout starts (two warm-ups: about 50% and 75% of that load, three: 40%,
  60%, 80%; rounded to what the gym can load), so a routine keeps working as the
  working load grows.

### Which routine is next

The home page and `next_routine_id` of `mcp.md` propose the first of these, in the time zone of the device (for
`next_routine_id`, that of the last workout):

1. a routine made for one workout, for three days (not in `next_routine_id`);
2. a routine with today among its `weekdays`, not done yet today. Two on the same day: the one done longest ago;
3. one skipped: not done since its last planned day, in the six days before today. The oldest day first. A
   routine changed after that day does not count as skipped, because it may have had other days;
4. one without days, done in the last four weeks: the one done longest ago (the rotation);
5. one with days, by its next planned day;
6. on the home page, those without days never done or not done for four weeks, in the user's own order.

A workout done on another day counts: a Monday routine done on Tuesday is not proposed again until Monday. This is only an order:
any routine can be started on any day. Blocks of weeks ("program" below) are planned, not built.

### `routine_proposal`

A change proposed by the AI (or by the user on another device) that waits for
approval.

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `user_id` | uuid | |
| `routine_id` | uuid? | Null for a proposed new routine |
| `base_revision_id` | uuid? | Revision the proposal was made against |
| `content` | json | Full proposed content |
| `rationale` | text? | Explanation shown to the user |
| `send_to` | json? | The routine is for a friend: `{"id", "name", "message", "gym_id"}`. The person sends it, and approving creates no routine (`shared-routine.md`) |
| `status` | enum | `pending`, `approved`, `rejected`, `superseded` |
| `validation` | json | Result of the dry-run validation |
| `author` | enum | |
| `decided_at` | instant? | |

Approving a proposal creates a new revision from it. If the routine changed since
`base_revision_id`, the app shows a three-way diff.

### `program`, `program_block`, `program_day`

A program is a sequence of blocks (mesocycles); a block lasts a number of weeks and
maps weekdays to routines.

| Table | Fields |
| --- | --- |
| `program` | `id`, `user_id`, `name`, `goal`, `start_date`, `status` (`draft`, `active`, `done`) |
| `program_block` | `id`, `program_id`, `position`, `name`, `phase` (`accumulation`, `intensification`, `realization`, `deload`, `other`), `weeks`, `notes` |
| `program_day` | `id`, `block_id`, `week` (1-based, null = every week), `weekday` (1 = Monday), `routine_id`, `rotation` (json: chosen variant per `rotation_group`) |

### `progression_rule`

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `user_id`, `exercise_id` | uuid | |
| `kind` | enum | `none`, `double_progression`, `linear`, `velocity_based` |
| `params` | json | e.g. double progression: `{"reps_min": 6, "reps_max": 10, "increment_kg": 2.5}`; velocity based: `{"target_mean_velocity_mps": 0.5, "velocity_loss_stop": 0.2}` |

The next session prescription (targets per set) is computed from the rule and the
history, and stored on the workout when it starts.

## Workouts

### `workout`

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `user_id` | uuid | |
| `routine_id`, `routine_revision_id` | uuid? | What was planned, if started from a routine |
| `program_day_id` | uuid? | |
| `name` | text | |
| `started_at`, `ended_at` | instant | `ended_at` null while in progress |
| `time_zone` | text | IANA name |
| `notes` | text? | |
| `feedback` | json? | How it went, answered by the person after the workout; every field optional: `{"pain": 0–10, "pain_where": text, "energy": 1–5}` (`pain` 0 = none, `energy` 1 = drained, 5 = fresh). How hard an exercise was is the `rir` of its last working set |
| `source` | enum | `app`, `import`, `mcp` |
| `planned_duration_s` | int? | Estimated from the routine |
| `pauses` | json? | Times the workout was put on hold, in order and without overlaps: `[{"started_at": <instant>, "ended_at": <instant>}]`, at most 200. `ended_at` is null only on the last one while it is on; one never ended lasts until the end of the workout. Absent when there was none. Its time is not training (`stats.md`) |
| `heart_rate` | json? | `{"source": "watch", "started_at": <instant>, "t_s": [0, 5, …], "bpm": [96, 98.5, …]}`: two columns of equal length, `t_s` in seconds from its own `started_at`, strictly increasing, at most 20000. A `PUT` without the key leaves the stored one as it is; `null` removes it |

### `workout_exercise`

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `workout_id`, `exercise_id` | uuid | |
| `position` | int | |
| `planned_key` | text? | `key` of the routine exercise it came from |
| `superset_group` | int? | |
| `notes` | text? | Those of the routine exercise when the workout started, or as corrected from the workout, which changes the routine too; of an imported workout, what was written that day |
| `session_notes` | text? | Written by the person for this workout only: the next one starts without them. Absent when there are none |

### `workout_set`

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `workout_exercise_id` | uuid | |
| `position` | int | |
| `set_type` | enum | |
| `load_kg` | real? | Null for bodyweight-only or unloaded sets |
| `load_mode` | enum? | Required when `load_kg` is set |
| `reps` | int? | Bilateral exercises |
| `reps_prefilled` | int? | The reps the app had filled in before the person first typed or ticked. Another number in `reps`: the person changed it. The same: the set was ticked as it was, which is no sign that it was not done. Null when the field was empty; absent when it is not known (older workouts, imports, sets an assistant marked as done) |
| `reps_left`, `reps_right` | int? | Set logged per side (one arm or leg at a time): reps **per side**. `reps` then holds the lower of the two, so a reader that knows only `reps` still sees the set |
| `duration_s`, `distance_m` | real? | |
| `duration_left_s`, `duration_right_s` | int? | Set held on each side: seconds **per side**, 0 for a side that was not held; null when one time for the whole set was chosen. `duration_s` then holds the lower of the times held, so a reader that knows only `duration_s` still sees the set |
| `cardio_session_id` | uuid? | The cardio session this set was filled in from |
| `rpe` | real? | 1–10, half steps |
| `rir` | int? | |
| `notes` | text? | |
| `completed` | bool | |
| `started_at`, `ended_at` | instant? | From the sensor or from the user tapping "done"; on a set held for a time, `started_at` is when its timer began (while not `completed`, the timer is running), with two sides that of the first one; on a set recorded by the treadmill, the end and the duration of its session |
| `planned` | json? | Targets copied from the routine and the progression rule. Of a set that came with a change written by an assistant: the goal of the set it takes the place of when its reps are within it, else the reps approved |
| `rest_planned_s` | int? | |
| `origin` | enum | `manual` by default. `auto_detected`: the reps are those a sensor counted; `auto_corrected`: a sensor counted, the user changed the number |
| `pushes` | json? | On trial (`push-speed.md`): what the watch measured of each rep, in order: `{started_at, concentric_s, rom_m, mean_velocity_mps}`, meant as in `rep`. Absent when nothing was measured |
| `sensor_config` | enum? | Null when no sensor was used |

Actual rest, changeover time between exercises and real vs planned duration are derived
from the timestamps, not stored.

### `set_device`

Sensors involved in a set: `set_id`, `device_id`, `role` (`center`, `left`, `right`,
`left_hand`, `right_hand`, `implement`, `left_wrist`, `right_wrist`).

### `rep`

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `set_id` | uuid | |
| `index` | int | 1-based within the set (and side) |
| `side` | enum | `left`, `right`, `both` |
| `device_id` | uuid? | Sensor that measured it |
| `mean_velocity_mps`, `peak_velocity_mps` | real? | Concentric phase |
| `rom_m` | real? | Range of motion |
| `eccentric_s`, `concentric_s`, `pause_bottom_s`, `pause_top_s` | real? | Phase durations |
| `tilt_deg` | real? | `barbell_ends`: left/right tilt at the end of the concentric |
| `started_at` | instant | |
| `recording_id` | uuid? | Raw data |
| `sample_start`, `sample_end` | int? | Sample range in the recording |

## Devices and recordings

### `device`

| Field | Type | Notes |
| --- | --- | --- |
| `id` | uuid | Derived from the sensor's stable hardware id (see `ble-protocol.md`) |
| `hardware_id` | text | As reported by the firmware |
| `name` | text | e.g. `LiftTracker-3F2A` or `LiftTracker-W-3F2A` (watch), renameable |
| `default_role` | enum? | |
| `firmware_version` | text | |
| `calibration` | json? | Offsets, as stored on the sensor |
| `last_seen_at` | instant? | |

Devices are shared by all users of the same installation.

### `recording`

A raw sensor dump (format in `recording-format.md`).

| Field | Type | Notes |
| --- | --- | --- |
| `id` | uuid | |
| `workout_id` | uuid? | |
| `uri` | text | Local file path or backend object key |
| `sha256` | text | |
| `started_at`, `ended_at` | instant | |
| `devices` | list\<uuid> | |

### Cardio session

One session on a cardio machine, recorded by the app from the machine's own data.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | uuid | |
| `schema` | text | `lifttracker.cardio/1` |
| `kind` | enum | `treadmill`, `bike`, `elliptical`, `rower`, `climber` (`cardio-machines.md`) |
| `name` | text | |
| `started_at`, `ended_at` | instant | |
| `time_zone` | text | IANA name |
| `machine` | text? | Name the machine advertises |
| `hr_source` | enum? | `machine` (the value the machine reports, from its own sensors or a strap paired with it), `strap`, `watch`; null without heart rate |
| `summary` | json | `duration_s`, `distance_m`, `avg_speed_mps`, `max_speed_mps`, `avg_incline_percent`, `elevation_gain_m`, `avg_hr_bpm`, `max_hr_bpm`, `energy_kcal`; not on a treadmill also `avg_cadence_per_min` (of the rows above 0), `avg_power_w`, `max_power_w`; any may be null |
| `samples` | json | Columns of equal length: `t_s` (seconds from `started_at` at which each window begins, increasing) and any of `speed_mps`, `incline_percent`, `distance_m` (covered since the start of the session), `hr_bpm`, and not on a treadmill `cadence_per_min`, `power_w`, `resistance` (level, no unit); a value may be null, and a column without values may be left out. At most 20000 rows |
| `hr_target` | json? | `{"low_bpm", "high_bpm", "max_incline_percent"}` when the app held a heart rate range with the incline (`treadmill.md`); the last one used |
| `notes` | text? | |
| `updated_at`, `deleted_at` | instant | |

The app writes one row every 5 seconds: the average of the machine's readings in that
window, and the last distance. The `summary` is computed by the app when the session
ends, from the same rows, so its maxima are maxima of 5 second averages; distance and
energy come from the machine's counters.

### Health records

What the Android app copies from the phone's health store (`api.md`, "Health data").
They are kept as the store gives them, one row per record, never merged with what the
user logs by hand: a body mass typed into the app stays a `body_measurement`.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | text | The record's id in the health store |
| `type` | enum | See below |
| `start_at` | instant | For a single reading, its time |
| `end_at` | instant? | For intervals and sessions |
| `source` | text? | App or device that wrote the record (package name), so that readings of different devices can be told apart |
| `data` | json | By type, SI units |

| `type` | `data` |
| --- | --- |
| `body_mass`, `lean_mass`, `bone_mass`, `body_water_mass` | `{"kg"}` |
| `body_fat` | `{"percent"}` |
| `height` | `{"m"}` |
| `heart_rate` | `{"samples": [{"at", "bpm"}]}` |
| `resting_heart_rate` | `{"bpm"}` |
| `hrv_rmssd` | `{"ms"}` |
| `vo2_max` | `{"ml_per_kg_min"}` |
| `steps` | `{"count"}` over the interval |
| `active_energy`, `total_energy` | `{"kcal"}` over the interval |
| `sleep` | `{"stages": [{"stage": "awake" \| "light" \| "deep" \| "rem" \| "sleeping" \| "out_of_bed" \| "unknown", "start_at", "end_at"}]}` |
| `exercise` | `{"exercise_type", "title", "distance_m", "active_kcal", "total_kcal", "elevation_gain_m", "max_speed_mps", "steps"}`; every field but `exercise_type` may be null. `exercise_type` is the store's own name in lower case (`running_treadmill`, `snowboarding`, `strength_training`, …) |

The Android app no longer reads `height`, `lean_mass`, `bone_mass`, `body_water_mass`, `active_energy` and `total_energy`, nor the energy of an activity:
no screen uses them, and Google Play wants a use for each kind of data. Records already sent stay; the iPhone app still sends height, lean mass and
active energy.

The route of an outdoor session is not stored yet (it needs a consent per session on
the phone).

## Coaching

### `coach_memory`

Notes that any AI coach reads first: goals, limitations, preferences, programming
principles, decisions with reasons. Editable by the user in the app and by the AI. They
are private to the user: a shared gym never exposes them.

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `user_id` | uuid | |
| `category` | enum | `goal`, `limitation`, `preference`, `principle`, `decision`, `other` |
| `basis` | enum | Where it comes from: `person` (they said it; default), `coach` (the assistant's decision), `to_confirm` (a guess to check with the person) |
| `title` | text | At most 120 characters |
| `body` | text | Plain text, at most 4000 characters |
| `updated_by` | enum | `user` \| `ai`, set by the server from the token |
| `created_at`, `updated_at`, `deleted_at` | instant | |

At most 200 notes per user: a memory that is not read is not a memory.

### `coach_comment`

`id`, `user_id`, `target_type` (`workout`; later `workout_set`, `routine`), `target_id`,
`body` (plain text, at most 4000 characters), `author` (`user` \| `ai` \| `coach`), `created_at`,
`updated_at`, `deleted_at`. Shown in the app next to the target.

## Sync

Every user-owned object the web app edits offline (workout, routine, folder, custom
exercise, gym, body measurement, user profile) is exchanged as one JSON document with
its own `id` and `updated_at`. The newest `updated_at` wins for the whole document;
a delete is a document with `deleted_at` set. The backend numbers every accepted
change with an increasing `seq`, which clients use as a cursor (`api.md`, "Sync").
Two devices editing the same routine or the same workout at the same time is rare for
one person; when it happens the older edit is lost and the routine's revisions keep
both versions.

## Backend-only tables

| Table | Purpose |
| --- | --- |
| `api_token` | Per-user tokens: `id`, `user_id`, `name`, `scope` (`read`, `read_write`), `actor` (`user` for the person's own devices, `ai` for an assistant: decides the `author` of what the token writes), `health` (whether an assistant may read health data, `mcp.md`), `coached` (whether it may work for the people its owner coaches), `hash`, `last_used_at`, `revoked_at` |
| `users` | People of the server. Among its columns, what their friends see (`api.md`, "Groups"): `friends_heart_rate` and `friends_routine_notes` (on at first), `friends_session_notes` (off at first) |
| `received_routines` | Routines sent by a friend that wait for an answer (`shared-routine.md`): `id`, `user_id`, `from_id`, `name`, `document`, `sent_at`. The row goes with the answer, or with either person |
| `change_log` | Every direct correction made through MCP (`mcp.md`): `id`, `user_id`, `at`, `actor`, `tool`, `kind` (`workout`, `gym`, `coach_note`), `doc_id`, `note`, `before` (the document as it was, for undo). Routine changes are kept as revisions instead |
| `oauth_client` | Assistants that asked to connect with a sign-in (`mcp.md`): `id`, `document` (its registration), `created_at`, `used_at` |
| `oauth_token` | Short-lived tokens of a connection: `hash`, `kind` (`access`, `refresh`), `connection` (an `api_token`), `user_id`, `client_id`, `expires_at`, `replaced_at` |
| `pairing` | Codes that connect a device: `user_id`, `code_hash`, `expires_at`; the row goes when the code is used (`api.md`, "Access") |
| `group` | `id`, `name`, `coach_id` (a user), `created_at` (`api.md`, "Groups") |
| `membership` | `group_id`, `user_id`, `friends`: whether the user shares as a friend with that group |
| `invitations` | `id`, `secret`, `created_by`, `gym_id`, `group_id`, `max_people`, `used`, `created_at`, `expires_at`, `closed_at` (`api.md`, "Invitations") |
| `invitation_arrivals` | Who came in: `invitation_id`, `user_id`, `arrived_at`, `gym_added`, `group_added` (what it gave them), `key_hash` (the page that accepted), `removed_at` |
| `gym_people` | Who sees a gym without a group: `gym_id`, `user_id`, `added_at` |
| `coaching` | Consent of a user to a coach: `user_id`, `coach_id`, `accepted_at`, `invited` (accepted by invitation, needs no group) |
| `coach_invitations` | Open invitations: `code_hash`, `user_id` (the coach), `expires_at`; the row goes when one is accepted (`api.md`, "Groups") |
| `copy` | A profile on another server that gets copies: `user_id`, `token` (a key to that profile), `name`, `since_seq`, `done_seq`, `copied_at`, `problem` |
| `assistant_people` | The assistant inside the app (`assistant.md`), per person: `user_id`, `enabled` (empty: on for the administrator only), `agreed_at`, `health` |
| `assistant_messages` | Its conversation: `n`, `user_id`, `id`, `at`, `role`, `text`, `pictures` (how many came with it), `gym_id` (the gym a question is about), `done` (proposals, notes and feedback made), `problem`; `sent`, `api`, `tokens` and `key` say what the model still gets of it |
| `assistant_pictures` | Pictures the model may still need, at most 24 hours: `user_id`, `message_id`, `n`, `at`, `jpeg` |
| `feedback` | What people said about the app: `id`, `user_id`, `at`, `kind` (`problem`, `idea`), `text`, `version`, `status` (`draft`, `sent`, `dismissed`, `done`) |
| `workout_changes` | Changes to a workout written in the chat: `id`, `user_id`, `at`, `workout_id`, `change`, `status` (`pending`, `approved`, `dismissed`), `outside` (written through MCP). The app applies them |
| `workouts_in_progress` | Copy of the workout in progress of a person with a connected assistant: `user_id`, `at`, `workout` (`api.md`) |
| `gym_changes` | Changes to a gym written in the chat: `id`, `user_id`, `at`, `gym_id` (empty for a new one), `change`, `status` (`pending`, `approved`, `dismissed`) |
| `assistant_usage` | `user_id`, `month` (UTC), `micro_usd`: millionths of USD used by a person |
| `assistant_spending` | `month`, `micro_usd`: the same for the whole server. It does not shrink when a person is deleted |
| `idempotency_key` | `key`, `token_id`, `response`, `expires_at` |

## Import from another app (one-off)

Workout history kept in another tracking app can be imported once, from its export or
its API. The importer writes ordinary workout documents (`api.md`) with
`source = import`:

- Exercises are mapped to the catalog by hand or by name; mapped ones get the built-in
  id above, unmatched ones become custom exercises. Several source exercises may map to
  one catalog exercise (for example a bodyweight and a weighted variant, where
  `load_kg` is the added load).
- Loads are kept as the user logged them, with `load_mode = total` unless the source
  says otherwise; a logged load of 0 becomes null.
- Workout, workout-exercise and set ids are UUIDv5 values derived from the source
  record's ids (for a file export without ids: from the user, the start time and the
  title), so running the import again does not duplicate them. The source ids
  themselves are not stored. The file import of `api.md` also leaves alone any workout
  the user already has with the same start, to the minute.
- Data the model has no field for is dropped. Data loss is accepted.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First draft |
| 0.2 | `routine_proposal.user_id` added (a proposal for a new routine has no routine to take the owner from) |
| 0.3 | `wrist` sensor configuration and `left_wrist` / `right_wrist` roles (watch as a sensor) |
| 0.4 | Built-in exercise id namespace fixed; one-off import rules generalised (manual mapping, loads as logged, deterministic ids); workout `source` for imports is now the brand-neutral `import` |
| 0.5 | Equipment belongs to a gym that can be shared by the users of an installation; `default_gym_id` and `ai_can_apply` on the user; token `scope` and `actor`; document sync with a server `seq` |
| 0.6 | Health records copied from the phone's health store |
| 0.7 | Cardio session (treadmill) |
| 0.8 | `change_log` replaces the planned `ai_change_log` |
| 0.9 | Routine content: warm-up sets without a load, warm-up rest, supersets done round by round |
| 0.10 | Sets logged per side: `reps` holds the lower of `reps_left` and `reps_right` |
| 0.11 | Heart rate of a workout (`heart_rate`); `cardio_session_id` on a set; `hr_target` on a cardio session |
| 0.12 | Workout `feedback`; coach memory and comments: categories, limits, only workouts can be commented for now |
| 0.13 | `reps_counted` on a set |
| 0.14 | `figure_style` on the profile |
| 0.15 | `max_speed_mps` on an activity of the health store |
| 0.16 | `pushes` on a set; `reps_counted` removed |
| 0.17 | `started_at` of a set recorded by the treadmill |
| 0.18 | `category` of the user's own exercises |
| 0.19 | The last warm-up set is rested like a working set |
| 0.20 | `started_at` of a set held for a time |
| 0.21 | `role` of a user; backend table `pairing` |
| 0.22 | `group_ids` of a shared gym; backend tables `group`, `membership` and `coaching`; author `coach` |
| 0.23 | Backend table `copy` |
| 0.24 | `figure_model` on the profile |
| 0.25 | Rest between the exercises of a superset; the last warm-up of a superset has its longest rest |
| 0.26 | Cardio sessions of bikes, ellipticals, rowers and climbers: cadence, power, resistance |
| 0.27 | `api_token.health`; `oauth_client` and `oauth_token` for assistants that connect with a sign-in |
| 0.28 | Backend tables of the assistant inside the app |
| 0.29 | Backend tables `assistant_pictures` and `feedback` |
| 0.30 | `others_can_edit` of a shared gym |
| 0.31 | `once` in the routine content |
| 0.32 | Backend table `gym_code` |
| 0.33 | `gym_id` of the messages of the assistant |
| 0.34 | Backend table `gym_changes` |
| 0.35 | `owner` of a `gym_code`; a gym can pass to another owner |
| 0.36 | Backend table `workout_changes`; `workout` of the messages of the assistant |
| 0.37 | Backend table `workouts_in_progress`; `outside` in `workout_changes` |
| 0.38 | `pauses` of a workout |
| 0.39 | `session_notes` of a workout exercise |
| 0.40 | `weekdays` in the routine content; which routine is next |
| 0.41 | `received` of a routine; `estimated` in the routine content; `send_to` of a proposal; backend table `received_routines` |
| 0.42 | `invited` in the backend table `coaching`; table `coach_invitations` |
| 0.43 | `push_speed` on the user; a new person starts with gym machines also without a server |
| 0.44 | `animation_gears`: the version shown is chosen on each exercise |
| 0.45 | `api_token.coached` |
| 0.46 | `duration_left_s` and `duration_right_s` on a set held on each side; `unilateral` in the catalog |
| 0.47 | `increase_kg` in the routine content |
| 0.48 | Without `default_gym_id` only a gym of one's own can be in use |
| 0.49 | Backend tables `invitations`, `invitation_arrivals` and `gym_people` |
| 0.50 | `reps_prefilled` on a workout set; `planned` on sets that come with an approved change |
