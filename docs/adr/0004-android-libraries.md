# 0004. Android libraries

Date: 2026-11-30 · Status: Accepted

## Decision

| Need | Choice | Reason |
| --- | --- | --- |
| UI | Jetpack Compose, Material 3 | Required by the project brief |
| BLE | [Kable](https://github.com/JuulLabs/kable) | Coroutines/Flow API, several peripherals at once without callback juggling, Kotlin Multiplatform |
| BLE protocol parsing | Pure Kotlin in `:core` | Same parser for the app, JVM tests and dump replay |
| Dependency injection | ~~Hilt~~ manual injection, see [ADR 0011](0011-manual-dependency-injection.md) | |
| Local database | Room with versioned, tested migrations | Offline-first; sync arrives in phase 4 |
| Live charts (200 Hz) | Custom Compose `Canvas` with ring buffers | Chart libraries are not built for high-rate streaming |
| History charts | Vico | Compose-native, maintained |
| Lint / static analysis | ktlint, detekt | |
| Unit tests | JUnit 5 on `:core` (JVM) | |
| Background work | Foreground service for the workout session, rest timer and sensor streaming | Survives screen off and app in background |

`minSdk` 29 (Android 10), `targetSdk` and `compileSdk` = latest stable. The reference
devices are recent Samsung Galaxy phones and tablets on the latest Android.

## Consequences

`:core` depends only on the Kotlin standard library and kotlinx libraries (coroutines,
serialization, datetime).
