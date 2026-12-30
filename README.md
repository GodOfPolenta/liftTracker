# liftTracker

*[Leggi in italiano](README.it.md)*

liftTracker is an open-source app to plan and log your workouts: weights, bodyweight and cardio. It runs in the
browser on any phone or computer, and as an app on Android. You choose where your data live: only on your phone, or on
a server of your own.

It is a non-profit project. Nothing is sold, there are no ads and no paid features, and the project does not collect your data.

**[Try the demo](https://polentalabs.github.io/liftTracker/)** (invented data, nothing to install) ·
**[Start using it](https://polentalabs.github.io/liftTracker/app/)** (no account, your data stay on your device) ·
**[Getting started](docs/getting-started.md)** (with your own server, step by step)

| Your next workout | What you did | How it is going |
| --- | --- | --- |
| ![Home page with the next routine and the muscles it trains](docs/images/home.en.webp) | ![History with the muscles trained in the week](docs/images/history.en.webp) | ![Progress with the calendar of the year and the sets per week](docs/images/progress.en.webp) |

## Goals

- **Logging a set takes a few seconds**, also with no network, and the app stays out of the way while you train.
- **Your data are yours.** You can export them at any time and move between phone and server.
- **It fits your equipment**, in a commercial gym or at home: loads, exercises and animations follow what you have.
- **Everything is optional.** Watch, treadmill, health data and AI assistant add something for those who want them.
  Logging by hand is always enough.
- **It stays open.** Anyone can use it, study it, change it and share the result.

## What it does today

- **Workouts**: routines, live workout with rest timer, supersets, timed sets, warm-ups and the plates to load.
- **Exercises**: about 900 from a public catalog, plus your own. The most common ones have an animation.
- **Progress**: records, volume, muscles trained, estimated strength level, calendar of the year.
- **Cardio**: treadmills, bikes, ellipticals, rowers and stair climbers
  [connected over Bluetooth](docs/cardio-machines.md), from the phone apps. Apart from the
  treadmill, the other machines are still to be tried in a real gym.
- **Watches**: keep the phone aside and confirm the sets from the wrist, with the rest and your heart rate in sight. This is tried
  in use on Wear OS. Starting and finishing a workout from the watch, also without the phone, is new and on trial, and so are
  the apps for Apple Watch and [Garmin](docs/garmin.md).
- **Together**: on a server, friends who see each other's workouts and a coach who follows other people.
- **AI assistant**, if you want one: it reads your workouts and proposes routines, which you approve or reject. See
  [how it works](docs/assistant.md) and [how to connect your own](docs/mcp.md).
- **Home automations**: events for your smart home, for example to [turn on a treadmill's plug](docs/automations.md).

The app is in Italian and English, in kg or pounds.

**How mature is it?** It is young and changes often. People train with it, but in few gyms so far, and many combinations
of watch and machine have never been tried. The [roadmap](docs/backlog.md) says what works and
what is on trial.

## The animations

| Hip thrust | Pull-up | Chest press on a machine |
| --- | --- | --- |
| ![Hip thrust](https://raw.githubusercontent.com/PolentaLabs/exercise-animations/main/animations/3d-woman/hip-thrust-front.webp) | ![Pull-up](https://raw.githubusercontent.com/PolentaLabs/exercise-animations/main/animations/3d/pull-up-back.webp) | ![Chest press on a machine](https://raw.githubusercontent.com/PolentaLabs/exercise-animations/main/animations/3d/machine-chest-press-front.webp) |

Most free exercise animations cannot be redistributed, so the project makes its own. They show the movement from the
front and from the back, with the working muscles in colour, and a man or a woman performs it. Each one is
checked for technique before it is added.

They have a repository of their own, [exercise-animations](https://github.com/PolentaLabs/exercise-animations), together
with the scripts that make them, so that other projects can use them too.

**Is your equipment different?** You can replace a single animation with one of your own machine, on your server and
without touching the code: [Animations for your own gym](backend/animations/README.md#animations-for-your-own-gym).
You can also [ask for the animation of an exercise or a machine](https://github.com/PolentaLabs/exercise-animations/issues/new?template=animation_request.yml)
that is missing.

## Make it yours

1. **Describe your gym** in the settings: bars, plates, dumbbells and machines. The app then works out loads you can
   really make, and an assistant takes your equipment into account.
2. **Add your exercises** when the catalog does not have them, directly from the search.
3. **Leave out the rest.** You do not need to connect or turn on anything else.

As an example, [this is the home gym the project started from](docs/example-home-gym.md), with what each piece is
used for in the app.

## Install

| Where | How |
| --- | --- |
| Any phone or computer, without a server | Open the [app](https://polentalabs.github.io/liftTracker/app/) and add it to the home screen |
| Android, also with a server | The signed APK from the [releases](https://github.com/PolentaLabs/liftTracker/releases), updated with [Obtainium](https://github.com/ImranR98/Obtainium) |
| iPhone and Apple Watch | The web app now; the native app is in testing, see [`ios/`](ios/) |
| Your own server | Docker on a NAS, a small server or a Windows PC: [getting started](docs/getting-started.md) |

What the apps keep and who sees it: [privacy](docs/privacy.md).

## Repository layout

| Folder | Content |
| --- | --- |
| [`web/`](web/) | The app itself, in TypeScript and React |
| [`backend/`](backend/) | The server, in Python with FastAPI, and the MCP server for AI assistants |
| [`android/`](android/) | Android and Wear OS apps, in Kotlin |
| [`ios/`](ios/) | iPhone and Apple Watch apps, in Swift |
| [`garmin/`](garmin/) | App for Garmin watches, in Monkey C, on trial |
| [`docs/`](docs/) | User guides, contracts between the parts, decisions taken |
| [`firmware/`](firmware/), [`hardware/`](hardware/), [`tools/`](tools/) | An experiment, paused: small sensors for the barbell, their case and the analysis of their data |

## Contributing

Ideas, problems and requests are welcome as [issues](https://github.com/PolentaLabs/liftTracker/issues/new/choose).
The code is written with AI agents and reviewed by a person, who also tries it in the gym. Before changing it read
[`CLAUDE.md`](CLAUDE.md), which has the conventions for agents and people alike, and [`docs/adr/`](docs/adr/) for the
decisions taken so far.

## Exercise data and media

The bundled exercise catalog comes from
[yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain).
The exercise animations are the project's own and live in a repository of their own,
[exercise-animations](https://github.com/PolentaLabs/exercise-animations), with the scripts that make
them, under the same licence: you may change and share them. Third-party exercise animations are **never** included in this repository or in the
Docker images.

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
