# Counting reps on the wrist

Contract version: **0.2**

How the watch counts the reps of a set (ADR 0019). Implemented twice, with the same
results: Python (`tools/src/lifttracker_tools/rep_counter.py`, the reference) and Kotlin
(`android/core`, `reps/RepCounter.kt`, used by the watch). It is separate from
`algorithm.md`, which measures velocity with a sensor on the implement.

A set is a movement that repeats. The method looks for the chain of peaks whose cycles
look most alike and keep the same tempo. It does not know the exercise, the wrist or how
the watch is worn. That needs three or four cycles, so shorter sets are found another way:
the watch **learns the movement** of an exercise from its longer sets and looks for it.

## Input

Acceleration with gravity (m/s²) and angular velocity (rad/s) on the watch's axes, at
50 Hz or more, in time order. Samples are averaged in bins of 1/25 s aligned to time
zero (`floor(t · 25)`); a bin is used once a later one starts. Empty bins are filled by
linear interpolation when the distance between two bins is at most `max_gap_s`; a longer
gap clears the buffer. The buffer holds the last `max_buffer_s` seconds. A sample older
than the current bin is ignored.

A count can be asked at any time and works on the buffer as it is.

## Steps

1. **Smooth.** Two centred moving averages of `smooth_samples`; the first and last rows
   are repeated beyond the ends. Features = the smoothed axes, gyroscope multiplied by
   `gyro_weight`.
2. **Peaks.** On each smoothed axis, highs and lows separated by a movement larger than
   `min_swing` (one value per sensor). Highs and lows are two candidate lists, so there
   are twelve.
3. **Chain.** For each list, a cycle is a pair of peaks between `min_cycle_s` and
   `max_cycle_s` apart, resampled to `cycle_points` points from its first peak, last one
   excluded, on all six features, minus the mean of each. A chain joins cycles end to
   start. Every join adds
   `1 − |a − b|² / (|a|² + |b|²) − similarity_min − tempo_weight · |ln(length ratio)|`
   and is not allowed beyond `max_tempo_change`. The best chain is the one with the
   largest sum (dynamic programming) among those that end in the last `max_age_s`. A
   chain has at least three peaks.
4. **Trust.** No count when the best sum is below `min_score`.
5. **Ends.** For each chain within `vote_min` of the best: between two peaks the lowest
   point cuts the cycle in two half movements. The median of the halves down and of
   those up is the typical rep. A half at either end farther than `drop_distance` from
   it is dropped (never below two). Then one half is looked for before the first and
   after the last: walking away from the set for at most `add_span` of the median cycle,
   it ends where the axis first gets within `edge` of the median swing from its extreme
   there. It is added when it lasts at least 3 samples, moves at least `add_swing` of the median swing and is closer than `add_distance`. Distance =
   root mean square difference on `half_points` points, divided by the root mean square
   of the typical rep around its mean.
6. **Vote.** Each chain that overlaps the best one for more than `vote_overlap` of the
   best one's length votes for half its half movements, with weight = its sum divided by
   the best sum. An odd number splits the vote between the two nearest numbers. Most
   votes win, the larger number on a tie. A result below 2 is no count.

Start and end of the set are those of the best chain after step 5.

## Learned movements

One to four reps do not repeat enough to stand out from a setup. A movement seen before
does.

**Learning.** A count of at least `shape_min_reps` also gives a *shape*, from the bout of
step 6 with the highest sum among those with exactly two half movements per rep counted
(none: no shape). Each rep, from its first cut to the first cut of the next, is resampled
to `shape_points` features, both ends included, with its angular velocity multiplied by
its length over the median length. The shape is the median rep, point by point, and the
median length.

**Finding.** In the last `shape_window_s`, from every second row of that window, a rep is
tried at each `shape_stretch` of the learned length (none shorter than 8 samples, or that
ends in the last two rows). It is resampled like the shape, its angular velocity
multiplied by the stretch, and compared:

- distance² = (M + `shape_posture_weight` · P) / (S + `shape_floor`), with M the mean square
  difference once the mean of each axis is removed, P the sum of the squared mean differences
  of the three acceleration axes, S the mean square of the shape around its mean;
- gain = `1 − distance / shape_distance − shape_tempo_weight · |ln(stretch)|`; a rep needs
  a gain above zero.

Reps are chained when one starts at most `shape_pause_s` after the end of the one before.
The chain with the largest sum of gains wins, over all the shapes of the exercise. Its
score is `shape_score` times the sum.

**Choosing.** The count by alike cycles is kept when nothing is found this way, when it has
at least `shape_below` reps, or when it has at least two reps more than this one. Otherwise
the learned movement decides.

## Parameters

