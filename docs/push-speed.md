# Speed of the pushes, from the wrist

Contract version: **0.4**

How the watch measures how fast the bar goes up in a barbell set (ADR 0020). Implemented
three times, with the same results: Python (`tools/src/lifttracker_tools/push_speed.py`, the
reference), Kotlin (`android/core`, `push/PushMeter.kt`, used by the Wear OS watch) and Swift (`ios/Core`,
`Push/PushMeter.swift`, used by the Apple Watch). It is separate
from `algorithm.md`, which measures with a sensor on the implement.

It is a trial. Nothing is shown or asked during the workout, no set depends on it, and it is
made to be taken out again (see the end). It goes on only for the people who had it before: someone new starts with
`push_speed` false in their profile (`data-model.md`) and nothing is measured.

## When

- For the exercises the web app marks with `speed` (`watch-protocol.md`): squat, bench press and
  overhead press with a barbell. There the hands stay on the bar, so the wrist moves with it.
- When the set is confirmed on the watch, with the reps confirmed. It needs at least
  `min_reps`. A set confirmed on the phone, or undone and confirmed again,
  has no speed.
- Knowing how many reps were done is what makes it work: the pushes are chosen, not counted.

## Input

Acceleration with gravity (m/s²) on the watch's axes, at 50 Hz, in time order. Which way the axes point does not matter,
nor their sign: only lengths and distances are used. Core Motion gives g, turned into m/s² with 9.80665. Samples are
averaged in bins of 1/25 s aligned to time zero (`floor(t · 25)`); a bin is used once a later one
starts. Empty bins are filled by linear interpolation when the distance between two bins is at
most `max_gap_s`; a longer gap clears the buffer. The buffer holds the last `max_buffer_s`
seconds and is cleared when a set is confirmed. A sample older than the current bin is ignored.

A moving average is centred, and the first and last value are repeated beyond the ends.

## Steps

1. **Vertical speed.** The length of the acceleration vector, averaged over `smooth_samples`,
   minus its median (gravity), limited to ±`max_acceleration`, is summed over time. From the
   result its own moving average over `baseline_samples`, taken twice, is subtracted: this
   removes the drift. No posture of the wrist is needed.
2. **Rises.** Every stretch of speed above zero. Its ends are cut where, going out from the
   peak, the speed first is not above `edge` of the peak. It is kept when the speed summed over
   time (the stroke) is above `min_stroke` and the peak above `min_peak`.
3. **Choice.** Of every run of as many consecutive rises as there are reps, the cost is:
   - standard deviation of the strokes / their mean, plus
   - `tempo_weight` × standard deviation of the times between starts / their mean, plus
   - `age_weight` × seconds from the end of the last one to now, plus
   - `short_weight` × how far the mean stroke is below `short_stroke`, as a share of it, plus
   - `posture_weight` × how much the posture of the wrist differs between reps: the mean
     distance (m/s²) from the median posture, `posture_offset` rows before the starts and after
     the ends, averaged over the two. Posture = the acceleration after three moving averages over
     `posture_samples`.

   A run with two starts more than `max_start_gap_s` apart is left out. The run with the lowest
   cost is taken when it is below `max_cost`, otherwise **nothing is stored**: taking the bar
   off the rack or putting it back must not pass for a rep.
4. **Result.** For each push its start, duration and stroke. Mean speed = stroke / duration.

Standard deviations are those of the whole population.

| Parameter | Value | Parameter | Value |
| --- | --- | --- | --- |
| `max_buffer_s` | 180 | `max_start_gap_s` | 14 |
| `max_gap_s` | 0.5 | `posture_samples` | 9 |
| `min_reps` | 3 | `posture_offset` | 5 |
| `smooth_samples` | 3 | `tempo_weight` | 0.5 |
| `max_acceleration` | 5 m/s² | `age_weight` | 0.003 per s |
| `baseline_samples` | 101 | `short_stroke` | 0.25 m |
| `min_stroke` | 0.08 m | `short_weight` | 0.5 |
| `min_peak` | 0.18 m/s | `posture_weight` | 0.25 per m/s² |
| `edge` | 0.1 | `max_cost` | 0.7 |

## Slowdown

Worked out when shown, never stored: `1 − last / fastest`, of the mean speeds, never below 0. When
the bar is racked straight after the last rep the two movements join and that push may be cut
short; the first one can hold the unrack and look faster and longer. So the first and the last push are left out
when their stroke is below 80 % or above 125 % of the median stroke of the set. The ones between always count: there a
short stroke is a very slow push, of which part is taken for drift.

The finished workout shows it for warm-ups too. When the last push is left out no slowdown is shown, because it would be
that of an earlier rep. In a working set it stands out from 30 % on: a choice to be read at a glance, not a limit found in data.
Two sets of ours must differ by about 17 points to be told apart, and a set with the empty bar once read 44 %.

## What is known about it

- There was no reference device: how far the speeds are from the true ones is **unknown**. The
  comparison between pushes of the same set and exercise is the part to look at.
- On 42 public barbell sets recorded on a watch it gives a result for 26 of 27 heavy sets of
  five and 7 of 15 lighter sets of ten; many of those clips begin with the first rep. Heavy sets come out
  slower than lighter ones.
- The values were chosen on the same recordings.
- Speed says something about effort only when every rep is pushed as fast as possible.
- The accelerometer is on only while one of these sets is due. Battery use was not measured.
- On the Apple Watch it was never tried on a wrist: only the recorded clips above say that the calculation is the same.

## Taking it out

Everything hangs on one flag and one field: `speed` in the snapshot (false when the profile's `push_speed` is), and `pushes` in the `done` event and
on the set. Remove them, `PushMeter`, `WorkoutMotion`, `WatchMotionSensing` with what uses it, the line in the finished workout, this document, the
Python reference and its samples. Workouts already stored stay valid: an unknown field is ignored.

## Checks

`tools/samples/push-speed/` holds public clips and what the reference finds in them; the Kotlin and Swift tests read
the same files. Tolerance: 1e-6 on every number.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version. Takes the place of the rep counting (`rep-counting.md`, removed) |
| 0.2 | `min_stroke` from 0.15 to 0.08 m and `max_cost` from 0.6 to 0.7: heavy bench press sets racked straight after the last rep gave nothing. Only the first and the last push can be left out of the slowdown |
| 0.3 | Also on the Apple Watch, same rules |
| 0.4 | Off for new people |
