# liftTracker

*[Leggi in italiano](README.it.md)*

liftTracker is an open-source, self-hostable strength-training logger for Android.
You log workouts by hand, like any other gym logger. Optionally, small ESP32 + IMU
sensors clipped to the barbell or dumbbells measure the speed and quality of every
rep, count reps and detect the start and end of each set on their own.

**[Try the demo](https://polentalabs.github.io/liftTracker/)** (invented data, nothing to install) ·
**[Use it without a server](https://polentalabs.github.io/liftTracker/app/)** (your data stay on your device) ·
**[Getting started](docs/getting-started.md)** (from zero to the first workout)

> **Status: early development.** The web logger, the backend and the Android app can be
> installed and are being tried in one home gym; the ESP32 sensors do not exist yet.
> Follow the progress in [`docs/backlog.md`](docs/backlog.md).

## Built for one home gym, open to yours

liftTracker is made for the maintainer's own home gym, and shared because someone else
may want the same thing for theirs. It is a personal, non-profit project: nothing is
sold, and there are no ads, no paid tier and no company behind it. Everything is open, so
take it, change it and grow your own version around your own equipment.

The gym it is built around has:

- a power rack with safeties, a pull-up bar and jammer arms (two independent lever arms);
- a plate-loaded lat pulldown with a high and a low pulley;
- an adjustable bench with a leg extension / leg curl and a preacher curl attachment;
- a back extension bench, a dip station, gymnastic rings, bands and a dip belt;
- an Olympic barbell, an EZ bar, a landmine and plate-loaded dumbbells;
- a treadmill with Bluetooth (FTMS) and a rower.

You need none of it in particular. To make liftTracker yours:

1. **Describe your gym.** Enter your bars, plates, dumbbells and machines in the web app:
   the loads it works out, and the routines an AI assistant proposes, follow what you own.
2. **Use your own exercises.** Add custom exercises next to the built-in catalog,
   through the [REST API](docs/api.md).
3. **Make the animations match.** The bundled ones show the equipment above. If your
   machine has another shape, replace just that one: see
   [Animations for your own gym](backend/animations/README.md#animations-for-your-own-gym).
   You can also [open an issue](https://github.com/PolentaLabs/liftTracker/issues/new/choose)
   to ask for another exercise or piece of equipment: it may be added.
4. **Leave out what you do not have.** Sensors, watch and treadmill are all optional.

## What it will do

| Feature | Phase |
| --- | --- |
| Manual workout logger: exercise catalog, routines and folders, live workout with rest timer, history and charts, backup and export | 0–1 |
| Per-user equipment inventory (plates, increments, cable stacks, stations) | 0–1 |
| Optional ESP32 + IMU sensors: rep counting, velocity-based training metrics, automatic set detection, one or two sensors | 0–2 |
| Optional real-time feedback "game" (tempo / velocity target band) | 3 |
| Self-hosted backend with offline-first sync, web dashboard and an MCP server so an AI coach can read your data and propose routines | 4 |
| Treadmill, bike, elliptical, rower and stair climber sessions [over Bluetooth](docs/cardio-machines.md) (FTMS, cycling sensors), heart rate from BLE chest straps or Wear OS | 5 |
| Events for your home automations (workout started, treadmill about to be used, belt still), with a [smart plug example](docs/automations.md) | 5 |

Sensors are **optional**: the app is fully usable with manual logging only.

## Repository layout

| Folder | Content |
| --- | --- |
| [`android/`](android/) | Kotlin + Jetpack Compose app (`:core` pure Kotlin, `:app` phone/tablet, later `:wear`) |
| [`ios/`](ios/) | Swift + SwiftUI apps for iPhone and Apple Watch, installed with TestFlight or with a free Apple Account |
| [`garmin/`](garmin/) | Monkey C app for Garmin watches, with the Android app or, on an iPhone, with a server; on trial |
| [`firmware/`](firmware/) | PlatformIO firmware for the ESP32 + MPU-6050 sensor |
| [`hardware/`](hardware/) | Wiring, bill of materials, parametric 3D-printable case (build123d) |
| [`tools/`](tools/) | Python reference algorithm, sensor dump analysis, golden tests |
| [`backend/`](backend/) | FastAPI backend: the hub for all data, and the MCP server for an AI coach |
| [`web/`](web/) | The logger as an installable web app, served by the backend (Android, iPhone, PC) |
| [`deploy/`](deploy/) | Docker Compose and self-hosting guides |
| [`docs/`](docs/) | Contracts between components, architecture decision records, user guides |

## Self-hosting

New to this? [Getting started](docs/getting-started.md) goes step by step, on a Windows PC or a NAS.

Every release will ship a signed Android APK (installable and updatable with
[Obtainium](https://github.com/ImranR98/Obtainium)), the sensor firmware binary,
the case STL/3MF files and a backend Docker image on GHCR. Configuration is done
only through environment variables; see [`.env.example`](.env.example).

## Exercise data and media

The bundled exercise catalog comes from
[yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain).
The exercise animations are the project's own and live in a repository of their own,
[exercise-animations](https://github.com/PolentaLabs/exercise-animations), with the scripts that make
them, under the same licence: you may change and share them. Third-party exercise animations are **never** included in this repository or in the
Docker images; an optional installer step can download them onto your own instance
for personal use under their owner's terms.

## Contributing

Read [`CLAUDE.md`](CLAUDE.md) for the conventions (it is written for AI agents but
applies to humans too) and [`docs/adr/`](docs/adr/) for the decisions taken so far.

## License

| What | License |
| --- | --- |
| Software (app, firmware, tools, backend) and docs | [GNU AGPL v3.0 or later](LICENSE) |
| Exercise animations ([exercise-animations](https://github.com/PolentaLabs/exercise-animations)) | [GNU AGPL v3.0 or later](LICENSE), the project's own |
| Exercise icons in [`web/public/exercise-icons/`](web/public/exercise-icons/) | [GNU AGPL v3.0 or later](LICENSE), the project's own |
| App icon (`web/public/app-icon-*.png`, `ic_launcher_*` in `android/`), made by [`tools/app-icon/`](tools/app-icon/) | [GNU AGPL v3.0 or later](LICENSE), the project's own |
| Hardware design files in [`hardware/`](hardware/) (case, wiring) | [CERN-OHL-S v2](hardware/LICENSE) |
| Bundled exercise data from `free-exercise-db`, plus a few exercises of our own | Public domain (Unlicense) |
| Strength levels in [`web/src/lib/level.ts`](web/src/lib/level.ts), table by sex and body weight, rearranged | [GymStreak Training Data Study 2026](https://www.gymstreak.com/research/strength-standards), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Font Barlow in [`web/src/assets/fonts/`](web/src/assets/fonts/) and `res/font` in `android/` | [SIL Open Font License 1.1](web/src/assets/fonts/barlow-OFL.txt), The Barlow Project Authors, glyphs unchanged |

In short: you can use, study, modify and self-host liftTracker freely. If you
distribute it, or let other people use a modified version over a network, you must
share your source code under the same license. The project itself is non-profit; the
license does not forbid others from charging money, but it stops them from closing the
code. See [ADR 0010](docs/adr/0010-licensing.md).
