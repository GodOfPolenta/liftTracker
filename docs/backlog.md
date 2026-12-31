# Roadmap

What works today, what is still on trial and what may come next. Sensors, watch, treadmill and AI assistant are
optional: logging by hand always works on its own.

"Tried in use" means that somebody trained with it. "Not tried on real hardware" means that it passes its automatic
tests, and that a report from whoever has the device is very welcome:
[open an issue](https://github.com/PolentaLabs/liftTracker/issues/new/choose).

## Works today

| Area | What | State |
| --- | --- | --- |
| Logging | Routines, live workout with rest timer, supersets, timed sets, warm-ups, history, import of a CSV file from other apps | Tried in use |
| Without a server | Everything of one person on one device, with a backup file ([ADR 0027](adr/0027-data-on-the-device.md), [`local-mode.md`](local-mode.md)) | Tried in use |
| Progress | Records, volume, muscles, strength level, calendar ([`stats.md`](stats.md)) | Tried in use |
| Exercises | Public catalog and one's own, with animations from [exercise-animations](https://github.com/PolentaLabs/exercise-animations) | Tried in use |
| Health data | Weight, sleep and heart rate read from Health Connect or Apple Health ([`health-summary.md`](health-summary.md)) | Tried in use on Android |
| Wear OS watch | The workout from the wrist, heart rate during the workout ([`watch-protocol.md`](watch-protocol.md)) | Tried in use |
| Apple Watch | The workout from the wrist ([`ios.md`](ios.md)) | Tried in use |
| Treadmill | Records by itself over Bluetooth, starts and stops the belt, sets the incline ([`treadmill.md`](treadmill.md)) | Recording tried on one treadmill |
| Routines from one's own AI by copy and paste | Without a server, the app prepares a text, the person pastes the answer back ([`shared-routine.md`](shared-routine.md)) | On trial |
| AI assistants | Read the workouts, propose routines that the person approves ([`mcp.md`](mcp.md), [`assistant.md`](assistant.md)) | Tried in use |
| Friends and coach | Groups on one server, and one person who follows others ([ADR 0025](adr/0025-groups-and-coach.md)) | Few users so far |

## On trial

| What | What is missing |
| --- | --- |
| Holding a heart rate range with the incline of the treadmill | Long use on real treadmills |
| Bikes, ellipticals, rowers and stair climbers ([`cardio-machines.md`](cardio-machines.md)) | Not tried on real hardware |
| Starting and finishing a workout on the Wear OS watch and on the Apple Watch, also without the phone ([ADR 0041](adr/0041-start-on-the-watch.md)) | A trial on a real watch, for both |
| iPhone and Apple Watch apps ([`ios.md`](ios.md)) | Used by a few testers so far. On trial until they are on the App Store |
| Cardio on the watches: large heart rate and a ring that fills up to the goal ([`watch-protocol.md`](watch-protocol.md)) | A trial on real watches, one with a distance goal on a real machine, and what the vibration at the goal costs of a Wear OS battery |
| Garmin watches, also starting and finishing a workout there without the phone ([`garmin.md`](garmin.md), [ADR 0043](adr/0043-routines-on-garmin-watches.md)) | Not tried on real watches |
| Sending a routine to a friend or with a link | Use between real people |
| Events for home automations ([`automations.md`](automations.md)) | Not tried with a real plug |
| Speed of the pushes in squat, bench press and overhead press, from the watch ([`push-speed.md`](push-speed.md)) | A comparison with the reps in reserve. Off for new people; it is removed if it says nothing useful |

## May come next

- Incline profiles for the treadmill, proposed by the assistant.
- Animations for gym machines that have none yet, such as the incline chest press.
- Sharing a workout as an image.
- A notification when a friend sends a routine, once the apps are on the Play Store and TestFlight.
- The link of a routine that opens the phone app directly ([ADR 0037](adr/0037-routines-to-friends-and-links.md), point 6).

## Paused: sensors for the barbell

The project began with small ESP32 sensors to measure the speed of each rep. Their contracts
([`ble-protocol.md`](ble-protocol.md), [`recording-format.md`](recording-format.md), [`algorithm.md`](algorithm.md)) and the
folders `firmware/`, `hardware/` and `tools/` are kept for whoever wants to go on. The work is paused, because the watch
already measures part of it without anything to build.

## Ideas

Ideas and requests are GitHub issues with the label `backlog` and a priority:
[see the open ones](https://github.com/PolentaLabs/liftTracker/issues?q=is%3Aissue+is%3Aopen+label%3Abacklog). A new idea
starts from an issue.
