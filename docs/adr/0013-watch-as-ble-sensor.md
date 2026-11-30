# 0013. A Wear OS watch as a BLE sensor

Date: 2026-11-30 · Status: Accepted

## Context

The maintainer wants to collect real movement data before the ESP32 sensors are built,
using a Galaxy Watch (Wear OS). The usual watch-to-phone channel, the Wearable Data Layer
API, is part of Google Play services, which is proprietary and not compatible with the
project's dependency rule (ADR 0010).

## Decision

- The `:wear` app makes the watch a **BLE peripheral that implements the sensor protocol**
  of `docs/ble-protocol.md` (same service, packets and commands; differences listed
  there under "Watch as a sensor").
- The phone discovers and records it like any sensor (Kable), so recordings, the
  algorithm, the golden tests and the charts work unchanged.
- The `:wear` module uses only AndroidX libraries and the Android framework.
- Wear OS moves forward from the backlog to phase 0 for this raw streaming role only;
  the full watch companion (current set, rest timer, heart rate) stays in the backlog.

## Consequences

- Works without Google Play services and, later, with an iPhone as the central.
- Requires a watch that supports BLE advertising (`BluetoothLeAdvertiser`); the app
  shows an error on watches that do not.
- Wrist data measures the wrist, not the implement: fine for counting reps and comparing
  sets, not for absolute bar velocity (`docs/algorithm.md`, `wrist` configuration).
