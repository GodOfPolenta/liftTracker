# 0003. Sensors are optional, manual logging first

Date: 2026-11-30 · Status: Accepted

## Context

The original plan put the sensor prototype first. The sensors need hardware that has
to be bought and built, while the app must replace the current workout logger as soon
as possible.

## Decision

- Every app feature works with manual logging only. Sensor data enriches a set
  (per-rep metrics, automatic detection) but is never required.
- The manual logger and the sensor track are developed in parallel. Sensor work that
  needs no hardware (contracts, reference algorithm on synthetic data, case) proceeds
  immediately; firmware and real-world validation start when the hardware exists.
- The data model includes the sensor fields from the first schema (set origin, devices,
  per-rep metrics), all nullable, so connecting sensors to the logger (phase 2) does
  not require a schema rewrite.

## Consequences

`v0.1.0` targets a usable manual logger; sensor acceptance criteria move to a later
milestone.
