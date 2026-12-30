# Health summary

Version 0.3. How the backend turns the health records copied from the phone
(`data-model.md`, "Health records") into something a person or an assistant can use:
one row per day, trends against the user's own normal, heart rate per workout. The rules
live here and in `backend/src/lifttracker_backend/health_summary.py`; the web app
(`api.md`) and the assistant (`mcp.md`, `get_health_summary`) read the same numbers.

Raw records stay untouched and available. Nothing here is stored: it is computed on
request, so a record that arrives late corrects the past.

## Principles

- **No readiness score.** One number made of sleep, pulse and steps looks precise and is
  not. The summary gives the facts and says when one differs from the user's normal.
- **One day decides nothing.** Trends use averages of 7 days, compared with the 28 days
  before them.
- **Missing is not zero.** A day without data is `null`, and what never arrives is
  listed, so nobody reads "no sleep data" as "no sleep".
- **Sleep, resting heart rate and HRV are optional.** They need a watch worn at night,
  which not everybody wants. When they arrive they are used; when they do not, they stay
  `null`, are not listed as missing, and neither the app nor the assistant asks for them.
- **Energy is left out.** Records of energy are kept, but wrist and step based estimates
  for the same activity differ by several times; they are not used for any conclusion.

## Days

The day of a record is the local date written in it (its own UTC offset), so it stays
right after a trip. The current day is `partial`.

| Field | Rule |
| --- | --- |
| `steps` | Several apps count the same steps, so sources are never added up: each source's records are summed and the highest total wins |
| `sleep` | Belongs to the day of waking up. Of several sources the one with the longest sleep wins; its records are merged so that overlaps count once. `asleep_min` leaves out `awake` and `out_of_bed` stages; without stages it is the length of the record. `started_at` and `ended_at` are those of the longest record |
| `resting_hr_bpm`, `hrv_ms` | Average of the day's readings |
| `body_mass_kg`, `body_fat_percent` | First reading of the day, including the ones typed into the app |
| `workouts`, `workout_min` | Logged workouts and cardio sessions that started that day, in the UTC offset of the newest health record (UTC without any). A cardio session that belongs to a workout (`docs/stats.md`) is counted with it, not again |

## Trends

For steps, minutes asleep, resting heart rate and HRV: `last_7` is the average of the
last 7 calendar days, with data on at least 4 of them (for steps they end yesterday), and
`baseline` that of the 28 days before, with data on at least 14. `state` is `below`, `usual` or `above`, where usual is within
half a standard deviation of the baseline days; `unknown` when there are too few days.

Body mass: `latest_kg`, `average_7d_kg` and `change_kg_per_week`, the slope of a straight line
through the first readings of the last 28 days. It needs at least 4 days with a reading
that span at least 14 days, otherwise it is `null`.

## Workouts

For every logged workout, and every cardio session that belongs to none, with a start and
an end, the heart rate samples of the health store that fall inside it:

- samples outside the workout are cut off, because some apps keep recording afterwards, and so is the time in its
  `pauses`, which is not in `duration_min` either;
- samples are averaged per minute; `avg_bpm` is the average of the minutes and `max_bpm`
  the highest minute, so that one wrong reading does not become the maximum;
- `coverage` is the share of the workout's minutes that have a sample. Below 0.5
  `avg_bpm` and `max_bpm` are `null`: too little was recorded;
- of several sources, the one covering most minutes is used.

A device's activity that overlaps a logged workout for at least half of the shorter of
the two is the same session: it is not repeated, and its distance is given as
`distance_m`. The others are listed under `activities` (walks, winter sports). When two
activities overlap in the same way only one is kept, preferring one with a distance.
Snow sports (`snowboarding`, `skiing`, `snowshoeing`) are never taken for a logged
workout, so a workout left open by mistake cannot hide a day on the snow.

## Activities

A day on the snow is recorded by the watch's own app and read from the health store; it
is not a workout of this app. Each activity has:

- `duration_min`, `distance_m`, `elevation_gain_m`, `max_speed_mps`: what the device
  wrote, `null` when it did not. On the snow the duration holds lifts and breaks, and the
  distance may hold the lifts. The maximum speed is the device's own and can hold a GPS
  error;
- `heart_rate`: as for a workout, over the whole activity;
- `loads_legs`: true for `snowboarding`, `skiing`, `snowshoeing`, `hiking`: activities
  long and hard enough on the legs to matter for a leg workout nearby.

For those the assistant also gets, in `get_coach_context`, `leg_workouts`: the workouts
with leg sets within 72 hours before the start or after the end, each with `hours`
(negative before, positive after, to the start of the workout) and `leg_sets` (completed
working sets whose primary muscles are quadriceps, hamstrings, glutes, calves, adductors
or abductors). How the assistant uses them:

- studies on recreational and mountain skiers found the legs a little weaker (roughly
  5 to 10 %) for about a day afterwards; there is little on snowboarding. So by
  default no heavy leg workout the day before or the day after, moved rather than
  cancelled;
- a lower result in `leg_workouts` right after such a day is not a stall, and is no
  reason to lower the loads of the routine;
- after a few such days the person's own results count more than this default.

Single runs, vertical drop and the route are not read: they need the GPS route, which
the health store hands over only with a separate consent.

## Data quality

`missing` lists the types worth having that never arrived (`body_mass`, `heart_rate`,
`steps`); `stale` those
whose latest record is older than 3 days (14 for body mass). A body mass typed into the app counts as arrived. Not every phone or watch
shares every type.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version |
| 0.2 | Sleep, resting heart rate and HRV are optional and never listed as missing or stale; activities with heart rate, maximum speed and `loads_legs`; snow sports never merged with a workout |
| 0.3 | A cardio session that belongs to a workout is not counted a second time |