| Name | Value |
| --- | --- |
| Rate, `max_buffer_s`, `max_gap_s` | 25 Hz, 120 s, 0.5 s |
| `smooth_samples` | 5 |
| `gyro_weight` | 1.2 |
| `min_swing` | 0.8 m/s², 0.6 rad/s |
| `min_cycle_s`, `max_cycle_s` | 0.6 s, 8 s |
| `cycle_points`, `half_points` | 16, 8 |
| `similarity_min`, `tempo_weight`, `max_tempo_change` | 0.45, 0.5, 0.8 |
| `max_age_s` | 30 s |
| `min_score` | 0.8 |
| `drop_distance`, `add_distance`, `add_span`, `add_swing`, `edge` | 2.0, 1.4, 0.9, 0.5, 0.1 |
| `vote_min`, `vote_overlap` | 0.8, 0.5 |
| `shape_min_reps`, `shape_below` | 5, 7 |
| `shape_points`, `shape_window_s`, `shape_pause_s` | 16, 60 s, 4 s |
| `shape_stretch` | 0.5, 0.6, 0.72, 0.85, 1, 1.18, 1.4, 1.7, 2 |
| `shape_distance`, `shape_floor`, `shape_posture_weight` | 0.75, 1.0, 0.25 |
| `shape_tempo_weight`, `shape_score` | 0.3, 0.5 |

## Use on the watch

- The watch samples while the snapshot (`watch-protocol.md`) holds a workout and its set
  to do has `count` true, and asks for a count every 2 s.
- The buffer is cleared when the set to do changes.
- The first count of a set becomes the proposal. A later one replaces it when the two
  overlap in time, or when its score is at least half that of the proposal: a walk
  during the rest does not replace a good set. A learned movement of two or more reps that
  starts at least 20 s after the end of the proposal always replaces it: the exercise was
  done again.
- **Learning.** A set confirmed with exactly the reps proposed teaches its shape, if it has
  one and the count was not halved. The watch keeps the last three shapes of each exercise,
  by name, for the last 100 exercises learned. They are average movements, not recordings, and stay
  on the watch.
- A single rep found where four or more are due needs a score of 0.15: it is more often a
  movement of the setup.
- **Each side.** For a set logged per side (`each_side`), a wrist may see both sides in
  one go. A count above 1.5 times the reps filled in is halved, half a rep rounded up.
- The proposal fills in the reps of the set to do. Once the person turns the reps by
  hand, proposals no longer change that set.

## Accuracy

Measured with `tools` (`rep_evaluation.py`) on public recordings, from the end of the
exercise before (at most 45 s) to 3 s after the set, as if the set were confirmed then.
"Kept aside" are people whose recordings were not used to choose the parameters.

| Recordings | Sensor | Sets | Counted | Exact | Within 1 |
| --- | --- | --- | --- | --- | --- |
| MM-Fit, kept aside | Watch, either wrist | 708 | 99 % | 76 % | 98 % |
| RecoFit, kept aside | Forearm | 480 | 98 % | 66 % | 89 % |
| Barbell lifts of 5 or 10 reps, all | Wrist | 78 | 99 % | 74 % | 91 % |

- Exact and within 1 are shares of the counted sets. In 4 % of 295 rests something was
  counted.
- The number of reps of the barbell recordings is the planned one, not a count.
- Left out: exercises where a rep of the recording is not a cycle of that wrist
  (alternating curls, twists, punches, sets that span both arms).
- None of these is the watch or the training the app is used for. The share on one's own
  sets comes from `reps_counted` (`data-model.md`).

Short sets: longer sets counted right, cut to their first reps, with what came before and
after them, and the movement learned from up to three other sets of the same person, wrist
and exercise (`--short`). 0 reps is the setup and rest alone: exact means nothing counted.

| Reps | MM-Fit, watch, 152 sets: 0.1 | Learned | Within 1 | RecoFit, forearm, 81 sets: 0.1 | Learned | Within 1 |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 98 % | 87 % | 97 % | 94 % | 83 % | 94 % |
| 1 | 0 % | 88 % | 99 % | 0 % | 59 % | 94 % |
| 2 | 0 % | 88 % | 99 % | 0 % | 59 % | 73 % |
| 3 | 55 % | 89 % | 99 % | 58 % | 77 % | 86 % |
| 4 | 73 % | 89 % | 98 % | 75 % | 80 % | 96 % |

- Here nothing counted is a miss, not left out. The cut sets are lighter and quicker than a
  heavy single, the movement is learned the same day, and the values were chosen on these
  recordings: expect less in training.
- What is wrongly counted in the setup is nearly always one rep, and the set that follows
  replaces it. The rules in "Use on the watch" are not part of this measure.
Sources: [RecoFit](https://github.com/microsoft/Exercise-Recognition-from-Wearable-Sensors)
(CDLA-Permissive-2.0; Morris et al., CHI 2014), MM-Fit (Strömbäck et al., IMWUT 2020),
[barbell exercises](https://github.com/daveebbelaar/tracking-barbell-exercises). Only
the first is redistributed, as a few samples.

## Golden tests

`tools/samples/rep-counting/` holds a few short RecoFit clips and `expected.json`, written
by the Python implementation. Both implementations must give the same reps, the same
start and end within 1e-6 s and the same score within 1e-6 relative. `short.json` does the
same for the first reps of some clips, with the movement learned from the whole clip.

## Change log

| Version | Change |
| --- | --- |
| 0.2 | Learned movements: sets of 1 to 4 reps |
| 0.1 | First version |
