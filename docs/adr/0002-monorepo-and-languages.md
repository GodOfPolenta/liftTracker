# 0002. Monorepo and languages

Date: 2026-11-30 · Status: Accepted

## Context

The system has five components (Android app, sensor firmware, Python tools, 3D case,
backend) that share contracts (BLE protocol, dump format, algorithm, data model). They
must evolve together and be released together.

## Decision

- One public monorepo with top-level folders `android/`, `firmware/`, `hardware/`,
  `tools/`, `backend/`, `deploy/`, `docs/`.
- Languages are fixed per component: Kotlin (Android, Wear OS), C++ with PlatformIO
  (firmware), Python (tools, backend, case).
- Android only (phone, tablet, Wear OS). iOS is out of scope; the pure-Kotlin `:core`
  module keeps a Kotlin Multiplatform port possible.
- A PWA was rejected as the main app: Android suspends Web Bluetooth and JS timers in
  the background, there is no PWA on Wear OS, and iOS Safari lacks Web Bluetooth. The
  web stays as a complement (backend dashboard, phase 4).

## Consequences

A single PR can change a contract and all its implementations. CI jobs are filtered by
path so each PR only builds what it touches.
