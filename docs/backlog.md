# Roadmap and backlog

Sensors are optional. Direction since ADR 0015: the backend is the hub for
every data source, the logger is one web app served by the backend, and the Android
app is the native collector for health data, the treadmill, the watch and the sensors.

## Data hub (ADR 0015) — next

| Step | Content | Status |
| --- | --- | --- |
| H1 | Contracts: routines, catalog and shared equipment on the backend; MCP write tools; offline sync; ADR for the web stack | Done (ADR 0016) |
| H2 | Backend: catalog, equipment, routines and proposals; MCP tools to read and propose routines | Done (backend 0.3) |
| H3 | Web app: routines and live workout with time per set, rest timer, history; installable and offline | Done (web 0.1, backend 0.4); to be tried in the gym |
| H4 | One-off history import from another app's export, per user | Done (backend 0.5, web 0.2): CSV file import from the web app |
| H5 | Exercise media (#36): a drawing per exercise bundled with the web app (web 0.4, 26 drawings so far); photos and clips fetched onto the instance | Drawings done; clips deferred |
| H6 | Summaries, charts and records (#27, #29, #31): rules in `stats.md`, computed by the backend for the web app and MCP | Done (backend 0.6, web 0.3); sharing as an image, body charts and velocity are left for later |
| T2 | Treadmill: test the watch as a heart rate strap on the heart-rate-controlled program (ADR 0014) | Waiting for a test on the treadmill |
| T3 | Treadmill: record a session in the Android app (FTMS speed, incline, distance plus heart rate), upload, show in the web app and through MCP | Done (backend 0.8, web 0.5, Android: More → Treadmill); never tried on the treadmill |
| T4 | Treadmill: incline profiles proposed by the assistant and applied over FTMS (speed stays manual or heart-rate controlled) | Later |
| C7 | Android: read Health Connect (body mass and composition, heart rate, sleep, exercise sessions) and upload; MCP tools for them | Done (backend 0.7, Android: More → Health data); to be tried on a phone |
| C10 | Health summary: days, trends, heart rate per workout (`health-summary.md`), for the assistant and for a page in the web app | Done (backend 0.15, web 0.12: Progress → Health) |
| C8 | Android: web logger inside the app; retire the Compose workout screens | Planned |
| K1 | Coach: starting context, notes, comments, progression, plan against result, partial routine changes through MCP | Done (backend 0.18, web 0.13) |
| K2 | Coach: how the workout went (reps in reserve, pain, energy) asked in the app after the workout | Done (web 0.13) |
| W2 | Watch: confirm the sets of the workout in progress from the wrist (ADR 0017, #12) | Done (web 0.9, Android and watch app); never tried on a real watch. Live heart rate per set is left for later |
| H7 | Web app: new look with light and dark theme, icon of a workout from the muscle map, one history for weights and cardio, foldable exercises in the live workout | Web 0.11, on phone, tablet and PC; the Android app and the watch follow the same style (`design.md`). Rendered muscle figure in web 0.13, exercise icons in web 0.14, animations in two styles in backend 0.21 (145 exercises since 0.44.0: gym and cardio machines, free weights, bodyweight, kettlebells) |
| C9 | Winter sports: a day recorded by the watch's app, read from Health Connect with heart rate, distance and maximum speed, and weighed by the coach next to leg workouts (`health-summary.md`, "Activities") | Done, to be proven on a real day (backend 0.22, web 0.15, next Android release). Route, single runs and vertical drop: to be decided after that day |
| W3 | Heart rate from the watch in every workout, statistics and charts (ADR 0018) | Done (backend 0.16, web 0.10, Android and watch app); never tried on a real watch |
| W4 | Speed of the pushes in barbell squat, bench press and overhead press, measured by the watch in silence and shown after the workout (ADR 0020) | On trial (watch app, web): to be compared with the reps in reserve after three or four weeks, removed if they do not agree. Takes the place of the rep counting (ADR 0019) |
| T5 | Treadmill: connects, starts and ends the recording by itself; fills in the set of the workout; holds a heart rate range with the incline (`treadmill.md`) | Done (Android); never tried on the treadmill |
| T6 | Treadmill: one press starts the belt, one press (also the tick on the watch) stops it and saves everything (ADR 0021) | Done (Android, web); never tried on the treadmill |
| T7 | Bikes, ellipticals, rowers and stair climbers through the open Bluetooth standards, with the resistance set from the phone (ADR 0028, `cardio-machines.md`) | Done (backend 0.42, web 0.47, Android, iPhone); never tried on a real machine. Power targets, simulated climbs and a heart rate range held with the resistance: later |
| A1 | Events for home automations through one webhook, with the treadmill plug as example (ADR 0023, `automations.md`) | Done (backend 0.31, web 0.33, Android); never tried with a real plug |
| H8 | Easy first run: first profile in the browser, devices connected with a QR code or a short code, people added from the app (ADR 0024); public demo on GitHub Pages; guide for who starts from zero | Done (backend 0.32, web 0.34, next Android release); scanning tried only in tests, not with a real phone |

The logger steps below (L2–L7) move to the web app (H1–H6).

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
| 6 | Routines and live workout | L4, L5 | Live workout logging started (gym use alongside another tracking app); routines planned |
| 7 | History, backup and import from other apps | L6, L7 | Planned |
| 8 | Tools and Python reference algorithm | S5, S6 | Planned |
| 9 | Protocol and algorithm in `:core` | S7, S8 | Planned |
| 10 | Case v1 | S9 | Paused until tested with the watch |
| 11 | FTMS treadmill probe | T1 | Done (brought forward) |
| 12 | Minimal backend and release pipeline | D1, D2 | Done: backend 0.1 (`docs/api.md`) and release pipeline |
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
| 4 | Backend, offline-first sync, web dashboard, full MCP server (read-only subset done in backend 0.2), auth |
| 5 | Treadmill sessions (FTMS), heart rate |
| 4b | Groups on one server, friends and coach: done in backend 0.36 and web 0.38 (ADR 0025). Copies to a second server: backend 0.37 and web 0.39 (ADR 0026) |
| 7 | Use without a server (ADR 0027): workouts, routines, progress and backup in web 0.45. Inside the Android and iPhone apps since web 0.51 (ADR 0029). Next: recorded cardio in the progress, routines written with one's own assistant |
| 6 | Sensor v2 (ESP32-C3/S3, better IMU, battery, OTA), ToF sensor for cable stacks, exercise recognition |

## Backlog (not yet scheduled)

Ideas and requests are tracked as GitHub issues with the `backlog` label and a priority
label (`priority-medium`, `priority-low`): [open backlog issues](https://github.com/PolentaLabs/liftTracker/issues?q=is%3Aissue+is%3Aopen+label%3Abacklog).
New ideas get an issue first; this list only summarises them.

| Issue | Idea | Priority |
| --- | --- | --- |
| [#25](https://github.com/PolentaLabs/liftTracker/issues/25) | Complete manual workout logging | Medium |
| [#26](https://github.com/PolentaLabs/liftTracker/issues/26) | Edit routines and programs from the app, a web UI and the MCP server | Medium |
| [#27](https://github.com/PolentaLabs/liftTracker/issues/27) | Workout summary and weekly/monthly reports | Medium |
| [#29](https://github.com/PolentaLabs/liftTracker/issues/29) | Progress charts per exercise, muscle group and body | Medium |
| [#31](https://github.com/PolentaLabs/liftTracker/issues/31) | Personal record detection and history | Medium |
| [#36](https://github.com/PolentaLabs/liftTracker/issues/36) | Exercise technique media: images, videos or GIFs for every exercise | Medium |
| [#12](https://github.com/PolentaLabs/liftTracker/issues/12) | Wear OS companion: current set, rest timer, heart rate | Medium |
| [#14](https://github.com/PolentaLabs/liftTracker/issues/14) | Persistent rest timer notification | Medium |
| [#28](https://github.com/PolentaLabs/liftTracker/issues/28) | Structured training goals with progress tracking | Low |
| [#30](https://github.com/PolentaLabs/liftTracker/issues/30) | Training calendar with planned and completed workouts | Low |
| [#13](https://github.com/PolentaLabs/liftTracker/issues/13) | Heart rate source priority and failover | Low |
| [#15](https://github.com/PolentaLabs/liftTracker/issues/15) | Verify sensors shared between two phones | Low |
| [#11](https://github.com/PolentaLabs/liftTracker/issues/11) | Home Assistant integration with motivational dashboards | Low |

Without an issue yet: a notification when a friend sends a routine. Once the Android app is on the Play Store and the iPhone app on TestFlight, through the push services of Google and
Apple; checking from the phone now and then would be late and unreliable. And the link of a routine that opens the phone app directly (ADR 0037, point 6).
