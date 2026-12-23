# 0018. Heart rate during workouts, and a treadmill that records itself

Date: 2026-12-23 · Status: Accepted, amended by [0021](0021-one-press-for-belt-and-recording.md)

## Context

Heart rate should be kept for every workout, to see the effort of the exercises, how
fast it falls in the rests and whether fitness improves over the months. A treadmill
session should need nothing more than a confirmation at the end, and the treadmill
should be able to hold the heart rate in a range. The treadmill it was tried on accepts
start, stop and incline over the fitness machine service, and never a speed.

Ways to get the heart rate of a lifting workout that were considered:

| Option | Why not, or why |
| --- | --- |
| The phone's health store only | No code on the watch, but outside the watch maker's own workouts it holds one value every several minutes. Kept as the fallback |
| Phone connected to the watch as to a strap (ADR 0014) | A second app to start on the watch, and whatever is measured out of range is lost |
| **The workout app on the watch measures and sends** | Already running and connected during a workout (ADR 0017), with a queue that survives a lost link |

## Decision

- **The watch app measures while a workout is in progress**, averages 5 seconds into one
  sample, keeps the samples on its storage until the web app confirms them, and sends
  them once a minute (`watch-protocol.md`). They are part of the workout document
  (`data-model.md`), so they are synced, edited and deleted with it.
- **The phone is the centre for the treadmill.** It reads speed, incline and distance,
  takes the heart rate from the best source it has (the watch in a workout, a standard
  strap, the machine itself) and writes one cardio session.
- **Recording starts and ends with the belt**; the user only saves or discards. When the
  treadmill was opened from a set of the workout, saving also fills in and ticks that set.
- **The heart rate range is held with the incline only** (`treadmill.md`). The speed
  always stays with the person on the belt. The controller is a small rule table, slow
  on purpose, never raises without a fresh heart rate, never passes the maximum the user
  set, and gives way at once to a change made on the console.
- The backend computes every heart rate statistic (`stats.md`).

## Consequences

- The optical sensor stays on during the workout: it costs battery on the watch.
- A wrist sensor lags and is less reliable while gripping a bar; peaks of short sets are
  indicative. Trends over weeks matter more than single values.
- Workout documents grow by about 10 kB per hour of heart rate.
- This is a training aid, not a medical device or a safety system: the treadmill's own
  safety key stays in use.
