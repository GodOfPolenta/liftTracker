# liftTracker

*[Leggi in italiano](README.it.md)*

liftTracker is an open-source, self-hostable strength-training logger for Android.
You log workouts by hand, like any other gym logger. Optionally, small ESP32 + IMU
sensors clipped to the barbell or dumbbells measure the speed and quality of every
rep, count reps and detect the start and end of each set on their own.

> **Status: early development (phase 0).** Nothing is usable yet. This repository
> currently contains the project skeleton, the architecture decisions and the CI.
> Follow the progress in [`docs/backlog.md`](docs/backlog.md).

## What it will do

| Feature | Phase |
| --- | --- |
| Manual workout logger: exercise catalog, routines and folders, live workout with rest timer, history and charts, backup and export | 0–1 |
| Per-user equipment inventory (plates, increments, cable stacks, stations) | 0–1 |
| Optional ESP32 + IMU sensors: rep counting, velocity-based training metrics, automatic set detection, one or two sensors | 0–2 |
| Optional real-time feedback "game" (tempo / velocity target band) | 3 |
| Self-hosted backend with offline-first sync, web dashboard and an MCP server so an AI coach can read your data and propose routines | 4 |
| Treadmill sessions via Bluetooth FTMS, heart rate from BLE chest straps or Wear OS | 5 |

Sensors are **optional**: the app is fully usable with manual logging only.

## Repository layout

| Folder | Content |
| --- | --- |
| [`android/`](android/) | Kotlin + Jetpack Compose app (`:core` pure Kotlin, `:app` phone/tablet, later `:wear`) |
| [`firmware/`](firmware/) | PlatformIO firmware for the ESP32 + MPU-6050 sensor |
| [`hardware/`](hardware/) | Wiring, bill of materials, parametric 3D-printable case (build123d) |
| [`tools/`](tools/) | Python reference algorithm, sensor dump analysis, golden tests |
| [`backend/`](backend/) | FastAPI backend: the hub for all data, and the MCP server for an AI coach |
| [`web/`](web/) | The logger as an installable web app, served by the backend (Android, iPhone, PC) |
| [`deploy/`](deploy/) | Docker Compose and self-hosting guides |
| [`docs/`](docs/) | Contracts between components, architecture decision records, user guides |

## Self-hosting

Every release will ship a signed Android APK (installable and updatable with
[Obtainium](https://github.com/ImranR98/Obtainium)), the sensor firmware binary,
the case STL/3MF files and a backend Docker image on GHCR. Configuration is done
only through environment variables; see [`.env.example`](.env.example).

## Exercise data and media

The bundled exercise catalog comes from
[yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain).
Third-party exercise animations are **never** included in this repository or in the
Docker images; an optional installer step can download them onto your own instance
for personal use under their owner's terms.

## Contributing

Read [`CLAUDE.md`](CLAUDE.md) for the conventions (it is written for AI agents but
applies to humans too) and [`docs/adr/`](docs/adr/) for the decisions taken so far.

## License

| What | License |
| --- | --- |
| Software (app, firmware, tools, backend) and docs | [GNU AGPL v3.0 or later](LICENSE) |
| Hardware design files in [`hardware/`](hardware/) (case, wiring) | [CERN-OHL-S v2](hardware/LICENSE) |
| Bundled exercise data from `free-exercise-db` | Public domain (Unlicense), unchanged |
| Exercise drawings in [`web/public/exercise-art/`](web/public/exercise-art/) | [CC BY-SA 4.0](web/public/exercise-art/LICENSE-ARTWORK.md), Open Exercise Art / Alex Mollard, unchanged |

In short: you can use, study, modify and self-host liftTracker freely. If you
distribute it, or let other people use a modified version over a network, you must
share your source code under the same license. See [ADR 0010](docs/adr/0010-licensing.md).
