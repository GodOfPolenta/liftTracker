# Architecture decision records

Short records of decisions that are costly to reverse. Format: context, decision,
consequences. To change a decision, add a new ADR that supersedes the old one.

| ADR | Title | Status |
| --- | --- | --- |
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-monorepo-and-languages.md) | Monorepo and languages | Accepted |
| [0003](0003-sensors-optional-manual-first.md) | Sensors are optional, manual logging first | Accepted |
| [0004](0004-android-libraries.md) | Android libraries | Accepted |
| [0005](0005-firmware-stack.md) | Firmware stack | Accepted |
| [0006](0006-python-tooling.md) | Python tooling | Accepted |
| [0007](0007-sensor-recording-format.md) | Sensor recording format | Accepted |
| [0008](0008-algorithm-parity.md) | Algorithm parity between Kotlin and Python | Accepted |
| [0009](0009-ci-release-deploy.md) | CI, releases and deployment | Accepted |
| [0010](0010-licensing.md) | Licensing | Accepted |
| [0011](0011-manual-dependency-injection.md) | Manual dependency injection instead of Hilt | Accepted |
| [0012](0012-sensor-board-xiao-esp32c3.md) | Sensor board: XIAO ESP32-C3 with a 1S LiPo | Accepted |
| [0013](0013-watch-as-ble-sensor.md) | A Wear OS watch as a BLE sensor | Accepted |
| [0014](0014-watch-as-heart-rate-monitor.md) | The watch as a standard heart rate monitor | Accepted |
| [0015](0015-one-hub-web-logger-native-android-collector.md) | One data hub: our own logger as a web app, native Android as collector | Accepted |
| [0016](0016-web-app-stack-and-offline-sync.md) | Web app stack and offline sync | Accepted |
| [0017](0017-log-sets-from-the-watch.md) | Logging sets from the watch | Accepted |
| [0018](0018-heart-rate-and-treadmill-automation.md) | Heart rate during workouts, and a treadmill that records itself | Accepted |
| [0019](0019-count-reps-on-the-watch.md) | Counting reps on the watch | Superseded by 0020 |
| [0020](0020-speed-instead-of-counting-reps.md) | Speed of the pushes instead of counting reps | Accepted |
| [0021](0021-one-press-for-belt-and-recording.md) | One press for the belt and the recording | Accepted |
| [0022](0022-iphone-and-apple-watch.md) | Native apps for iPhone and Apple Watch, installed without a paid account | Accepted |
| [0023](0023-events-for-home-automations.md) | Events for home automations through one webhook | Accepted |
| [0024](0024-first-run-and-pairing.md) | First run in the browser and pairing with a code | Accepted |
| [0025](0025-groups-and-coach.md) | Groups, friends and coaches on one server | Accepted |
| [0026](0026-copies-to-another-server.md) | Copies to another server, and looking at the friends there | Accepted |
| [0027](0027-data-on-the-device.md) | Data on the device, without a server | Accepted |
| [0028](0028-cardio-machines-by-open-standards.md) | Cardio machines through open standards only | Accepted |
| [0029](0029-the-page-inside-the-apps.md) | The page without a server inside the phone apps | Accepted |
| [0030](0030-assistants-that-sign-in.md) | Assistants on the internet sign in, the person decides what they see | Accepted |
| [0031](0031-an-assistant-inside-the-app.md) | An assistant inside the app, with limits that do not depend on it | Accepted |
| [0032](0032-pictures-and-feedback-in-the-chat.md) | Pictures and feedback in the chat, and a server that reaches only the AI | Accepted |
| [0033](0033-garmin-watches-through-a-local-address.md) | Garmin watches through an address inside the phone | On trial |
| [0034](0034-testflight.md) | iPhone and Apple Watch apps through TestFlight | Accepted |
| [0035](0035-google-play-internal-testing.md) | Android app to testers through Google Play's internal test | Accepted |
| [0036](0036-garmin-watches-with-an-iphone.md) | Garmin watches with an iPhone, through the server | On trial |
| [0037](0037-routines-to-friends-and-links.md) | Routines sent to friends, and links that hold a routine | Accepted |
| [0038](0038-coach-by-invitation.md) | A coach by invitation, without a group | Accepted |
| [0039](0039-animations-downloaded-by-the-server.md) | Animations downloaded by the server, only the differences | Accepted |
| [0040](0040-open-the-watch-app-from-the-phone.md) | The phone opens the watch app, through Google Play services | Accepted |
| [0041](0041-start-on-the-watch.md) | Starting and finishing a workout on the watch | On trial |
| [0042](0042-automatic-upload-to-google-play.md) | Releases go to Google Play by themselves | On trial |
| [0043](0043-routines-on-garmin-watches.md) | Routines on Garmin watches | On trial |
| [0044](0044-one-invitation.md) | One invitation for the profile, the gym and the group | On trial |
