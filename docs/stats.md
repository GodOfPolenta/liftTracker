# Statistics, records and session timing

Version 0.2. The rules behind every aggregate the backend computes
(`backend/src/lifttracker_backend/stats.py`). The web app (`api.md`, "Statistics") and
the assistant (`mcp.md`, `get_stats`) read the same numbers from there, so a record or
a weekly total is never computed in two places.

## Which sets count

A set counts when it is `completed` and its `set_type` is not `warmup`. Drop sets and
sets to failure count. Planned sets that were not done never count.

- **Reps** are `reps`; for a set logged per side, the lower of `reps_left` and
  `reps_right`.
- **Volume** of a set is `load_kg × reps`, doubled when `load_mode` is `per_hand` or
  `per_side` (the bar of a `per_side` load is unknown and left out). A set without a
  load has no volume. A set logged per side has done `reps_left + reps_right` reps, each
  with one hand's load: its volume is `load_kg × (reps_left + reps_right)`, and a
  `per_hand` load is not doubled.
- **Estimated 1RM** (e1RM) uses Epley, `load_kg × (1 + reps / 30)`, on sets of 1 to 12
  reps with a load; a single rep is its own load. `load_kg` is taken as logged, so a
  per-hand load gives a per-hand e1RM.

## Records

Per exercise, over the whole history, in the order the workouts started:

| Kind | Value |
| --- | --- |
| `max_load` | Heaviest `load_kg` moved for at least one rep |
| `e1rm` | Best estimated 1RM of a set |
| `set_volume` | Best volume of one set |
| `session_volume` | Best total volume of the exercise in one workout |
| `reps_at_load` | Most reps at each `load_kg` |

A record falls only when the new value is strictly greater. Every time it falls an
event is kept with the `value`, the `previous` one, the workout and its start. The first
time an exercise is done its values are stored with `previous = null`; they are a
baseline, not shown as records. Editing or deleting a workout recomputes everything,
because nothing is stored.

## Where the time went

From the `ended_at` of each completed set (and `started_at`, when the logger knows
it), in the order the sets ended:

- the gap before a set is **rest** when the previous set belongs to the same exercise
  entry, **changeover** when it belongs to another one (it includes moving, loading and
  setting up), and **start** for the first set (time since the workout started);
- rest is compared with the `rest_planned_s` of the previous set; the part above the
  plan adds up in `rest_over_planned_s`;
- per workout: total and median rest, total and median changeover, time before the
  first and after the last set, the five longest gaps, and the totals per exercise.

Workouts without set times (imports, old data) have `timing = null`.

## Periods

Totals per calendar week (starting on Monday) or month, in the workout's own
`time_zone`: workouts, duration, counted sets, reps, volume, and **sets per muscle**,
where a counted set adds 1 to each primary muscle of its exercise and 0.5 to each
secondary one.

## Later

Velocity records and load-velocity profiles (with sensor data), adherence to a
program, body measurements.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version: counted sets, records, session timing, periods |
