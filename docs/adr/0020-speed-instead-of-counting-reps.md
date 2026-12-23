# 0020. Speed of the pushes instead of counting reps

Date: 2026-12-23 · Status: Accepted · Supersedes: 0019

## Context

The watch counted reps and filled them in (ADR 0019). In the first real workout, with slow and
uneven reps, no count was right. A better method exists, but it would still have to be checked
at every set, while nearly every set goes as planned: confirming the planned number is one tap,
and changing it is needed only when a set goes differently. A count that must be checked saves
nothing.

The same signal holds something the person cannot tell: how fast the bar goes up, and
how much it slows down within a set, which in the literature goes with the effort left.

| Option | Why not, or why |
| --- | --- |
| Keep improving the count | Never always right, so always to be checked |
| Hide the count, keep the code | Code that nobody uses |
| Speed for every exercise | On the wrist it means something only when the hands stay on a bar that goes straight up |
| **Remove the count, measure speed in silence for three lifts** | Nothing to look at or correct; if it proves useless it goes away |

## Decision

- The watch shows the planned reps and one tap confirms. It proposes, counts and learns nothing.
- For squat, bench press and overhead press with a barbell it measures every push when the set is
  confirmed (`push-speed.md`). It uses the confirmed reps to find them, and stores nothing
  when they are not clear.
- The speed is shown in the finished workout only, never during it.
- It is a **trial**: after three or four weeks it is compared with the reps in reserve noted for the
  same sets. If they do not agree, it is removed.

## Consequences

- The accelerometer is on only while one of those sets is due; the gyroscope only in test mode.
- `reps_counted` leaves the data model. `origin` and `sensor_config` stay for the
  sensors on the bar.
- Absolute speeds are not to be compared with those of other devices.
