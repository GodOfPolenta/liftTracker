# Rep, set and velocity algorithm

Contract version: **0.2** (draft) · Algorithm version: `0.1`

This document specifies how raw IMU samples become reps, velocity metrics and sets.
It is implemented twice: in Python (`tools/`, reference, tuning and plots) and in
Kotlin (`android/core`, used by the app). Both must give the same results on the same
recordings (ADR 0008). Default parameter values are first guesses, to be tuned on real
recordings; every value lives in one parameter table shared by both implementations.

## Rules for implementations

- **Streaming.** Every stage consumes samples one at a time, in time order, and keeps
  only bounded state. A stage may hold a bounded buffer and emit its output later
  (e.g. at the end of a rep), but never looks at the whole recording.
- **Double precision** everywhere; no single-precision intermediates.
- **No hidden library behaviour.** Filters are written out explicitly as specified here
  (no `scipy.signal.filtfilt`, no library quaternion helpers with different conventions).
- **Deterministic.** Same input, same output; no wall-clock time, no randomness.
- **Observable.** Each stage can output its intermediate signals, so golden tests can
  compare stage by stage.

## Pipeline

```text
packets ─> 1 decode ─> 2 time mapping ─> 3 orientation ─> 4 vertical acceleration
        ─> 5 stillness ─> 6 velocity & position ─> 7 phase & rep segmentation
        ─> 8 rep validation & metrics ─> 9 set state machine ─> 10 multi-sensor
```

Stages 1–8 run independently for each sensor; stage 10 combines them.

### 1. Decode

- Parse packets (`ble-protocol.md`), unwrap `t_us` to 64 bits, count lost samples from
  `first_sample_index`.
- Convert to SI: `a = raw · g0 · range_g / 32768` (m/s²) with `g0 = 9.80665`, and
  `ω = raw · (range_dps / 32768) · π / 180` (rad/s).
- A gap of lost samples longer than `max_gap_s` (0.1 s) resets stages 3–7 for that
  sensor (the current rep is discarded, the set state machine is told).

### 2. Time mapping

Map each sample's sensor time to the phone's monotonic time using the offset and drift
estimated as in `ble-protocol.md` ("Time synchronisation"). All later stages use phone
time in seconds (double). `dt` is the difference between consecutive mapped
timestamps, never the nominal period.

### 3. Orientation

Madgwick filter, IMU-only (6 degrees of freedom), quaternion `q` from sensor frame to
world frame (world Z up).

- **Initialisation:** when the first still period is found (stage 5 criteria on raw
  data), set `q` so that the averaged accelerometer vector points to world +Z. Yaw is
  arbitrary (no magnetometer) and does not matter for vertical motion.
- **Update:** standard Madgwick gradient-descent step with gain `beta`.
- **Adaptive gain:** `beta = beta_still` (0.1) when `| |a| − g0 | < acc_trust_band`
  (0.5 m/s²), otherwise `beta_moving` (0.01), so fast lifts do not tilt the estimate.

### 4. Vertical acceleration

Rotate the accelerometer vector to the world frame with `q` and subtract gravity:
`a_z = (q ⊗ a ⊗ q*)_z − g0`. This is the input of all later stages.

### 5. Stillness

A sample is **still** when, over the last `still_window_s` (0.15 s):

- the gyroscope norm stays below `still_gyro` (0.15 rad/s), and
- `| |a| − g0 |` stays below `still_acc` (0.3 m/s²).

A **still period** is a run of still samples lasting at least `still_min_s` (0.2 s).

### 6. Velocity and position

- Integrate `v += a_z · dt` and `p += v · dt` (trapezoidal rule on both).
- **ZUPT:** while still, force `v = 0`.
- **Drift correction:** at the end of each still period, the velocity accumulated
  between the previous still period and this one should be zero. The residual `v_res`
  is removed linearly over that segment (`v(t) −= v_res · (t − t_start)/(t_end − t_start)`)
  and positions and rep metrics of that segment are recomputed. This makes final
  metrics exact up to sensor noise, at the cost of delivering them at the end of the
  segment.
- **Live estimate:** for immediate feedback during a set, a second velocity signal is
  integrated with a leak (`v_live += a_z · dt − v_live · dt / live_leak_tau`, with
  `live_leak_tau` = 2 s). Live values are shown to the user; final values are stored.

### 7. Phase and rep segmentation

On the velocity signal:

- **Concentric phase:** `v > v_min` (0.05 m/s) for at least `phase_min_s` (0.15 s).
- **Eccentric phase:** `v < −v_min` for at least `phase_min_s`.
- Phase boundaries are the zero crossings of `v` around those runs; the time between
  phases with `|v| ≤ v_min` is a **pause** (bottom or top).
- A **rep** is a pair of consecutive opposite phases. Its order depends on the
  exercise's `start_phase`: `eccentric_first` (squat, bench press) = down then up;
  `concentric_first` (deadlift, row, curl, pull-down) = up then down. When the exercise
  is unknown, the order that yields the more consistent ROM over the first reps wins.
- The rep ends at the end of its second phase.

### 8. Rep validation and metrics

A candidate rep is **valid** only if all hold:

| Check | Default |
| --- | --- |
| Concentric ROM ≥ `rom_min` | 0.15 m (barbell), 0.10 m (dumbbell, cable) |
| Eccentric ROM / concentric ROM within `rom_ratio` | 0.7–1.3 |
| Concentric duration within | 0.2–4.0 s |
| Eccentric duration within | 0.2–6.0 s |
| Peak gyroscope norm during the rep below `max_rotation` | 6 rad/s |

