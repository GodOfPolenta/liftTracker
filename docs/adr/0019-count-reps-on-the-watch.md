# 0019. Counting reps on the watch

Date: 2026-12-23 · Status: Superseded by [0020](0020-speed-instead-of-counting-reps.md)

## Context

A set confirmed from the wrist (ADR 0017) already has load and reps filled in with the
planned values. The number that changes most is the reps. The watch has an accelerometer
and a gyroscope and is running anyway during a workout, so it can count them.

Ways that were considered:

| Option | Why not, or why |
| --- | --- |
| The system's own rep counting (Health Services) | Few exercises, not offered by every watch, needs Google's library (ADR 0010) |
| The velocity pipeline of `algorithm.md` | Made for a sensor on the bar. On the wrist the integration drifts with the rotation of the hand, and a count needs no velocity |
| A trained neural network | Best published results are close to what follows; needs training data for every exercise and a runtime on the watch |
| **Look for cycles that repeat themselves** | No training, any exercise that moves the wrist, about 300 lines, explainable when it is wrong |

## Decision

- **The watch counts, the person confirms.** The count fills in the reps on the set
  screen, marked as counted. Nothing is ticked by itself.
- The method is in `rep-counting.md` (removed): chains of similar cycles, chosen among the six
  axes, with a vote between axes. The exercise does not need to be known. Python
  reference and Kotlin implementation are held together by golden tests (ADR 0008).
- **It runs on the watch**, so it works with the phone out of range. No raw signal is
  sent or stored.
- The set stores what was counted next to what was confirmed (`data-model.md`), so the
  error can be measured per exercise on one's own training.
- Parameters were tuned on public recordings of people who are not in the final check.

## Consequences

- About one count in four is wrong, nearly always by one rep (`rep-counting.md`). It
  saves turning the numbers, it does not replace looking at them.
- Exercises that keep the wrist still, or use the other arm, are not counted: the planned
  value stays, as without a sensor.
- Fewer than four reps are usually not counted, until the watch has learned the movement
  from a longer set of that exercise (added in `rep-counting.md` 0.2). It learns from
  confirmed sets only and keeps an average rep, not recordings. Heavy sets and warm-ups are
  short, and there the number done differs most often from the plan.
- Accelerometer and gyroscope stay on during the workout: it costs battery.
- The set also gets its start time, from the first rep.
