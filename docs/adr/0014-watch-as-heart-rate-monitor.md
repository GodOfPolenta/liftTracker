# 0014. The watch as a standard heart rate monitor

Date: 2026-12-04 · Status: Accepted

## Context

The maintainer's treadmill has a heart-rate-controlled program that adjusts the speed
from a Bluetooth LE heart rate strap; without a strap the program does not start, and the
treadmill does not accept speed commands over FTMS. Wear OS watches do not broadcast
their heart rate as a standard strap. The watch already runs the liftTracker app as a BLE
peripheral (ADR 0013), so advertising works on it.

## Decision

- The `:wear` app gets a second mode, with its own launcher entry and foreground service,
  that reads `Sensor.TYPE_HEART_RATE` from the Android `SensorManager` and exposes it
  through the Bluetooth SIG **Heart Rate profile** (`0x180D`), plus Battery and Device
  Information services. Details in `docs/ble-protocol.md`, "Watch as a heart rate monitor".
- No Google Play services and no Health Services library: the framework sensor is enough
  and keeps the module free of proprietary dependencies (ADR 0010, ADR 0013).
- The mode is independent of the sensor mode: neither depends on the other.

Amended 2026-12-23: the mode no longer has its own launcher entry. It opens from **More** in the
watch app, like the sensor mode, so the app list shows a single icon. Nothing else changes.

## Consequences

- Any equipment or app that accepts a standard BLE strap can read the watch, without
  liftTracker on the other side. Whether a given console accepts it can only be tested on
  the real device; a chest strap stays the fallback.
- The heart rate comes from the optical wrist sensor: it lags a chest strap by a few
  seconds and is less reliable during hard intervals.
- Reading the sensor needs the body sensors permission (`BODY_SENSORS`, or
  `android.permission.health.READ_HEART_RATE` from Android 16 / Wear OS 6) and a
  `health` foreground service; the watch keeps the sensor and a partial wake lock on
  while the mode runs, which costs battery.