These checks reject unracking, re-racking, plate changes and walking: they are short,
one-directional or not symmetric.

Metrics of a valid rep (from the drift-corrected signals):

| Metric | Definition |
| --- | --- |
| `mean_velocity_mps` | Mean of `v` over the concentric phase |
| `peak_velocity_mps` | Maximum of `v` over the concentric phase |
| `rom_m` | Concentric displacement |
| `concentric_s`, `eccentric_s` | Phase durations |
| `pause_bottom_s`, `pause_top_s` | Pauses before and after the concentric phase |

### 9. Set state machine

States: `idle → armed → in_set → resting → idle`.

| Transition | Condition |
| --- | --- |
| `idle → armed` | A valid rep is found |
| `armed → in_set` | `min_reps_to_start` (2) valid reps in a row, each starting within `max_rep_gap_s` (6 s) of the previous one. Reps are counted from the first. If the planned set has ≤ 2 reps, 1 rep followed by a still period is enough. |
| `armed → idle` | No second valid rep within `max_rep_gap_s` (the lone rep is discarded) |
| `in_set → resting` | No valid rep for `set_end_s` (4.5 s) after the end of the last rep |
| `resting` | The set is emitted: start = start of the first rep, end = end of the last rep, reps, per-rep metrics. The rest timer starts. |
| `resting → armed` | A valid rep is found (next set) |

Per set: velocity loss `= (best − last) / best`, where `best` is the highest
`mean_velocity_mps` among the first two reps and `last` that of the final rep.

### 10. Multiple sensors

| Configuration | Combination |
| --- | --- |
| `barbell_center` | Single pipeline |
| `barbell_ends` | One pipeline per sensor. After the rigid-body time refinement, the combined vertical velocity is the mean of the two; reps and sets come from the combined signal. Tilt at each instant: `atan2(p_left − p_right, bar_sensor_distance_m)`; reported per rep at the end of the concentric phase, plus the left–right ROM difference. |
| `dumbbells` | Independent pipelines per hand; reps carry `side`. A set contains the reps of both hands; for alternating exercises the reps of each side are counted separately. Asymmetry = `(L − R) / mean(L, R)` on mean velocity and ROM. |
| `single_implement` | Single pipeline, `rom_min` of the implement |
| `wrist` | Single pipeline on the watch. The wrist moves with the hand but also rotates around it, so ROM and velocity are those of the wrist, not of the implement: good for counting reps and comparing sets of the same exercise, not for absolute bar speed. Parameters as for dumbbells |

## Parameters

| Name | Default | Unit |
| --- | --- | --- |
| `max_gap_s` | 0.1 | s |
| `beta_still`, `beta_moving` | 0.1, 0.01 | — |
| `acc_trust_band` | 0.5 | m/s² |
| `still_window_s`, `still_min_s` | 0.15, 0.2 | s |
| `still_gyro` | 0.15 | rad/s |
| `still_acc` | 0.3 | m/s² |
| `live_leak_tau` | 2.0 | s |
| `v_min` | 0.05 | m/s |
| `phase_min_s` | 0.15 | s |
| `rom_min` | 0.15 / 0.10 | m |
| `rom_ratio` | 0.7–1.3 | — |
| `max_rotation` | 6.0 | rad/s |
| `min_reps_to_start` | 2 | reps |
| `max_rep_gap_s` | 6.0 | s |
| `set_end_s` | 4.5 | s |

## Golden tests and tolerances

The golden recordings live in `tools/samples/` (synthetic first, then anonymous real
ones) with expected outputs generated by the Python implementation. CI runs both
implementations and compares:

| Output | Tolerance |
| --- | --- |
| Number of reps and sets, rep sides | Identical |
| Set start and end, rep phase boundaries | ± 1 sample |
| Rep metrics | 0.1 % relative or 1e-4 absolute, whichever is larger |
| Intermediate signals (stages 3–6) | 1e-6 relative |

A change to the algorithm updates this document, both implementations and the expected
outputs in the same PR, and bumps the algorithm version.

## Measurement protocols

These protocols turn the phase 0 acceptance criteria into repeatable tests. Results are
reported in `docs/validation/` (one file per run, no personal data).

### Streaming stability

Two sensors streaming at 200 Hz for 2 minutes, phone 1–2 m away. Pass: packet loss
< 0.5 % per sensor, counted from `first_sample_index`.

### Time alignment

Two sensors taped together on one bar, five sharp taps on the bar. Pass: the impact
peaks of the two streams, after mapping, coincide within 5 ms.

### Rep segmentation

One set of 5 squats or bench presses. Pass: exactly 5 valid reps with plausible phase
boundaries on the plot.

### Automatic set detection

A full session with 10 working sets including rests, unracking and re-racking, plate
changes and walking with dumbbells, labelled by video (`labels.json`). Pass: correct
rep count in ≥ 95 % of sets, no phantom sets, set start and end within ± 2 s of the
labels.

### ROM accuracy

10 reps with the bar's lowest and highest positions measured with a tape against a
fixed reference (e.g. a mark on the rack upright). Pass: estimated ROM within ± 15 % of
the measured ROM on every rep.

### Velocity repeatability

3 sets of 3 reps at the same load with full rest, same intent. Pass: the coefficient of
variation of the mean concentric velocity of the best rep per set < 10 %.

### Dumbbell side attribution

2 sets of alternating dumbbell curls (6 reps per arm). Pass: every rep is attributed to
the correct arm.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First draft |
| 0.2 | `wrist` configuration (watch as a sensor) |
