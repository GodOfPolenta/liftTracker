# 0007. Sensor recording format

Date: 2026-11-30 · Status: Accepted

## Context

Recordings ("dumps") are shared by the app, the Python tools and the golden tests.
They must allow replaying exactly what the phone received, including packet loss and
clock offsets, to tune the algorithm offline.

## Decision

A recording is one ZIP file containing:

- `meta.json`: format version, app/firmware versions, devices with role and
  calibration, sensor configuration, clock-sync estimates, scale factors;
- one raw packet stream per sensor, exactly as received over BLE, each packet prefixed
  with the phone receive timestamp;
- `events.jsonl`: algorithm output and labels (detected reps and sets, ground-truth
  annotations).

The exact layout is specified in `docs/recording-format.md`. Real training data is never
committed; anonymous samples go in `tools/samples/`.

## Consequences

Kotlin and Python both read the same format; decoded CSV can always be derived by the
tools when needed.
