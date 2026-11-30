# Roadmap and backlog

Sensors are optional: the manual logger and the sensor track proceed in parallel.

## Phase 0 — current

Work is split into steps (C = common, L = manual logger, S = sensors, T = treadmill,
D = devops) grouped into pull requests.

| PR | Title | Steps | Status |
| --- | --- | --- | --- |
| 1 | Repo skeleton, ADRs and CI | C1, C2, C3 | Done |
| 2 | Data model and MCP contract | C4, C5 | Done |
| 3 | Sensor and hardware contracts | S1, S2, S3, S4 | Done |
| 4 | Android skeleton and database | C6, L1 | Done |
| 5 | Exercise catalog and equipment | L2, L3 | Planned |
| 6 | Routines and live workout | L4, L5 | Planned |
| 7 | History, backup and Hevy import | L6, L7 | Planned |
| 8 | Tools and Python reference algorithm | S5, S6 | Planned |
| 9 | Protocol and algorithm in `:core` | S7, S8 | Planned |
| 10 | Case v1 | S9 | Paused until tested with the watch |
| 11 | FTMS treadmill probe | T1 | Done (brought forward) |
| 12 | Minimal backend and release pipeline | D1, D2 | Release pipeline (D2) done |
| 13 | Firmware | S10, S11 | Paused until tested with the watch |
| 14 | Sensor debug app | S12, S13 | In progress, with the watch as the first sensor |
| 15 | Watch as a sensor (`:wear`) | W1 | In progress (ADR 0013) |

Proposed milestones: `v0.1.0` = usable manual logger; `v0.2.0` = sensor acceptance
criteria met.

## Later phases

| Phase | Content |
| --- | --- |
| 1 | Complete the logger: folders, multi-user profiles on one tablet, polish |
| 2 | VBT in the logger: sets recorded automatically from sensors (always editable), per-rep and per-side metrics, load-velocity profile, e1RM, velocity-loss stop rule |
| 3 | Optional real-time cue / game (tempo and velocity target band), latency < 100 ms |
| 4 | Backend, offline-first sync, web dashboard, MCP server, auth |
| 5 | Treadmill sessions (FTMS), heart rate |
| 6 | Sensor v2 (ESP32-C3/S3, better IMU, battery, OTA), ToF sensor for cable stacks, exercise recognition |

## Backlog (not yet scheduled)

- **Wear OS app** (`:wear`): current exercise and set, quick set edit, rest timer with
  vibration, live heart rate (Health Services), works away from the phone and syncs
  back (Wearable Data Layer API). Possibly sensor metrics on the watch.
- **Heart rate source priority:** BLE chest strap (0x180D, RR intervals) → watch → none,
  automatic failover, source stored per sample, priority editable. Health Connect only
  for import/export after the fact.
- **Persistent rest timer notification** (foreground service) with quick actions
  (+30 s, skip), working with the screen off.
- **Sensors shared between phones:** a sensor works with more than one phone (e.g. two
  people training with the same sensors): up to 2 simultaneous connections, no bonding
  (`ble-protocol.md` 0.2). To verify on the firmware with two phones streaming.
- **iOS app** (future): so an iPhone can use the same sensors and data. Not scheduled;
  `:core` stays portable to Kotlin Multiplatform to keep this possible.
- Quality-of-life requests from users go here first.
